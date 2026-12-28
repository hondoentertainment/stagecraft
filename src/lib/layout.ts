import type { CastMember, FormatSettings, ScriptElement, TitlePageInfo } from '../types/script'
import { formatCastEntry } from './castPage'
import { capitalizeNames } from './names'
import { formatNumber } from './numbers'
import { groupSpeeches, type ScriptBlock, type Speech } from './speeches'

/**
 * The one place that decides where every line of a manuscript goes. The preview,
 * print view, PDF and plain text all draw these lines, so they cannot disagree
 * about wrapping or page breaks.
 */

export const PAGE_WIDTH = 8.5
export const PAGE_HEIGHT = 11
const POINTS_PER_INCH = 72
/** Courier is 0.6 em wide, which is 10 characters to the inch at 12pt. */
const COURIER_WIDTH = 0.6

export type LineKind =
  | 'title' | 'title-detail' | 'cast-heading' | 'cast'
  | 'act' | 'scene' | 'setting' | 'direction' | 'character' | 'parenthetical'
  | 'dialogue' | 'lyrics' | 'song' | 'transition' | 'more'

export interface TextRun {
  text: string
  /** Inches from the left edge of the page. */
  x: number
  bold?: boolean
  italic?: boolean
}

export interface LayoutLine extends TextRun {
  kind: LineKind
  /** Second column: dual dialogue, or contact details on the title page. */
  right?: TextRun
}

/** `null` is an empty line. */
export type PageLine = LayoutLine | null

export interface LayoutPage {
  kind: 'title' | 'cast' | 'script'
  number?: number
  header?: { left: string; right: string }
  lines: PageLine[]
}

interface FlowBlock {
  gap: number
  /** Repeated with (CONT'D) when the block continues on the next page. */
  head: PageLine[]
  body: PageLine[]
  cue?: string
  keepWithNext?: boolean
  unbreakable?: boolean
}

export function charWidthInches(settings: FormatSettings): number {
  return (settings.fontSize * COURIER_WIDTH) / POINTS_PER_INCH
}

export function linesPerPage(settings: FormatSettings): number {
  const room =
    ((PAGE_HEIGHT - settings.marginTop - settings.marginBottom) * POINTS_PER_INCH) /
    settings.fontSize
  return Math.max(10, Math.floor(Math.min(settings.linesPerPage, room + 1e-6)))
}

export function wrapText(text: string, maxChars: number): string[] {
  const max = Math.max(1, Math.floor(maxChars))
  const lines: string[] = []
  let current = ''
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (word.length > max) {
      if (current) lines.push(current)
      current = ''
      lines.push(word.slice(0, max))
      word = word.slice(max)
    }
    if (!word) continue
    if (current && current.length + 1 + word.length > max) {
      lines.push(current)
      current = word
    } else {
      current = current ? `${current} ${word}` : word
    }
  }
  if (current) lines.push(current)
  return lines
}

export function headingLabel(type: 'act' | 'scene', text: string, settings: FormatSettings): string {
  if (/^(?:PROLOGUE|EPILOGUE|INTERMISSION|ENTR['’]ACTE)$/.test(text)) return text
  const known = /^(?:\d+[A-Z]?|[IVXLC]+|[A-Z]+)$/.test(text)
  return known ? `${type.toUpperCase()} ${formatNumber(text, settings.actSceneStyle)}` : text
}

export function directionText(
  text: string,
  settings: FormatSettings,
  characterNames: string[],
): string {
  const whole = text.trim().match(/^\(([\s\S]*)\)\.?$/)
  const inner = capitalizeNames(whole ? whole[1].trim() : text.trim(), characterNames)
  return settings.stageDirectionStyle === 'parentheses' ? `(${inner})` : inner
}

/** Column positions for two people speaking at once. */
export function dualColumns(settings: FormatSettings): { left: number; right: number; width: number } {
  const left = Math.max(settings.marginLeft, Math.min(settings.dialogueIndent, 2))
  const usable = PAGE_WIDTH - settings.marginRight - left
  const gutter = 0.3
  return { left, right: left + (usable + gutter) / 2, width: (usable - gutter) / 2 }
}

class Composer {
  readonly names: string[]
  readonly settings: FormatSettings
  private readonly cw: number

  constructor(settings: FormatSettings, names: string[]) {
    this.settings = settings
    this.names = names
    this.cw = charWidthInches(settings)
  }

  private fit(inches: number): number {
    return Math.floor(inches / this.cw + 1e-6)
  }

  paragraph(kind: LineKind, text: string, indent: number, style: Partial<TextRun> = {}): LayoutLine[] {
    const x = Math.max(indent, this.settings.marginLeft)
    const width = this.fit(PAGE_WIDTH - this.settings.marginRight - x)
    return text
      .split('\n')
      .flatMap((line) => wrapText(line, width))
      .map((line) => ({ kind, text: line, x, ...style }))
  }

  aligned(kind: LineKind, text: string, align: 'center' | 'right', style: Partial<TextRun> = {}): LayoutLine[] {
    const { marginLeft, marginRight } = this.settings
    const width = PAGE_WIDTH - marginLeft - marginRight
    return wrapText(text, this.fit(width)).map((line) => {
      const spare = width - line.length * this.cw
      return { kind, text: line, x: marginLeft + (align === 'center' ? spare / 2 : spare), ...style }
    })
  }

  private speech(speech: Speech): FlowBlock {
    const { settings } = this
    const { cue, parts } = speech
    const spacer: PageLine[] = settings.doubleSpaceAfterCharacter ? [null] : []

    if (cue.dualCharacter) {
      const { left, right, width } = dualColumns(settings)
      const chars = this.fit(width)
      const column = (text: string) => text.split('\n').flatMap((l) => wrapText(l, chars))
      const mine = column(
        parts.map((p) => (p.type === 'parenthetical' ? `(${p.text})` : p.text)).join('\n'),
      )
      const theirs = column(cue.dualDialogue ?? '')
      const body = Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => ({
        kind: 'dialogue' as const,
        text: mine[i] ?? '',
        x: left,
        right: theirs[i] ? { text: theirs[i], x: right } : undefined,
      }))
      const leftNames = column(cue.text)
      const rightNames = column(cue.dualCharacter)
      const head = Array.from({ length: Math.max(leftNames.length, rightNames.length) }, (_, i): LayoutLine => ({
        kind: 'character',
        text: leftNames[i] ?? '',
        x: left,
        bold: true,
        right: rightNames[i] ? { text: rightNames[i], x: right, bold: true } : undefined,
      }))
      return { gap: 1, head: [...head, ...spacer], body, unbreakable: true }
    }

    return {
      gap: 1,
      cue: cue.text,
      head: [
        ...this.paragraph('character', cue.text.toUpperCase(), settings.characterIndent, { bold: true }),
        ...(parts.length ? spacer : []),
      ],
      body: parts.flatMap((part) =>
        part.type === 'parenthetical'
          ? this.paragraph('parenthetical', `(${part.text})`, settings.parentheticalIndent, { italic: true })
          : this.paragraph('dialogue', part.text, settings.dialogueIndent),
      ),
    }
  }

  private single(el: ScriptElement): FlowBlock {
    const { settings } = this
    const block = (lines: PageLine[], extra: Partial<FlowBlock> = {}): FlowBlock => ({
      gap: 1, head: [], body: lines, ...extra,
    })
    switch (el.type) {
      case 'act':
      case 'scene':
        return block(
          this.aligned(el.type, headingLabel(el.type, el.text, settings), 'center', { bold: true }),
          { gap: el.type === 'act' ? 2 : 1, keepWithNext: true, unbreakable: true },
        )
      case 'setting':
      case 'stage_direction':
        return block(
          this.paragraph(
            el.type === 'setting' ? 'setting' : 'direction',
            directionText(el.text, settings, this.names),
            settings.stageDirectionIndent,
            { italic: settings.stageDirectionStyle === 'italic' },
          ),
        )
      case 'song_heading':
        return block(this.aligned('song', `"${el.text}"`, 'center', { bold: true }), {
          keepWithNext: true,
          unbreakable: true,
        })
      case 'lyrics': {
        const text = settings.lyricsStyle === 'uppercase' ? el.text.toUpperCase() : el.text
        return block(this.paragraph('lyrics', text, settings.dialogueIndent + 0.5, { bold: true }))
      }
      case 'transition':
        return block(this.aligned('transition', el.text.toUpperCase(), 'right', { bold: true }))
      case 'parenthetical':
        return block(this.paragraph('parenthetical', `(${el.text})`, settings.parentheticalIndent, { italic: true }))
      default:
        return block(this.paragraph('dialogue', el.text, settings.dialogueIndent))
    }
  }

  block(block: ScriptBlock): FlowBlock {
    return block.kind === 'speech' ? this.speech(block) : this.single(block.element)
  }

  more(): LayoutLine {
    return { kind: 'more', text: '(MORE)', x: Math.max(this.settings.characterIndent, this.settings.marginLeft) }
  }

  continued(cue: string): PageLine[] {
    const label = /CONT['’]?D/i.test(cue) ? cue : `${cue} (CONT'D)`
    return [
      ...this.paragraph('character', label.toUpperCase(), this.settings.characterIndent, { bold: true }),
      ...(this.settings.doubleSpaceAfterCharacter ? [null] : []),
    ]
  }
}

export function flowBlocks(elements: ScriptElement[], settings: FormatSettings, names: string[]): FlowBlock[] {
  const composer = new Composer(settings, names)
  return groupSpeeches(elements)
    .map((block) => composer.block(block))
    .filter((block) => block.head.length + block.body.length > 0)
}

/** The fewest lines left at the foot, or carried to the top, when a paragraph is split. */
const MIN_SPLIT = 2

export function paginate(
  elements: ScriptElement[],
  settings: FormatSettings,
  names: string[],
): PageLine[][] {
  const composer = new Composer(settings, names)
  const capacity = linesPerPage(settings)
  // A name too tall to repeat on every page flows like any other text.
  const blocks = flowBlocks(elements, settings, names).map((b) =>
    b.head.length > capacity / 2 ? { ...b, head: [], body: [...b.head, ...b.body], cue: undefined } : b,
  )
  const pages: PageLine[][] = []
  let page: PageLine[] = []

  const newPage = () => {
    if (page.length) pages.push(page)
    page = []
  }
  const canSplit = (b: FlowBlock) => !b.unbreakable && b.body.length >= MIN_SPLIT * 2
  /** Lines that must fit here for the block to start on this page at all. */
  const smallestStart = (index: number): number => {
    const b = blocks[index]
    if (!b) return 0
    const full = b.gap + b.head.length + b.body.length
    if (b.keepWithNext) return full + smallestStart(index + 1)
    return canSplit(b) ? Math.min(full, b.gap + b.head.length + MIN_SPLIT + (b.cue ? 1 : 0)) : full
  }

  blocks.forEach((block, index) => {
    if (page.length && page.length + smallestStart(index) > capacity) newPage()
    if (page.length) page.push(...Array<null>(block.gap).fill(null))

    let head = block.head
    let body = block.body
    while (page.length + head.length + body.length > capacity) {
      const reserve = block.cue ? 1 : 0
      const room = Math.max(1, capacity - page.length - head.length - reserve)
      const take = Math.max(1, Math.min(room, body.length - (canSplit(block) ? MIN_SPLIT : 1)))
      page.push(...head, ...body.slice(0, take))
      if (block.cue) page.push(composer.more())
      newPage()
      head = block.cue ? composer.continued(block.cue) : []
      body = body.slice(take)
    }
    page.push(...head, ...body)
  })
  newPage()
  return pages
}

function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
}

function layoutTitlePages(titlePage: TitlePageInfo, settings: FormatSettings): LayoutPage[] {
  const composer = new Composer(settings, [])
  const rows = linesPerPage(settings)
  const middle: PageLine[] = composer.aligned('title', titlePage.title.toUpperCase(), 'center', { bold: true })
  if (titlePage.subtitle) {
    middle.push(null, ...composer.aligned('title-detail', titlePage.subtitle, 'center', { italic: true }))
  }
  if (titlePage.author) {
    middle.push(null, null, ...composer.aligned('title-detail', `by ${titlePage.author}`, 'center'))
  }

  const half = Math.floor((PAGE_WIDTH - settings.marginLeft - settings.marginRight) / 2 / charWidthInches(settings)) - 1
  const contact = titlePage.contact.split('\n').flatMap((l) => wrapText(l, half))
  const copyright = titlePage.copyright.split('\n').flatMap((l) => wrapText(l, half))
  const contactWidth = Math.max(0, ...contact.map((l) => l.length)) * charWidthInches(settings)
  const footRows = Math.max(contact.length, copyright.length)
  const foot = Array.from({ length: footRows }, (_, i): LayoutLine => {
    const right = contact[i - (footRows - contact.length)]
    return {
      kind: 'title-detail',
      text: copyright[i - (footRows - copyright.length)] ?? '',
      x: settings.marginLeft,
      right: right ? { text: right, x: PAGE_WIDTH - settings.marginRight - contactWidth } : undefined,
    }
  })

  const top = Math.max(0, Math.min(Math.floor(rows / 3), rows - middle.length - foot.length))
  const lines: PageLine[] = [...Array<null>(top).fill(null), ...middle]
  if (foot.length) {
    lines.push(...Array<null>(Math.max(1, rows - lines.length - foot.length)).fill(null), ...foot)
  }
  return chunk(lines, rows).map((part) => ({ kind: 'title', lines: part }))
}

function layoutCastPages(members: CastMember[], settings: FormatSettings): LayoutPage[] {
  const composer = new Composer(settings, [])
  const capacity = linesPerPage(settings)
  const pages: LayoutPage[] = []
  let lines: PageLine[] = [
    ...composer.aligned('cast-heading', 'CAST OF CHARACTERS', 'center', { bold: true }),
    null,
  ]
  for (const member of members) {
    const entry = composer.paragraph('cast', formatCastEntry(member), settings.marginLeft)
    if (lines.length && lines.length + entry.length > capacity) {
      pages.push({ kind: 'cast', lines })
      lines = []
    }
    const parts = chunk(entry, capacity)
    pages.push(...parts.slice(0, -1).map((part) => ({ kind: 'cast' as const, lines: part })))
    lines.push(...parts[parts.length - 1])
    if (lines.length < capacity) lines.push(null)
  }
  pages.push({ kind: 'cast', lines })
  return pages
}

export function layoutPages(input: {
  titlePage: TitlePageInfo
  castMembers: CastMember[]
  body: ScriptElement[]
  characterNames: string[]
  settings: FormatSettings
}): LayoutPage[] {
  const { titlePage, castMembers, body, characterNames, settings } = input
  const pages: LayoutPage[] = []
  if (settings.showTitlePage) pages.push(...layoutTitlePages(titlePage, settings))
  if (settings.showCastPage && castMembers.length) pages.push(...layoutCastPages(castMembers, settings))

  paginate(body, settings, characterNames).forEach((lines, i) => {
    const number = settings.pageNumberStartsAt + i
    const room = Math.floor((PAGE_WIDTH - settings.marginLeft - settings.marginRight) / charWidthInches(settings)) - 6
    pages.push({
      kind: 'script',
      number,
      header: settings.includePageNumbers
        ? { left: titlePage.title.slice(0, room), right: String(number) }
        : undefined,
      lines,
    })
  })
  // An empty manuscript still occupies one physical sheet (PDF and print require it).
  if (!pages.length) pages.push({ kind: 'script', number: settings.pageNumberStartsAt, lines: [] })
  return pages
}

/** Unpaged text, with positions turned into spaces from the left margin. */
export function linesToText(lines: PageLine[], settings: FormatSettings): string[] {
  const cw = charWidthInches(settings)
  const column = (x: number) => Math.max(0, Math.round((x - settings.marginLeft) / cw))
  return lines.map((line) => {
    if (!line) return ''
    let text = ' '.repeat(column(line.x)) + line.text
    if (line.right) text = `${text.padEnd(column(line.right.x) - 1)} ${line.right.text}`
    return text.trimEnd()
  })
}
