"""Find the paintable surfaces in each room photo.

Drop photos (jpg/png/heic) into data/inbox/, then run:  npm run prep
For every new photo this writes:
  data/photos/<id>.jpg      the photo, upright and resized
  data/labels/<id>.png      surface map: red channel = region number, 0 = leave alone
  data/previews/<id>.jpg    numbered overlay, for checking/labelling regions by eye
and adds the photo to data/project.json (existing entries are never overwritten).

Two models do the work:
  Mask2Former (ADE20K) says WHAT each pixel is: wall, ceiling, pillar, cabinet... or furniture.
  SAM says WHERE one surface ends and the next starts (two walls meeting at a corner).
Paintable = wall/ceiling/pillar pixels; furniture, TVs, pictures, doors are never touched.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("HOUSE_PAINT_DATA", ROOT / "data"))  # override for test runs
INBOX, PHOTOS, LABELS, PREVIEWS = (DATA / d for d in ("inbox", "photos", "labels", "previews"))
PROJECT = DATA / "project.json"

MAX_SIDE = 1800  # shortcut: photos are downsized to 1800px; raise it if you want print-size renders
SEG_MODEL = "facebook/mask2former-swin-large-ade-semantic"
SAM_MODEL = "facebook/sam-vit-base"

# ADE20K label names (first word of the HF id2label entry) grouped by what we do with them.
KINDS = {
    "wall": {"wall"},
    "ceiling": {"ceiling"},
    "pillar": {"column"},
    "cabinet": {"cabinet", "wardrobe", "chest"},  # chest = "chest of drawers"; wrap/vinyl candidates
}
TAGS = {"wall": "W", "ceiling": "C", "pillar": "P", "cabinet": "K"}  # preview labels; K so cabinet ≠ ceiling
MIN_REGION = 0.004  # regions smaller than 0.4% of the photo are merged into a neighbour
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp"}


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "photo"


def load_photo(path: Path) -> Image.Image:
    if path.suffix.lower() in {".heic", ".heif"}:
        import pillow_heif

        pillow_heif.register_heif_opener()
    img = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    return img


def device():
    import torch

    return "mps" if torch.backends.mps.is_available() else "cpu"


class Models:
    def __init__(self):
        from transformers import AutoImageProcessor, Mask2FormerForUniversalSegmentation, pipeline

        print(f"Loading models on {device()} (first run downloads ~1.5 GB)...", flush=True)
        self.seg_proc = AutoImageProcessor.from_pretrained(SEG_MODEL)
        self.seg = Mask2FormerForUniversalSegmentation.from_pretrained(SEG_MODEL).eval()
        # SAM stays on CPU: some of its ops are unsupported on Apple's MPS backend.
        self.sam = pipeline("mask-generation", model=SAM_MODEL, device="cpu")
        names = {i: n.split(",")[0].strip() for i, n in self.seg.config.id2label.items()}
        self.kind_ids = {k: [i for i, n in names.items() if n in v] for k, v in KINDS.items()}

    def semantic(self, img: Image.Image) -> np.ndarray:
        import torch

        inputs = self.seg_proc(images=img, return_tensors="pt")
        with torch.no_grad():
            out = self.seg(**inputs)
        seg = self.seg_proc.post_process_semantic_segmentation(out, target_sizes=[img.size[::-1]])[0]
        return seg.cpu().numpy()

    def parts(self, img: Image.Image) -> list[np.ndarray]:
        out = self.sam(img, points_per_batch=64, pred_iou_thresh=0.86, stability_score_thresh=0.9)
        return [np.asarray(m, dtype=bool) for m in out["masks"]]


def build_regions(sem: np.ndarray, parts: list[np.ndarray], kind_ids: dict) -> tuple[np.ndarray, list[dict]]:
    """Split each paintable class into surfaces using SAM part masks.

    Smallest parts claim pixels first, so a wall split at a corner stays split; a big
    SAM mask covering the whole room can only pick up what the small ones left.
    """
    h, w = sem.shape
    total = h * w
    labels = np.zeros((h, w), np.uint8)
    regions: list[dict] = []
    parts = sorted(parts, key=lambda m: m.sum())

    for kind, ids in kind_ids.items():
        cls = np.isin(sem, ids)
        if cls.sum() < MIN_REGION * total:
            continue
        free = cls.copy()
        for m in parts:
            area = m.sum()
            if area < MIN_REGION * total:
                continue
            take = m & free
            if take.sum() < 0.6 * area or take.sum() < MIN_REGION * total:
                continue
            if len(regions) >= 250:
                break
            regions.append({"id": len(regions) + 1, "kind": kind})
            labels[take] = len(regions)
            free &= ~take
        # Leftover class pixels: big blobs become their own surface, crumbs join the nearest one.
        comp, n = ndimage.label(free)
        for c in range(1, n + 1):
            blob = comp == c
            if blob.sum() >= MIN_REGION * total and len(regions) < 250:
                regions.append({"id": len(regions) + 1, "kind": kind})
                labels[blob] = len(regions)
                free &= ~blob
        if free.any() and labels.any():
            kind_label = np.isin(labels, [r["id"] for r in regions if r["kind"] == kind])
            if kind_label.any():
                _, (iy, ix) = ndimage.distance_transform_edt(~kind_label, return_indices=True)
                labels[free] = labels[iy[free], ix[free]]

    # Renumber so ids are 1..n with no gaps (a region can vanish if a later kind overwrote it).
    used = [r for r in regions if (labels == r["id"]).any()]
    remap = np.zeros(256, np.uint8)
    for new_id, r in enumerate(used, start=1):
        remap[r["id"]] = new_id
        r["id"] = new_id
    labels = remap[labels]
    for r in used:
        r["area"] = round(float((labels == r["id"]).sum()) / total, 4)
    return labels, used


PREVIEW_COLORS = [
    (230, 25, 75), (60, 180, 75), (255, 225, 25), (0, 130, 200), (245, 130, 48), (145, 30, 180),
    (70, 240, 240), (240, 50, 230), (210, 245, 60), (250, 190, 212), (0, 128, 128), (170, 110, 40),
]


def preview(img: Image.Image, labels: np.ndarray, regions: list[dict]) -> Image.Image:
    base = np.asarray(img).astype(np.float32)
    tint = np.zeros_like(base)
    for r in regions:
        tint[labels == r["id"]] = PREVIEW_COLORS[(r["id"] - 1) % len(PREVIEW_COLORS)]
    painted = labels > 0
    base[painted] = base[painted] * 0.45 + tint[painted] * 0.55
    # Darken boundaries so neighbouring regions with similar tints stay distinguishable.
    edges = ndimage.morphological_gradient(labels, size=3) > 0
    base[edges] = 0
    out = Image.fromarray(base.clip(0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(out)
    font = ImageFont.load_default(size=max(18, img.width // 45))
    for r in regions:
        ys, xs = np.nonzero(labels == r["id"])
        # Label at the pixel closest to the region's median point that is inside the region.
        cy, cx = np.median(ys), np.median(xs)
        k = np.argmin((ys - cy) ** 2 + (xs - cx) ** 2)
        tag = f"{r['id']}{TAGS[r['kind']]}"
        draw.text((xs[k], ys[k]), tag, fill="white", font=font, anchor="mm", stroke_width=3, stroke_fill="black")
    return out


def load_project() -> dict:
    if PROJECT.exists():
        return json.loads(PROJECT.read_text())
    return {"photos": [], "schemes": []}


def save_photo(entry: dict) -> None:
    """Merge one photo entry into project.json without losing edits the app saved meanwhile.

    Re-reads the file right before writing (SAM takes minutes per photo, the app may have saved
    schemes since), keeps a --redo photo's room/title, and swaps the file in atomically so the
    dev server never reads it half-written.
    """
    project = load_project()
    old = next((p for p in project["photos"] if p["id"] == entry["id"]), None)
    if old:
        entry = {**entry, "room": old.get("room", ""), "title": old.get("title") or entry["title"]}
        project["photos"] = [entry if p["id"] == entry["id"] else p for p in project["photos"]]
    else:
        project["photos"].append(entry)
    tmp = PROJECT.with_name(f"{PROJECT.name}.tmp-{os.getpid()}")
    tmp.write_text(json.dumps(project, indent=2))
    os.replace(tmp, PROJECT)


def label_sha(path: Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()


def edited_labels(project: dict, ids: list[str]) -> list[str]:
    """--redo ids whose label PNG changed since prep wrote it (mask-editor work a redo would wipe).

    A photo prepped before labelSha existed counts as edited: there's no way to tell, so it needs --force.
    """
    entries = {p["id"]: p for p in project["photos"]}
    out = []
    for pid in ids:
        path = LABELS / f"{pid}.png"
        if pid in entries and path.exists() and entries[pid].get("labelSha") != label_sha(path):
            out.append(pid)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--redo", nargs="*", default=[], help="photo ids to re-detect (labels for them are reset)")
    ap.add_argument("--force", action="store_true", help="let --redo overwrite labels edited in the app")
    args = ap.parse_args()

    for d in (INBOX, PHOTOS, LABELS, PREVIEWS):
        d.mkdir(parents=True, exist_ok=True)
    project = load_project()
    known = {p["id"] for p in project["photos"]}
    edited = [] if args.force else edited_labels(project, args.redo)
    if edited:
        print(f"Refusing --redo for {', '.join(edited)}: the labels were edited after prep (or predate this check),\n"
              "and a redo would throw that work away. Add --force to redo anyway.")
        return 1

    todo: list[tuple[str, Path]] = []
    for f in sorted(INBOX.iterdir()):
        if f.suffix.lower() in IMAGE_EXT:
            pid = slug(f.stem)
            if pid not in known or pid in args.redo:
                todo.append((pid, f))
    if not todo:
        print("Nothing new in data/inbox/. Add photos there, or pass --redo <id> to re-detect one.")
        return 0

    models = Models()
    for i, (pid, src) in enumerate(todo, 1):
        print(f"[{i}/{len(todo)}] {src.name}", flush=True)
        img = load_photo(src)
        img.save(PHOTOS / f"{pid}.jpg", quality=92)
        sem = models.semantic(img)
        labels, regions = build_regions(sem, models.parts(img), models.kind_ids)
        Image.fromarray(np.stack([labels] * 3, axis=-1)).save(LABELS / f"{pid}.png")
        preview(img, labels, regions).save(PREVIEWS / f"{pid}.jpg", quality=85)
        entry = {
            "id": pid,
            "room": "",
            "title": src.stem,
            "width": img.width,
            "height": img.height,
            "regions": [{**r, "surface": ""} for r in regions],
            "labelSha": label_sha(LABELS / f"{pid}.png"),  # lets the next --redo spot hand edits
        }
        save_photo(entry)
        kinds = {k: sum(r["kind"] == k for r in regions) for k in KINDS}
        print(f"    {len(regions)} surfaces: " + ", ".join(f"{v} {k}" for k, v in kinds.items() if v), flush=True)
    print("Done. Check data/previews/ and open the app: npm run dev")
    return 0


if __name__ == "__main__":
    sys.exit(main())
