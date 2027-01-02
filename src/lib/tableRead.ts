import type { FormattedScript } from './formatter'
import { headingLabel } from './layout'
import { baseName } from './names'
import { groupSpeeches } from './speeches'

export interface ReadPart {
  kind: 'line' | 'aside'
  text: string
}

/** One thing to perform: a speech, or something the narrator reads. */
export interface ReadStep {
  kind: 'speech' | 'direction' | 'heading' | 'lyrics'
  /** Who speaks. Empty for the narrator. */
  speaker: string
  parts: ReadPart[]
  /** What is said aloud, in pieces short enough for every browser's voices. */
  spoken: string[]
  seconds: number
  lineNumber: number
}

export interface ReadScene {
  label: string
  /** Index of its first step. */
  start: number
  seconds: number
}

export interface Reading {
  steps: ReadStep[]
  scenes: ReadScene[]
  speakers: string[]
  seconds: number
}

/** Chrome stops some voices after about fifteen seconds, so nothing longer is spoken at once. */
const MAX_SPOKEN = 180
const WORDS_PER_SECOND = 2.6

const isCapitals = (text: string) => /\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text)

function capitalize(text: string): string {
  return text.toLowerCase().replace(/(^|[.!?]\s+|\s(?=i\b))(\p{Ll})/gu, (_, before, letter) => before + letter.toUpperCase())
}

/** Some voices spell out words in capitals, so shouting and names are put in ordinary case. */
function speakable(text: string, names: string[]): string {
  let result = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[_*~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (isCapitals(result)) return capitalize(result)
  const words = new Set(names.flatMap((name) => name.split(/\s+/)).filter((w) => w.length > 1))
  result = result.replace(/\p{Lu}[\p{Lu}'’-]+/gu, (word) =>
    words.has(word) ? word[0] + word.slice(1).toLowerCase() : word,
  )
  return result
}

export function splitForSpeech(text: string, max = MAX_SPOKEN): string[] {
  const pieces: string[] = []
  let current = ''
  const add = (piece: string) => {
    if (current && current.length + 1 + piece.length > max) {
      pieces.push(current)
      current = ''
    }
    current = current ? `${current} ${piece}` : piece
  }
  for (const sentence of text.split(/(?<=[.!?…]["'”’]?)\s+/)) {
    if (sentence.length <= max) add(sentence)
    else sentence.split(/\s+/).forEach(add)
  }
  if (current) pieces.push(current)
  // Voices have nothing to say for "…" or "—", and some never finish it.
  return pieces.filter((piece) => /[\p{L}\p{N}]/u.test(piece))
}

/** What to say at a given speed. Slower speech takes longer, so its pieces have to be shorter. */
export function piecesAtRate(spoken: string[], rate: number): string[] {
  return rate < 1 ? spoken.flatMap((piece) => splitForSpeech(piece, MAX_SPOKEN * rate)) : spoken
}

function secondsFor(parts: ReadPart[], spoken: string[]): number {
  const words = spoken.join(' ').split(/\s+/).filter(Boolean).length
  const asides = parts.filter((p) => p.kind === 'aside').length
  return Math.max(0.8, words / WORDS_PER_SECOND + asides * 0.7 + 0.4)
}

export function buildReading(script: FormattedScript): Reading {
  const names = script.characterNames
  const steps: ReadStep[] = []
  const scenes: ReadScene[] = []
  let act = ''

  const add = (kind: ReadStep['kind'], speaker: string, parts: ReadPart[], lineNumber: number, aloud?: string) => {
    const spoken = aloud
      ? [aloud]
      : splitForSpeech(
          parts
            .filter((p) => p.kind === 'line')
            .flatMap((p) => p.text.split('\n'))
            .map((line) => speakable(line, names))
            .join(' '),
        )
    steps.push({ kind, speaker, parts, spoken, seconds: secondsFor(parts, spoken), lineNumber })
  }
  const heading = (type: 'act' | 'scene', text: string, lineNumber: number) => {
    const label = headingLabel(type, text, script.settings)
    const aloud = capitalize(headingLabel(type, text, { ...script.settings, actSceneStyle: 'words' }))
    if (type === 'act') act = label
    const last = scenes[scenes.length - 1]
    // An act heading and the scene heading under it start the same scene.
    const sameSpot = type === 'scene' && last && last.start === steps.length - 1 && last.label === act
    if (sameSpot) last.label = `${act} — ${label}`
    else {
      const withAct = type === 'scene' && act ? `${act} — ${label}` : label
      scenes.push({ label: withAct, start: steps.length, seconds: 0 })
    }
    add('heading', '', [{ kind: 'line', text: label }], lineNumber, aloud)
  }

  let singer = ''
  for (const block of groupSpeeches(script.body)) {
    if (block.kind === 'speech') {
      const { cue, parts } = block
      singer = parts.some((p) => p.type === 'dialogue') ? '' : baseName(cue.text)
      const own = parts.map((p): ReadPart => ({ kind: p.type === 'dialogue' ? 'line' : 'aside', text: p.text }))
      if (own.length) add('speech', baseName(cue.text), own, cue.lineNumber)
      if (cue.dualCharacter && cue.dualDialogue) {
        const theirs = cue.dualDialogue
          .split('\n')
          .map((text): ReadPart =>
            /^\(.*\)$/.test(text) ? { kind: 'aside', text: text.slice(1, -1) } : { kind: 'line', text },
          )
        add('speech', baseName(cue.dualCharacter), theirs, cue.lineNumber)
      }
      continue
    }
    const { type, text, lineNumber } = block.element
    const line: ReadPart[] = [{ kind: 'line', text }]
    if (type === 'act' || type === 'scene') heading(type, text, lineNumber)
    else if (type === 'lyrics') add('lyrics', singer, line, lineNumber)
    else if (type === 'song_heading') add('heading', '', [{ kind: 'line', text: `Song: ${text}` }], lineNumber)
    else add('direction', '', line, lineNumber)
    if (type !== 'lyrics') singer = ''
  }

  if (steps.length && scenes[0]?.start !== 0) scenes.unshift({ label: 'Opening', start: 0, seconds: 0 })
  scenes.forEach((scene, i) => {
    const end = scenes[i + 1]?.start ?? steps.length
    scene.seconds = steps.slice(scene.start, end).reduce((sum, s) => sum + s.seconds, 0)
  })
  return {
    steps,
    scenes,
    speakers: [...new Set(steps.map((s) => s.speaker).filter(Boolean))],
    seconds: steps.reduce((sum, s) => sum + s.seconds, 0),
  }
}

export interface ReadChoices {
  /** Whether the narrator reads headings and stage directions. */
  directions: boolean
  /** The part the user is learning, or empty to hear everyone. */
  myPart: string
  /** With a part chosen, perform only that part's lines and the cue before each. */
  cuesOnly: boolean
}

/** Which steps are performed, in order. The rest are shown but passed over. */
export function stepsToPerform(steps: ReadStep[], { directions, myPart, cuesOnly }: ReadChoices): number[] {
  const wanted = steps
    .map((_, i) => i)
    .filter((i) => directions || steps[i].speaker !== '' || steps[i].kind === 'lyrics')
  if (!myPart || !cuesOnly) return wanted
  return wanted.filter(
    (step, i) =>
      steps[step].speaker === myPart || (i + 1 < wanted.length && steps[wanted[i + 1]].speaker === myPart),
  )
}

/** The step that a line in the editor belongs to, or the first of two said together. */
export function stepAtLine(steps: ReadStep[], lineNumber: number): number {
  const last = steps.findLast((s) => s.lineNumber <= lineNumber)
  return last ? steps.findIndex((s) => s.lineNumber === last.lineNumber) : 0
}

export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} sec`
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`
}

/** The first words of a line, for a hint that leaves the rest to memory. */
export function firstWords(step: ReadStep, count = 3): string {
  const words = step.parts.filter((p) => p.kind === 'line').map((p) => p.text).join(' ').split(/\s+/)
  return words.length > count ? `${words.slice(0, count).join(' ')}…` : `${words[0]}…`
}
