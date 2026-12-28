import { useEffect, useRef, useState } from 'react'
import type { ScriptState } from '../types/script'
import { saveDraft } from '../lib/storage'

export type AutosaveStatus = 'idle' | 'pending' | 'saved' | 'failed'

export function useAutosave(state: ScriptState, debounceMs = 800): AutosaveStatus {
  const [status, setStatus] = useState<AutosaveStatus>('idle')
  const unsaved = useRef<ScriptState | null>(null)
  const loaded = useRef<ScriptState | null>(state)

  useEffect(() => {
    if (state === loaded.current) return
    loaded.current = null
    unsaved.current = state
    const pending = setTimeout(() => setStatus('pending'), 0)
    const save = setTimeout(() => {
      unsaved.current = null
      setStatus(saveDraft(state) ? 'saved' : 'failed')
    }, debounceMs)
    return () => {
      clearTimeout(pending)
      clearTimeout(save)
    }
  }, [state, debounceMs])

  // Closing the tab must not lose the last moment of typing.
  useEffect(() => {
    const flush = () => {
      if (unsaved.current && saveDraft(unsaved.current)) unsaved.current = null
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [])

  return status
}
