import type { TitlePageInfo } from '../types/script'
import { isCueLine } from './parser'

const TITLE_KEY = /^([A-Za-z][A-Za-z ]*):\s*(.*)$/
const KNOWN_TITLE_KEYS =
  /^(?:title|credit|author|authors|source|notes|draft date|date|contact|copyright|revision)$/i

interface TitleBlock {
  values: Record<string, string>
  /** Index of the first line after the block. */
  end: number
}

function readTitleBlock(lines: string[]): TitleBlock {
  const values: Record<string, string> = {}
  let key = ''
  let i = 0
  while (i < lines.length && !lines[i].trim()) i++
  const start = i
  for (; i < lines.length && lines[i].trim(); i++) {
    const match = /^\s/.test(lines[i]) ? null : lines[i].match(TITLE_KEY)
    if (match && KNOWN_TITLE_KEYS.test(match[1])) {
      key = match[1].toLowerCase()
      values[key] = match[2].trim()
    } else if (key) {
      values[key] = [values[key], lines[i].trim()].filter(Boolean).join('\n')
    } else {
      return { values: {}, end: start }
    }
  }
  return { values, end: i }
}

/** Title page details that are not part of the script text itself. */
export function readFountainTitlePage(fountain: string): Partial<TitlePageInfo> {
  const { values } = readTitleBlock(fountain.replace(/\r\n?/g, '\n').split('\n'))
  const plain = (text?: string) => text && stripEmphasis(text)
  return Object.fromEntries(
    Object.entries({ contact: plain(values.contact), copyright: plain(values.copyright) }).filter(([, v]) => v),
  )
}

function stripEmphasis(text: string): string {
  return text
    .replace(/(?<!\\)(\*{1,3})(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\\\w])_(?=\S)(.+?)(?<=\S)_(?!\w)/g, '$1')
    .replace(/\\([*_])/g, '$1')
}

function bracket(text: string): string {
  return /^\(.*\)$/.test(text) ? text : `(${text})`
}

/**
 * Converts Fountain markup to the plain text the stage parser reads. Action lines are
 * bracketed so they stay stage directions whatever they contain.
 */
export function fountainToRaw(fountain: string): string {
  const lines = fountain
    .replace(/\r\n?/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\[\[[\s\S]*?\]\]/g, '')
    .split('\n')
  const { values, end } = readTitleBlock(lines)
  const output: string[] = []
  const oneLine = (text: string) => stripEmphasis(text).replace(/\n/g, ' ')

  if (values.title) output.push(oneLine(values.title))
  if (values.source) output.push(oneLine(values.source))
  const author = values.author || values.authors
  if (author) output.push(`By ${oneLine(author)}`)
  if (output.length) output.push('')

  let speaking = false
  let seenContent = Boolean(values.title)
  const block = (text: string) => {
    if (output.length && output[output.length - 1] !== '') output.push('')
    output.push(text, '')
    speaking = false
  }

  for (let i = end; i < lines.length; i++) {
    const line = stripEmphasis(lines[i].trim())
    const next = lines[i + 1]?.trim() ?? ''

    if (!line) {
      output.push('')
      // Two spaces on an otherwise empty line continue the speech in Fountain.
      if (lines[i].length < 2) speaking = false
      else if (speaking) output.pop()
      continue
    }
    if (/^={3,}$/.test(line)) continue
    if (/^=\s*[^=]/.test(line)) continue

    if (line.startsWith('#')) {
      const heading = line.replace(/^#+\s*/, '')
      const structural = /^(?:ACT|SCENE|PROLOGUE|EPILOGUE|INTERMISSION)\b/i.test(heading)
      if (structural) block(heading.toUpperCase())
      else if (!seenContent) output.push(heading, '')
      else block(bracket(heading))
    } else if (line.startsWith('~')) {
      output.push(`~${line.slice(1).trim()}`)
      speaking = false
    } else if (/^>.*<$/.test(line)) {
      block(bracket(line.slice(1, -1).trim()))
    } else if (line.startsWith('>')) {
      block(line.slice(1).trim().toUpperCase())
    } else if (line.startsWith('!')) {
      const text = line.slice(1).trim()
      block(/^SONG:/i.test(text) ? text : bracket(text))
    } else if (/^\.[^.]/.test(line)) {
      const heading = line.slice(1).trim()
      block(isCueLine(heading) ? bracket(heading) : heading)
    } else if (/^SONG:/i.test(line) || /^(?:by|written by)\s/i.test(line)) {
      block(line)
    } else if (line.startsWith('@')) {
      output.push(line.slice(1).trim().toUpperCase())
      speaking = true
    } else if (speaking) {
      output.push(line)
    } else if (next && isCueLine(line)) {
      output.push(line)
      speaking = true
    } else if (/^(?:ACT|SCENE|PROLOGUE|EPILOGUE|INTERMISSION|END OF|FADE|BLACKOUT|CURTAIN|THE END|INT\.|EXT\.)/.test(line)) {
      block(line)
    } else if (!seenContent) {
      output.push(line)
    } else {
      block(bracket(line))
    }
    seenContent = true
  }

  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function isFountainContent(text: string): boolean {
  return (
    /^Title:/im.test(text) ||
    /^Author:/im.test(text) ||
    /^\.(INT|EXT)/im.test(text) ||
    /^FADE (IN|OUT)/im.test(text) ||
    /^#/m.test(text) ||
    /^~/m.test(text)
  )
}
