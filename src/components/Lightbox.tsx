import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Photo, Scheme } from '../lib/types'
import { PaintedPhoto } from './PaintedPhoto'
import './Lightbox.css'

// Full-size working resolution: prep already caps photos at 1800px.
const FULL_SIDE = 1800

interface Props {
  photos: Photo[]            // in board order, for previous / next
  openId: string
  scheme: Scheme | null
  showOriginal: boolean
  onOpen: (id: string) => void
  onClose: () => void
}

/** One photo, large, with a draggable split between as photographed (left) and painted (right). */
export function Lightbox({ photos, openId, scheme, showOriginal, onOpen, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [split, setSplit] = useState(50)
  const index = photos.findIndex((p) => p.id === openId)
  const photo = photos[index]

  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
  }, [])

  if (!photo) return null
  const go = (step: number) => onOpen(photos[(index + step + photos.length) % photos.length].id)
  const comparing = scheme !== null

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      aria-label={`${photo.title}${scheme ? `, ${scheme.name}` : ''}`}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return   // arrows belong to the split slider
        if (e.key === 'ArrowRight') go(1)
        if (e.key === 'ArrowLeft') go(-1)
      }}
    >
      <header className="lightbox-bar">
        <div className="lightbox-title">
          <h2>{photo.title}</h2>
          <p>{[photo.room.trim(), scheme ? scheme.name : 'Original'].filter(Boolean).join(', ')}</p>
        </div>
        {photos.length > 1 && (
          <div className="lightbox-nav">
            <button type="button" className="btn" onClick={() => go(-1)}>Previous</button>
            <span className="lightbox-count">{index + 1} of {photos.length}</span>
            <button type="button" className="btn" onClick={() => go(1)}>Next</button>
          </div>
        )}
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>Close</button>
      </header>

      <div className="lightbox-stage" style={{ '--ar': photo.width / photo.height } as CSSProperties}>
        <PaintedPhoto
          key={photo.id}
          photo={photo}
          scheme={scheme}
          maxSide={FULL_SIDE}
          showOriginal={showOriginal}
          split={comparing ? split : 0}
          eager
        />
        {comparing && (
          <>
            <span className="lightbox-tag lightbox-tag-before">As photographed</span>
            <span className="lightbox-tag lightbox-tag-after">{scheme.name}</span>
            <input
              type="range"
              className="split"
              min={0}
              max={100}
              step={0.5}
              value={split}
              aria-label="Split between as photographed and painted"
              aria-valuetext={`${Math.round(split)}% as photographed`}
              onChange={(e) => setSplit(Number(e.target.value))}
            />
            <span className="split-line" style={{ left: `${split}%` }} aria-hidden="true">
              <span className="split-grip" />
            </span>
          </>
        )}
      </div>
    </dialog>
  )
}
