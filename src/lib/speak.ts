import type { CastVoice } from './voices'

export function speechEngine(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
}

let lastCancel = 0

interface SpeakOptions {
  voice: CastVoice
  rate: number
  onDone: () => void
  /** The browser accepted the text but never said it. */
  onFail: () => void
}

/** Says each piece in turn. Returns a function that stops at once. */
export function speak(engine: SpeechSynthesis, pieces: string[], options: SpeakOptions): () => void {
  const { voice, rate, onDone, onFail } = options
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  // Held here because Chrome drops the events of an utterance nothing refers to.
  let current: SpeechSynthesisUtterance | null = null

  const finish = (report: () => void) => {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    current = null
    report()
  }
  const fail = () => {
    engine.cancel()
    lastCancel = Date.now()
    finish(onFail)
  }
  const say = (index: number) => {
    if (stopped) return
    if (index >= pieces.length) return finish(onDone)
    const utterance = new SpeechSynthesisUtterance(pieces[index])
    current = utterance
    utterance.voice = voice.voice
    utterance.lang = voice.voice.lang
    utterance.pitch = voice.pitch
    utterance.rate = rate
    const mine = () => !stopped && current === utterance
    utterance.onstart = () => {
      if (!mine()) return
      clearTimeout(timer)
      // Generous, so that only a voice that has really stalled is given up on.
      timer = setTimeout(fail, 15_000 + (pieces[index].length * 250) / rate)
    }
    utterance.onend = () => {
      if (!mine()) return
      clearTimeout(timer)
      say(index + 1)
    }
    utterance.onerror = () => {
      if (mine()) finish(onFail)
    }
    timer = setTimeout(fail, 6000)
    engine.speak(utterance)
  }

  // Speaking right after a cancel is ignored by some browsers. Otherwise speak at once:
  // iPhones only allow the first words from inside the tap that asked for them.
  if (Date.now() - lastCancel < 150) timer = setTimeout(() => say(0), 80)
  else say(0)

  return () => {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    current = null
    engine.cancel()
    lastCancel = Date.now()
  }
}
