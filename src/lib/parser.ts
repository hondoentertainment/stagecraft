import type { ScriptElement, ScriptElementType, TypeOverrides } from '../types/script'
import { parseCastEntry } from './castPage'
import { baseName } from './names'
import { parseNumberToken } from './numbers'

const TRANSITION_PATTERN =
  /^(?:FADE IN|FADE OUT|FADE TO BLACK|CUT TO|DISSOLVE TO|SMASH CUT(?: TO)?|END OF (?:ACT|SCENE|PLAY)(?:\s+\w+)?|THE END|BLACKOUT|CURTAIN)[.:]?$/i
const BYLINE_PATTERN = /^(?:(?:written|a play)\s+)?by:?\s+(.+)/i
const SONG_HEADING_PATTERN = /^(?:SONG|NUMBER|MUSICAL NUMBER):\s*["'“]?(.+?)["'”]?\s*$/i
const DUAL_DIALOGUE_PATTERN = /^\[DUAL:\s*(.+?)\]\s*$/i
const LYRICS_LINE_PATTERN = /^~(.+)$/
const LOCATION_PATTERN = /^(?:INT\.|EXT\.|INT\/EXT\.|I\/E\.)/i
const LABEL_PATTERN = /^(?:SETTING|SET|PLACE|TIME|AT (?:THE )?RISE|SCENE|SYNOPSIS|NOTES?)\s*:/i
const CAST_HEADER_PATTERN =
  /^(?:THE )?(?:CAST(?: OF CHARACTERS| LIST)?|CHARACTERS|DRAMATIS PERSONAE)\s*:?$/i
const STANDALONE_SECTION = /^(PROLOGUE|EPILOGUE|INTERMISSION|ENTR['’]ACTE)\s*[.:]?$/i

/** Parentheticals that belong to the name itself, e.g. `VOICE (V.O.)`. */
const CUE_MODIFIER =
  /^(?:V\.?\s?O\.?|O\.?\s?S\.?|O\.?\s?C\.?|CONT['’]?D\.?|CONTINUED|CONTINUING|OFF|OFFSTAGE|ON PHONE|FILTERED|SINGING|PRE-LAP|SUBTITLE)$/i

const CUE_NAME = /^\p{Lu}[\p{Lu}\p{N}\s.,'’#&/-]*$/u
const MAX_CUE_LENGTH = 40

interface Cue {
  name: string
  parenthetical?: string
  dual: boolean
}

function readCue(line: string, allowMixedCase = false): Cue | null {
  const dual = /\^\s*$/.test(line)
  const text = line.replace(/\^\s*$/, '').trim().replace(/:$/, '')
  const parens = [...text.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim())
  const rawName = text.replace(/\s*\([^)]*\)/g, '').trim()
  const name = allowMixedCase ? rawName.toUpperCase() : rawName

  if (!CUE_NAME.test(name) || name.length > MAX_CUE_LENGTH) return null
  if (/[.,]$/.test(name) && !/\b(?:JR|SR|DR|MR|MRS|MS|ST|\p{Lu})\.$/u.test(name)) return null
  if (LOCATION_PATTERN.test(name) || TRANSITION_PATTERN.test(name)) return null
  if (/[()]/.test(name) || parens.some((p) => p.length > 45)) return null

  const modifiers = parens.filter((p) => CUE_MODIFIER.test(p))
  const direction = parens.filter((p) => p && !CUE_MODIFIER.test(p)).join('; ')
  return {
    name: [name, ...modifiers.map((m) => `(${m.toUpperCase()})`)].join(' '),
    parenthetical: direction || undefined,
    dual,
  }
}

/** Whether a line on its own would be read as a character name. */
export function isCueLine(line: string): boolean {
  return readHeading(line) === null && readCue(line) !== null
}

interface Heading {
  act?: string
  scene?: string
  setting?: string
}

function readHeading(line: string): Heading | null {
  const section = line.match(STANDALONE_SECTION)
  if (section) return { scene: section[1].toUpperCase() }

  let rest = line
  const heading: Heading = {}
  let separated = false

  for (const part of ['act', 'scene'] as const) {
    const match = rest.match(new RegExp(`^${part}\\s+([A-Za-z]+|\\d+[A-Za-z]?)(?![\\w'’])`, 'i'))
    if (!match) continue
    const token = match[1]
    const known = parseNumberToken(token) !== null || /^\d+[A-Za-z]$/.test(token)
    // "Act civil" and "Scene mix" spell Roman numerals, so those must be in capitals.
    const lowercaseRoman = /^[ivxlc]+$/i.test(token) && token !== token.toUpperCase()
    if (!known || lowercaseRoman) return null
    heading[part] = token.toUpperCase()
    const after = rest.slice(match[0].length)
    const separator = after.match(/^[\s,.:–—-]*/)?.[0] ?? ''
    separated = /[^\s]/.test(separator)
    rest = after.slice(separator.length)
  }

  if (!heading.act && !heading.scene) return null
  // "Act one was better" is a sentence, not a heading.
  if (rest && !separated && !/^[\p{Lu}(\d]/u.test(rest)) return null
  if (rest) heading.setting = rest.trim()
  return heading
}

function isParenthetical(line: string): boolean {
  return /^\([^)]+\)\.?$/.test(line)
}

function stripParens(text: string): string {
  const match = text.trim().match(/^\(([\s\S]*)\)\.?$/)
  return match ? match[1].trim() : text.trim()
}

/** `(MARCUS crosses to the door.)` is a direction even directly under dialogue; `(softly)` is not. */
function readsAsStageDirection(inner: string): boolean {
  return /^\p{Lu}/u.test(inner) && /[.!?]$/.test(inner) && inner.split(/\s+/).length >= 3
}

/** Names written as `Marcus: Hello.` count as cues once they are used at least twice. */
function collectColonNames(lines: string[]): Set<string> {
  const counts = new Map<string, number>()
  for (const line of lines) {
    const match = line.trim().match(/^(\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,2})\s*(?:\([^)]*\))?:\s+\S/u)
    if (match) counts.set(match[1], (counts.get(match[1]) ?? 0) + 1)
  }
  return new Set([...counts].filter(([, n]) => n > 1).map(([name]) => name))
}

function readInlineCue(line: string, colonNames: Set<string>): { cue: Cue; text: string } | null {
  const match = line.match(/^([^:()]{1,40}?)\s*(\([^)]*\))?:\s+(\S.*)$/)
  if (!match || LABEL_PATTERN.test(line) || SONG_HEADING_PATTERN.test(line)) return null
  if (!CUE_NAME.test(match[1]) && !colonNames.has(match[1])) return null
  const cue = readCue(`${match[1].toUpperCase()} ${match[2] ?? ''}`)
  return cue && { cue, text: match[3] }
}

/**
 * Names to recognize even with a blank line under them: `named` have a cast entry or text
 * directly below them somewhere, `repeated` stand on a line of their own more than once,
 * and `heard` have spoken elsewhere, where the line before was not itself a name.
 */
function collectSpacedNames(lines: string[], overrides: TypeOverrides) {
  const named = new Set<string>()
  const repeated = new Set<string>()
  const heard = new Set<string>()
  const seen = new Set<string>()
  let inCastList = false
  let previous = -1
  lines.forEach((line, i) => {
    const before = previous
    if (line) previous = i
    if (CAST_HEADER_PATTERN.test(line)) {
      inCastList = true
      return
    }
    if (inCastList && readHeading(line)) inCastList = false
    if (inCastList) {
      const member = line && parseCastEntry(line)
      if (member) named.add(member.name)
      return
    }
    const forced = overrides[i + 1]
    if (forced === 'character') {
      named.add(baseName(readCue(line, true)?.name ?? line.toUpperCase()))
      return
    }
    if (forced || lines[i - 1] || !isCueLine(line)) return
    const name = baseName(readCue(line)?.name ?? '')
    if (lines[i + 1]) named.add(name)
    else if (seen.has(name)) repeated.add(name)
    seen.add(name)
    const spoken = lines[i + 1] || lines[i + 2]
    // A manually marked cue or a dual marker can also be the pending speaker.
    // Do not let the shout underneath establish itself as a known name.
    const beforeType = overrides[before + 1]
    const beforeText = lines[before] ?? ''
    const beforeCue = beforeType ? beforeType === 'character' :
      isCueLine(beforeText) || DUAL_DIALOGUE_PATTERN.test(beforeText)
    if (spoken && !beforeCue && !isCueLine(spoken)) heard.add(name)
  })
  return { named, repeated, heard }
}

export function parseScript(raw: string, overrides: TypeOverrides = {}): ScriptElement[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim())
  const elements: ScriptElement[] = []
  const colonNames = collectColonNames(lines)
  const { named, repeated, heard } = collectSpacedNames(lines, overrides)
  const hasHeadings = lines.some((l) => readHeading(l) !== null)

  let speaking = false
  let dualTarget: ScriptElement | null = null
  let legacyDualName: string | null = null
  let inCastList = false
  let bodyStarted = false
  let bareSong = false
  let lyrics: { start: number; lines: string[] } | null = null

  const push = (type: ScriptElementType, text: string, lineNumber: number) => {
    elements.push({ type, text, lineNumber })
  }
  const lastContent = () => elements.findLast((e) => e.type !== 'blank')
  const flushLyrics = () => {
    if (lyrics) push('lyrics', lyrics.lines.join('\n'), lyrics.start)
    lyrics = null
  }
  const addLyric = (text: string, lineNumber: number) => {
    lyrics ??= { start: lineNumber, lines: [] }
    lyrics.lines.push(text)
  }
  const endSpeech = () => {
    speaking = false
    dualTarget = null
  }
  const startCue = (cue: Cue, lineNumber: number) => {
    bodyStarted = true
    inCastList = false
    const partner = cue.dual ? elements.findLast((e) => e.type === 'character') : undefined
    if (partner && !partner.dualCharacter) {
      partner.dualCharacter = cue.name
      partner.dualDialogue = cue.parenthetical ? `(${cue.parenthetical})` : ''
      dualTarget = partner
      speaking = true
      return
    }
    dualTarget = null
    push('character', cue.name, lineNumber)
    if (legacyDualName) {
      elements[elements.length - 1].dualCharacter = legacyDualName
      legacyDualName = null
    }
    if (cue.parenthetical) push('parenthetical', cue.parenthetical, lineNumber)
    speaking = true
  }
  const addDialogue = (text: string, lineNumber: number) => {
    if (dualTarget) {
      dualTarget.dualDialogue = [dualTarget.dualDialogue, text].filter(Boolean).join('\n')
      return
    }
    // `[DUAL: NAME]` form: the second line under the cue belongs to the other speaker.
    const cue = elements.findLast((e) => e.type === 'character')
    if (cue?.dualCharacter && cue.dualDialogue === undefined && lastContent()?.type === 'dialogue') {
      cue.dualDialogue = text
      return
    }
    push('dialogue', text, lineNumber)
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineNumber = i + 1
    const nextLine = lines[i + 1] ?? ''
    const last = lastContent()

    if (!line) {
      flushLyrics()
      bareSong = false
      push('blank', '', lineNumber)
      // A cue separated from its first line by a blank line still owns that line.
      if (last?.type !== 'character' || dualTarget) endSpeech()
      continue
    }

    const forced = overrides[lineNumber]
    if (forced && forced !== 'blank') {
      flushLyrics()
      const text = line.replace(/^~/, '')
      if (forced === 'character') {
        // A typed/overridden cue still has the usual modifiers, parentheticals,
        // and dual markers. Fall back to the literal name for unusual long cues.
        const cue = readCue(text, true)
        if (cue) {
          startCue(cue, lineNumber)
          continue
        }
      }
      push(forced, forced === 'character' ? text.toUpperCase() : stripParens(text), lineNumber)
      speaking =
        forced === 'character' || (speaking && ['dialogue', 'parenthetical'].includes(forced))
      dualTarget = null
      if (!['title', 'subtitle', 'author', 'cast_entry'].includes(forced)) bodyStarted = true
      continue
    }

    const lyric = line.match(LYRICS_LINE_PATTERN)
    if (lyric) {
      addLyric(lyric[1].trim(), lineNumber)
      bodyStarted = true
      endSpeech()
      continue
    }
    const heading = readHeading(line)
    if (
      (lyrics || bareSong) &&
      !heading &&
      !isParenthetical(line) &&
      !TRANSITION_PATTERN.test(line) &&
      (bareSong || !readCue(line))
    ) {
      addLyric(line, lineNumber)
      continue
    }
    flushLyrics()

    if (!last) {
      const following = lines.slice(i + 1).find(Boolean) ?? ''
      const looksLikeTitle =
        !heading &&
        !isParenthetical(line) &&
        !LABEL_PATTERN.test(line) &&
        !CAST_HEADER_PATTERN.test(line) &&
        !BYLINE_PATTERN.test(line) &&
        !TRANSITION_PATTERN.test(line) &&
        !SONG_HEADING_PATTERN.test(line) &&
        !DUAL_DIALOGUE_PATTERN.test(line)
      const introducesPlay =
        BYLINE_PATTERN.test(following) ||
        readHeading(following) !== null ||
        CAST_HEADER_PATTERN.test(following) ||
        (!nextLine && hasHeadings)
      const plain =
        !readCue(line) && !readInlineCue(line, colonNames) && !/[.!?]$/.test(line) && !LOCATION_PATTERN.test(line)
      if (looksLikeTitle && (introducesPlay || (plain && line.length <= 80))) {
        push('title', line, lineNumber)
        continue
      }
    }

    if (!bodyStarted) {
      const byline = line.match(BYLINE_PATTERN)
      if (byline && !elements.some((e) => e.type === 'author')) {
        push('author', byline[1].trim(), lineNumber)
        continue
      }
      if (CAST_HEADER_PATTERN.test(line)) {
        inCastList = true
        push('cast_heading', line, lineNumber)
        continue
      }
    }

    const song = line.match(SONG_HEADING_PATTERN)
    if (song || line.toUpperCase() === 'SONG') {
      push('song_heading', song ? song[1].trim() : 'Untitled', lineNumber)
      bareSong = !song
      bodyStarted = true
      inCastList = false
      endSpeech()
      continue
    }

    const dual = line.match(DUAL_DIALOGUE_PATTERN)
    if (dual) {
      legacyDualName = dual[1].trim().toUpperCase()
      continue
    }

    if (heading) {
      if (heading.act) push('act', heading.act, lineNumber)
      if (heading.scene) push('scene', heading.scene, lineNumber)
      if (heading.setting) push('setting', stripParens(heading.setting), lineNumber)
      bodyStarted = true
      inCastList = false
      endSpeech()
      continue
    }

    if (TRANSITION_PATTERN.test(line)) {
      push('transition', line.toUpperCase(), lineNumber)
      bodyStarted = true
      endSpeech()
      continue
    }

    if (LABEL_PATTERN.test(line) && !(speaking && lines[i - 1])) {
      push('setting', line, lineNumber)
      inCastList = false
      endSpeech()
      continue
    }

    if (inCastList) {
      const startsDialogue =
        !lines[i - 1] && nextLine !== '' && readCue(line) !== null && readCue(nextLine) === null &&
        !/^\p{Lu}[\p{Lu}\s.'’-]+[,:(—–]/u.test(nextLine)
      if (!isParenthetical(line) && !startsDialogue && parseCastEntry(line)) {
        push('cast_entry', line, lineNumber)
        continue
      }
      inCastList = false
    }

    // A bracketed direction may run over several lines.
    if (line.startsWith('(') && !line.includes(')')) {
      let end = i
      while (end < lines.length && lines[end] && !/\)\.?$/.test(lines[end])) end++
      if (lines[end]) {
        const text = stripParens(lines.slice(i, end + 1).join(' '))
        if (dualTarget) addDialogue(`(${text})`, lineNumber)
        else push(speaking && !readsAsStageDirection(text) ? 'parenthetical' : 'stage_direction', text, lineNumber)
        i = end
        continue
      }
    }

    if (isParenthetical(line)) {
      const inner = stripParens(line)
      if (dualTarget) addDialogue(`(${inner})`, lineNumber)
      else push(speaking && !readsAsStageDirection(inner) ? 'parenthetical' : 'stage_direction', inner, lineNumber)
      continue
    }

    const inline = readInlineCue(line, colonNames)
    if (inline) {
      startCue(inline.cue, lineNumber)
      addDialogue(inline.text, lineNumber)
      continue
    }

    // Directly under a cue, a line in capitals is shouting rather than another cue.
    const lastSpoken = elements.findLast((e) => e.type !== 'blank' && e.type !== 'parenthetical')
    const awaitingLine = speaking && lastSpoken?.type === 'character'
    const cue = awaitingLine && lines[i - 1] ? null : readCue(line)
    const name = cue ? baseName(cue.name) : ''
    // With a blank line on both sides, other evidence has to tell names from shouting and directions.
    const shouted = awaitingLine && !nextLine && !named.has(name) && !heard.has(name)
    const needsLineBelow = /^(?:THE|A|AN)\s/.test(line) || line.includes(',')
    const isName = !needsLineBelow || nextLine || named.has(name) || repeated.has(name)
    if (cue && !shouted && isName) {
      startCue(cue, lineNumber)
      continue
    }

    if (speaking) {
      addDialogue(line, lineNumber)
      continue
    }

    if (
      !bodyStarted &&
      last?.type === 'title' &&
      line.length <= 60 &&
      !/[.!?]$/.test(line) &&
      !LOCATION_PATTERN.test(line)
    ) {
      push('subtitle', line, lineNumber)
      continue
    }

    // Unbracketed lines with no blank line between them are one direction.
    const previous = elements[elements.length - 1]
    if (previous?.type === 'stage_direction' && !lines[i - 1].startsWith('(')) {
      previous.text = `${previous.text} ${line}`
    } else {
      push('stage_direction', line, lineNumber)
    }
  }

  flushLyrics()
  return elements
}

export function mergeDialogueLines(elements: ScriptElement[]): ScriptElement[] {
  const merged: ScriptElement[] = []
  for (const el of elements) {
    const prev = merged[merged.length - 1]
    if (prev && el.type === prev.type && (el.type === 'dialogue' || el.type === 'lyrics')) {
      prev.text = `${prev.text}\n${el.text}`
    } else {
      merged.push({ ...el })
    }
  }
  return merged
}

/**
 * Type corrections are stored by line number. After an edit, moves each one along with
 * its line and drops those whose line was changed.
 */
export function remapOverrides(
  before: string,
  after: string,
  overrides: TypeOverrides,
): TypeOverrides {
  if (Object.keys(overrides).length === 0) return overrides
  const a = before.split('\n')
  const b = after.split('\n')
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    tail++
  }

  const next: TypeOverrides = {}
  const sameCount = a.length === b.length
  for (const [key, type] of Object.entries(overrides)) {
    const line = Number(key)
    if (line <= head) next[line] = type
    else if (line > a.length - tail) next[line + b.length - a.length] = type
    // Typing inside a line keeps its correction, unless the line was emptied.
    else if (sameCount && b[line - 1].trim()) next[line] = type
  }
  return next
}

const LABELS: Record<ScriptElementType, string> = {
  title: 'Title',
  subtitle: 'Subtitle',
  author: 'Author',
  cast_heading: 'Cast Heading',
  cast_entry: 'Cast Entry',
  act: 'Act',
  scene: 'Scene',
  setting: 'Setting',
  character: 'Character',
  parenthetical: 'Parenthetical',
  dialogue: 'Dialogue',
  stage_direction: 'Stage Direction',
  transition: 'Transition',
  lyrics: 'Lyrics',
  song_heading: 'Song',
  blank: 'Blank',
}

export function getElementLabel(type: ScriptElementType): string {
  return LABELS[type]
}

export const ALL_ELEMENT_TYPES = Object.keys(LABELS) as ScriptElementType[]

/** Distinct speaking characters, in order of appearance. */
export function collectCharacterNames(elements: ScriptElement[]): string[] {
  const names = new Set<string>()
  for (const el of elements) {
    if (el.type !== 'character') continue
    for (const cue of [el.text, el.dualCharacter ?? '']) {
      const name = baseName(cue)
      if (name) names.add(name)
    }
  }
  return [...names]
}
