import type { TitlePageInfo } from '../types/script'
import { isCueLine } from './parser'

const MAX_FILE_SIZE = 25 * 1024 * 1024
const SUPPORTED_EXTENSIONS = ['.txt', '.text', '.docx', '.fountain', '.fdx', '.md'] as const

export type SupportedExtension = (typeof SUPPORTED_EXTENSIONS)[number]

interface ImportedText {
  text: string
  titlePage?: Partial<TitlePageInfo>
}

export interface ImportResult extends ImportedText {
  filename: string
  format: SupportedExtension
}

export interface ImportError {
  message: string
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.')
  return dot === -1 ? '' : filename.slice(dot).toLowerCase()
}

export function getAcceptedFileTypes(): string {
  return SUPPORTED_EXTENSIONS.join(',')
}

/** Older editors save plain text as Windows-1252, which is not valid UTF-8. */
async function decodeText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

async function readTextFile(file: File, ext: string): Promise<ImportedText> {
  const text = await decodeText(file)
  if (ext === '.fountain' || ext === '.md') {
    const { fountainToRaw, isFountainContent, readFountainTitlePage } = await import('./fountainParser')
    if (ext === '.fountain' || isFountainContent(text)) {
      return { text: fountainToRaw(text), titlePage: readFountainTitlePage(text) }
    }
  }
  return { text }
}

export interface WordParagraph {
  text: string
  indent: number
  italic: boolean
}

/**
 * Turns Word paragraphs into script lines. Word scripts often separate speeches with
 * spacing rather than empty paragraphs, so indentation and italics mark where one ends.
 */
export function wordParagraphsToText(paragraphs: WordParagraph[]): string {
  const lines: string[] = []
  let dialogueIndent: number | null = null
  let cueIndent = 0
  let speaking = false

  for (const { text, indent, italic } of paragraphs) {
    const line = text.trim()
    if (!line) {
      lines.push('')
      // An empty paragraph right after a cue is only spacing.
      const previous = lines[lines.length - 2] ?? ''
      if (!isCueLine(previous)) speaking = false
      continue
    }
    const bracketed = /^\(/.test(line)
    // Capitals right under a cue, or set at the dialogue's own indent, are shouting.
    const underCue = speaking && dialogueIndent === null && isCueLine(lines[lines.length - 1] ?? '')
    const atDialogue = speaking && indent !== cueIndent && (dialogueIndent ?? indent) === indent
    if (isCueLine(line) && !underCue && !atDialogue) {
      if (lines.length && lines[lines.length - 1]) lines.push('')
      lines.push(line)
      speaking = true
      dialogueIndent = null
      cueIndent = indent
      continue
    }
    if (!speaking || bracketed) {
      lines.push(...text.split('\n').map((l) => l.trim()))
      continue
    }
    const isDirection = italic || (dialogueIndent !== null && indent !== dialogueIndent)
    if (isDirection) {
      lines.push('', italic ? `(${line})` : line, '')
      speaking = false
      continue
    }
    if (dialogueIndent === null && !lines[lines.length - 1]) lines.pop()
    dialogueIndent ??= indent
    lines.push(...text.split('\n').map((l) => l.trim()))
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

interface WordNode {
  type: string
  value?: string
  isItalic?: boolean
  indent?: { start?: string | null }
  children?: WordNode[]
}

function wordText(node: WordNode): string {
  if (node.type === 'text') return node.value ?? ''
  if (node.type === 'tab') return '\t'
  if (node.type === 'break') return '\n'
  return (node.children ?? []).map(wordText).join('')
}

async function readDocxFile(file: File): Promise<ImportedText> {
  const { default: mammoth } = await import('mammoth')
  const paragraphs: WordParagraph[] = []
  const visit = (node: WordNode): WordNode => {
    if (node.type !== 'paragraph') {
      node.children?.forEach(visit)
      return node
    }
    const runs = (node.children ?? []).filter((c) => c.type === 'run' && wordText(c).trim())
    paragraphs.push({
      text: wordText(node),
      indent: Number(node.indent?.start ?? 0) || 0,
      italic: runs.length > 0 && runs.every((r) => r.isItalic),
    })
    return node
  }
  const arrayBuffer = await file.arrayBuffer()
  await mammoth.convertToHtml({ arrayBuffer }, { transformDocument: visit })
  return { text: wordParagraphsToText(paragraphs) }
}

function fdxParagraphs(root: Element): Element[] {
  return [...root.children].filter((el) => el.tagName === 'Paragraph')
}

function fdxText(paragraph: Element): string {
  return [...paragraph.children]
    .filter((el) => el.tagName === 'Text')
    .map((el) => el.textContent ?? '')
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

export function fdxToRaw(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const root = doc.documentElement
  if (doc.querySelector('parsererror') || root.tagName !== 'FinalDraft') {
    throw new Error('Invalid FDX file')
  }

  const lines: string[] = []
  const block = (text: string) => lines.push('', text, '')
  const bracket = (text: string) => (/^\(.*\)$/.test(text) ? text : `(${text})`)

  const titleContent = doc.querySelector('FinalDraft > TitlePage > Content')
  const front = titleContent ? fdxParagraphs(titleContent).map(fdxText).filter(Boolean) : []
  const bylineAt = front.findIndex((t) => /^(?:written |a play )?by\b/i.test(t))
  if (bylineAt > 0) {
    const inline = front[bylineAt].replace(/^(?:written |a play )?by:?\s*/i, '')
    const author = inline || front[bylineAt + 1]
    lines.push(front[0])
    if (bylineAt === 2) lines.push(front[1])
    if (author) lines.push(`By ${author}`)
    lines.push('')
  } else if (front.length) {
    lines.push(front[0], '')
  }

  const write = (paragraph: Element, dual: boolean): void => {
    const nested = [...paragraph.children].find((el) => el.tagName === 'DualDialogue')
    if (nested) {
      let speakers = 0
      for (const child of fdxParagraphs(nested)) {
        if (child.getAttribute('Type') === 'Character') speakers++
        write(child, speakers > 1)
      }
      lines.push('')
      return
    }
    const text = fdxText(paragraph)
    if (!text) return
    switch (paragraph.getAttribute('Type')) {
      case 'Character':
        lines.push('', `${text.toUpperCase()}${dual ? ' ^' : ''}`)
        break
      case 'Parenthetical':
        lines.push(bracket(text))
        break
      case 'Dialogue':
        lines.push(text)
        break
      case 'Lyrics':
      case 'Singing':
        lines.push(`~${text}`)
        break
      case 'Scene Heading':
      case 'New Act':
      case 'End of Act':
      case 'Transition':
        block(text.toUpperCase())
        break
      default:
        block(/^SONG:/i.test(text) ? text : bracket(text))
    }
  }

  const content = [...root.children].find((el) => el.tagName === 'Content')
  if (!content) throw new Error('Invalid FDX file')
  for (const paragraph of fdxParagraphs(content)) write(paragraph, false)
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export async function importScriptFile(file: File): Promise<ImportResult | ImportError> {
  if (file.size > MAX_FILE_SIZE) {
    return { message: 'File is too large. Maximum size is 25 MB.' }
  }

  const extension = getExtension(file.name)
  const ext = SUPPORTED_EXTENSIONS.find((supported) => supported === extension)
  if (!ext) {
    return {
      message:
        extension === '.pdf' || extension === '.doc'
          ? `Stagecraft cannot read ${extension} files. Save the script as .docx or .txt and upload that.`
          : `Unsupported file type. Use ${SUPPORTED_EXTENSIONS.join(', ')}.`,
    }
  }

  try {
    const imported =
      ext === '.docx'
        ? await readDocxFile(file)
        : ext === '.fdx'
          ? { text: fdxToRaw(await decodeText(file)) }
          : await readTextFile(file, ext)

    if (!imported.text.trim()) {
      return { message: 'The uploaded file appears to be empty.' }
    }
    return { ...imported, filename: file.name, format: ext }
  } catch {
    return {
      message: 'Could not read the file. It may be corrupted or password-protected.',
    }
  }
}

export function deriveTitleFromImport(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').replace(/[-_\s]+/g, ' ').trim()
}
