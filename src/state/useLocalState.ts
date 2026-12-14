import { useEffect, useState } from 'react'

/** View state only (current look, open photo). Never project data: that goes through /api/project. */
export function useLocalState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(`house-paint:${key}`)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    localStorage.setItem(`house-paint:${key}`, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}
