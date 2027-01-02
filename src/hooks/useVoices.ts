import { useEffect, useState } from 'react'
import { speechEngine } from '../lib/speak'
import { usableVoices } from '../lib/voices'

const load = () => usableVoices(speechEngine()?.getVoices() ?? [], navigator.language || 'en')

/** The voices this browser offers. Most browsers fill the list a moment after the page loads. */
export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState(load)
  useEffect(() => {
    const engine = speechEngine()
    if (!engine) return
    const refresh = () => setVoices(load())
    refresh()
    engine.addEventListener?.('voiceschanged', refresh)
    return () => engine.removeEventListener?.('voiceschanged', refresh)
  }, [])
  return voices
}
