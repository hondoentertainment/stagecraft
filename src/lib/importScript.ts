import type { TitlePageInfo, TypeOverrides } from '../types/script'
import { isCueLine } from './parser'

const MAX_FILE_SIZE = 25 * 1024 * 1024
const SUPPORTED_EXTENSIONS = ['.txt', '.text', '.docx', '.fountain', '.fdx', '.md'] as const

export type SupportedExtension = (typeof SUPPORTED_EXTENSIONS)[number]

interface ImportedText {
  text: string
  titlePage?: Partial<TitlePageInfo>
  typeOverrides?: TypeOverrides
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
  styleName?: string
}

/**
 * Turns Word paragraphs into script lines. Word scripts often separate speeches with
 * spacing rather than empty paragraphs, so indentation and italics mark where one ends.
 */
export function wordParagraphsToText(paragraphs: WordParagraph[]): string {
  return wordParagraphsToScript(paragraphs).text
}

export function wordParagraphsToScript(paragraphs: WordParagraph[]): ImportedText {
  const lines: string[] = []
  const corrections: TypeOverrides = {}
  const speakers = new Set<string>()
  let dialogueIndent: number | null = null
  let cueIndent = 0
  let speaking = false
  let lastDialogueCue: string | null = null
  let parentheticalBeforeDialogue = false
  let spacingAfterParenthetical = false

  const isCharacterStyle = (p?: WordParagraph) => /^(?:character|character cue|speaker)$/i.test(p?.styleName ?? '')
  const isDialogueStyle = (p?: WordParagraph) => /^(?:dialogue|speech)$/i.test(p?.styleName ?? '')
  const looksLikeCue = (p?: WordParagraph) => Boolean(p && (isCharacterStyle(p) ||
    (!isDialogueStyle(p) && isCueLine(p.text.trim()))))
  const looksLikeSpeech = (p?: WordParagraph) => Boolean(p && (isDialogueStyle(p) ||
    (!p.italic && !looksLikeCue(p) && !/^\(/.test(p.text.trim()))))
  // Find the next nonblank paragraph in linear time, even in very spaced scripts.
  const nextMeaningful: number[] = []
  let nextIndex = -1
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    nextMeaningful[i] = nextIndex
    if (paragraphs[i].text.trim()) nextIndex = i
  }

  for (const [i, paragraph] of paragraphs.entries()) {
    const { text, indent, italic } = paragraph
    const line = text.trim()
    const next = paragraphs[nextMeaningful[i]]
    const afterNext = next && paragraphs[nextMeaningful[nextMeaningful[i]]]
    if (!line) {
      // Empty paragraphs after a cue or inside a shouted speech are spacing.
      if (speaking && (dialogueIndent === null ||
        (lastDialogueCue !== null && looksLikeSpeech(next)))) {
        if (parentheticalBeforeDialogue && dialogueIndent === null) spacingAfterParenthetical = true
        continue
      }
      lines.push('')
      speaking = false
      continue
    }
    const bracketed = /^\(/.test(line)
    const characterStyle = isCharacterStyle(paragraph)
    const dialogueStyle = isDialogueStyle(paragraph)
    // Without a separator or a known/styled name, capitals after a parenthetical
    // are as likely to be the first shouted dialogue as a new character.
    const cueAfterParenthetical = parentheticalBeforeDialogue &&
      (speakers.has(line) || (spacingAfterParenthetical && looksLikeSpeech(next)))
    // Prefer the existing speaker for ambiguous contiguous uppercase lines.
    const underCue = speaking && dialogueIndent === null && !cueAfterParenthetical
    const atDialogue = speaking && indent !== cueIndent && (dialogueIndent ?? indent) === indent
    // Same-indent uppercase text is ambiguous. A following ordinary line is
    // evidence for a new speaker; only an immediately repeated shout wins.
    // After ordinary dialogue, a candidate followed by an unknown uppercase
    // line may introduce a speaker whose first line is itself a shout.
    const startsWithShout = lastDialogueCue === null && looksLikeCue(next) &&
      !speakers.has(next?.text.trim() ?? '') && !isCharacterStyle(next) &&
      (!afterNext || looksLikeSpeech(afterNext))
    const sameIndentShout = speaking && dialogueIndent === indent && cueIndent === indent &&
      Boolean(lines[lines.length - 1]) && !speakers.has(line) &&
      (lastDialogueCue === line || !next || (looksLikeCue(next) && !startsWithShout))
    if (characterStyle || (isCueLine(line) && !dialogueStyle && !underCue && !atDialogue && !sameIndentShout)) {
      if (lines.length && lines[lines.length - 1]) lines.push('')
      if (characterStyle) corrections[lines.length + 1] = 'character'
      lines.push(line)
      speakers.add(line)
      speaking = true
      dialogueIndent = null
      cueIndent = indent
      lastDialogueCue = null
      parentheticalBeforeDialogue = false
      spacingAfterParenthetical = false
      continue
    }
    if (!speaking || bracketed) {
      if (speaking && bracketed && dialogueIndent === null) {
        parentheticalBeforeDialogue = true
        spacingAfterParenthetical = false
      }
      lines.push(...text.split('\n').map((l) => l.trim()))
      continue
    }
    const isDirection = !dialogueStyle && (italic || (dialogueIndent !== null && indent !== dialogueIndent))
    if (isDirection) {
      lines.push('', italic ? `(${line})` : line, '')
      speaking = false
      continue
    }
    dialogueIndent ??= indent
    for (const part of text.split('\n').map((l) => l.trim())) {
      if (part) lastDialogueCue = isCueLine(part) ? part : null
      if (isCueLine(part) || (dialogueStyle && part)) corrections[lines.length + 1] = 'dialogue'
      lines.push(part)
    }
  }
  // Preserve correction line numbers while collapsing redundant empty paragraphs.
  const normalized: string[] = []
  const typeOverrides: TypeOverrides = {}
  lines.forEach((line, i) => {
    if (!line && (!normalized.length || !normalized[normalized.length - 1])) return
    normalized.push(line)
    if (corrections[i + 1]) typeOverrides[normalized.length] = corrections[i + 1]
  })
  return { text: normalized.join('\n').trimEnd(), typeOverrides }
}

interface WordNode {
  type: string
  value?: string
  isItalic?: boolean
  styleName?: string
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
      styleName: node.styleName,
    })
    return node
  }
  const arrayBuffer = await file.arrayBuffer()
  await mammoth.convertToHtml({ arrayBuffer }, { transformDocument: visit })
  return wordParagraphsToScript(paragraphs)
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
  return readFdx(xml).text
}

function readFdx(xml: string): ImportedText {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const root = doc.documentElement
  if (doc.querySelector('parsererror') || root.tagName !== 'FinalDraft') {
    throw new Error('Invalid FDX file')
  }

  const lines: string[] = []
  const block = (text: string) => lines.push('', text, '')
  const bracket = (text: string) => (/^\(.*\)$/.test(text) ? text : `(${text})`)

  const titleContent = doc.querySelector('FinalDraft > TitlePage > Content')
  const front = titleContent ? fdxParagraphs(titleContent).map((paragraph) => ({
    text: fdxText(paragraph), alignment: paragraph.getAttribute('Alignment'),
  })).filter((p) => p.text) : []
  const bylineAt = front.findIndex((p) => /^(?:written |a play )?by\b/i.test(p.text))
  const titlePage: Partial<TitlePageInfo> = {}
  const typeOverrides: TypeOverrides = {}
  if (front.length) {
    titlePage.title = front[0].text
    typeOverrides[1] = 'title'
    lines.push(front[0].text)
    // Legacy files with an unmarked second line and no byline remain ambiguous.
    // An aligned title block makes the subtitle identifiable without guessing.
    const subtitle = bylineAt === 2 || (bylineAt < 0 &&
      front[0].alignment === 'Center' && front[1]?.alignment === 'Center')
      ? front[1].text : ''
    if (subtitle) {
      titlePage.subtitle = subtitle
      typeOverrides[lines.length + 1] = 'subtitle'
      lines.push(subtitle)
    }
    if (bylineAt > 0) {
      const inline = front[bylineAt].text.replace(/^(?:written |a play )?by:?\s*/i, '')
      const author = inline || front[bylineAt + 1]?.text
      if (author) {
        titlePage.author = author
        lines.push(`By ${author}`)
      }
    }
    // Footer columns are explicit in Stagecraft's own exported title page.
    const footer = front.slice(1)
    const contact = footer.filter((p) => p.alignment === 'Right').map((p) => p.text).join('\n')
    const copyright = footer.filter((p) => p.alignment === 'Left').map((p) => p.text).join('\n')
    if (contact) titlePage.contact = contact
    if (copyright) titlePage.copyright = copyright
    lines.push('')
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
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), titlePage, typeOverrides }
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
          ? readFdx(await decodeText(file))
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
