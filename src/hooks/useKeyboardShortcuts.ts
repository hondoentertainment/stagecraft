import { useEffect } from 'react'

interface ShortcutHandlers {
  onSave?: () => void
  onPrint?: () => void
  onCopy?: () => void
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return

      // With Shift held the browser reports a capital letter.
      const key = e.key.toLowerCase()
      if (key === 's' && !e.shiftKey) {
        e.preventDefault()
        handlers.onSave?.()
      } else if (key === 'p' && !e.shiftKey) {
        e.preventDefault()
        handlers.onPrint?.()
      } else if (key === 'c' && e.shiftKey) {
        e.preventDefault()
        handlers.onCopy?.()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handlers])
}
