import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  Tab,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
  convertInchesToTwip,
  type IParagraphOptions,
} from 'docx'
import { formatCastEntry } from './castPage'
import { downloadBlob, exportFilename } from './export'
import type { FormattedScript } from './formatter'
import { directionText, dualColumns, headingLabel, PAGE_HEIGHT, PAGE_WIDTH } from './layout'
import { groupSpeeches, type ScriptBlock, type Speech } from './speeches'

const SCRIPT_FONT = 'Courier New'
const inch = convertInchesToTwip
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'auto' }

interface RunStyle {
  bold?: boolean
  italics?: boolean
}

/** Builds Word paragraphs. Word does its own line and page breaking, so text stays editable. */
class DocxWriter {
  private readonly script: FormattedScript

  constructor(script: FormattedScript) {
    this.script = script
  }

  private get settings() {
    return this.script.settings
  }

  run(text: string, style: RunStyle = {}): TextRun {
    return new TextRun({ text, font: SCRIPT_FONT, size: this.settings.fontSize * 2, ...style })
  }

  paragraph(text: string, style: RunStyle = {}, options: IParagraphOptions = {}): Paragraph {
    return new Paragraph({
      children: text ? [this.run(text, style)] : [this.run('')],
      widowControl: true,
      ...options,
      spacing: { line: this.settings.fontSize * 20, lineRule: LineRuleType.EXACT, ...options.spacing },
    })
  }

  blank(options: IParagraphOptions = {}): Paragraph {
    return this.paragraph('', {}, options)
  }

  /** Settings measure indents from the page edge; Word measures them from the margin. */
  private indent(fromPageEdge: number): IParagraphOptions {
    return { indent: { left: inch(Math.max(0, fromPageEdge - this.settings.marginLeft)) } }
  }

  private speech({ cue, parts }: Speech): (Paragraph | Table)[] {
    const { settings } = this
    const cueSpacing = settings.doubleSpaceAfterCharacter ? { after: settings.fontSize * 20 } : {}
    const cueParagraph = (name: string, options: IParagraphOptions = {}) =>
      this.paragraph(name.toUpperCase(), { bold: true }, { keepNext: true, spacing: cueSpacing, ...options })

    if (cue.dualCharacter) {
      const columns = dualColumns(settings)
      const width = inch(columns.right - columns.left)
      const cell = (name: string, lines: string[]) =>
        new TableCell({
          width: { size: width, type: WidthType.DXA },
          margins: { right: inch(0.2) },
          borders: { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER },
          children: [cueParagraph(name), ...lines.map((line) => this.paragraph(line))],
        })
      const mine = parts.flatMap((p) => (p.type === 'parenthetical' ? [`(${p.text})`] : p.text.split('\n')))
      return [
        new Table({
          width: { size: width * 2, type: WidthType.DXA },
          columnWidths: [width, width],
          indent: { size: inch(columns.left - settings.marginLeft), type: WidthType.DXA },
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                cell(cue.text, mine),
                cell(cue.dualCharacter, (cue.dualDialogue ?? '').split('\n').filter(Boolean)),
              ],
            }),
          ],
        }),
      ]
    }

    return [
      cueParagraph(cue.text, this.indent(settings.characterIndent)),
      ...parts.flatMap((part) =>
        part.type === 'parenthetical'
          ? [this.paragraph(`(${part.text})`, { italics: true }, { keepNext: true, ...this.indent(settings.parentheticalIndent) })]
          : part.text.split('\n').map((line) => this.paragraph(line, {}, this.indent(settings.dialogueIndent))),
      ),
    ]
  }

  private block(block: ScriptBlock): (Paragraph | Table)[] {
    if (block.kind === 'speech') return this.speech(block)
    const { settings, characterNames } = this.script
    const el = block.element
    switch (el.type) {
      case 'act':
      case 'scene':
        return [
          this.paragraph(headingLabel(el.type, el.text, settings), { bold: true }, {
            alignment: AlignmentType.CENTER,
            keepNext: true,
          }),
        ]
      case 'setting':
      case 'stage_direction':
        return [
          this.paragraph(
            directionText(el.text, settings, characterNames),
            { italics: settings.stageDirectionStyle === 'italic' },
            this.indent(settings.stageDirectionIndent),
          ),
        ]
      case 'song_heading':
        return [this.paragraph(`"${el.text}"`, { bold: true }, { alignment: AlignmentType.CENTER, keepNext: true })]
      case 'lyrics':
        return el.text
          .split('\n')
          .map((line) =>
            this.paragraph(
              settings.lyricsStyle === 'uppercase' ? line.toUpperCase() : line,
              { bold: true },
              this.indent(settings.dialogueIndent + 0.5),
            ),
          )
      case 'transition':
        return [this.paragraph(el.text.toUpperCase(), { bold: true }, { alignment: AlignmentType.RIGHT })]
      case 'parenthetical':
        return [this.paragraph(`(${el.text})`, { italics: true }, this.indent(settings.parentheticalIndent))]
      default:
        return el.text.split('\n').map((line) => this.paragraph(line, {}, this.indent(settings.dialogueIndent)))
    }
  }

  body(): (Paragraph | Table)[] {
    return groupSpeeches(this.script.body).flatMap((block, i) => [
      ...(i ? [this.blank()] : []),
      ...this.block(block),
    ])
  }

  titlePage(): Paragraph[] {
    const { titlePage } = this.script
    const centered = { alignment: AlignmentType.CENTER }
    const paragraphs = [
      ...Array.from({ length: 16 }, () => this.blank()),
      this.paragraph(titlePage.title.toUpperCase(), { bold: true }, centered),
    ]
    if (titlePage.subtitle) {
      paragraphs.push(this.blank(), this.paragraph(titlePage.subtitle, { italics: true }, centered))
    }
    if (titlePage.author) {
      paragraphs.push(this.blank(), this.blank(), this.paragraph(`by ${titlePage.author}`, {}, centered))
    }
    const foot = [
      ...titlePage.copyright.split('\n').filter(Boolean).map((line) => this.paragraph(line)),
      ...titlePage.contact
        .split('\n')
        .filter(Boolean)
        .map((line) => this.paragraph(line, {}, { alignment: AlignmentType.RIGHT })),
    ]
    if (foot.length) paragraphs.push(...Array.from({ length: 14 }, () => this.blank()), ...foot)
    return paragraphs
  }

  castPage(pageBreakBefore: boolean): Paragraph[] {
    return [
      this.paragraph('CAST OF CHARACTERS', { bold: true }, { alignment: AlignmentType.CENTER, pageBreakBefore }),
      this.blank(),
      ...this.script.castMembers.flatMap((m) => [this.paragraph(formatCastEntry(m)), this.blank()]),
    ]
  }

  header(): Header {
    const { settings, titlePage } = this.script
    const size = settings.fontSize * 2
    return new Header({
      children: [
        new Paragraph({
          tabStops: [
            { type: TabStopType.RIGHT, position: inch(PAGE_WIDTH - settings.marginLeft - settings.marginRight) },
          ],
          children: [
            new TextRun({ text: titlePage.title, font: SCRIPT_FONT, size, color: '666666' }),
            new TextRun({ children: [new Tab(), PageNumber.CURRENT], font: SCRIPT_FONT, size }),
          ],
        }),
      ],
    })
  }
}

export async function buildScriptDocx(script: FormattedScript): Promise<Blob> {
  const { settings, titlePage, castMembers } = script
  const writer = new DocxWriter(script)
  const page = {
    size: { width: inch(PAGE_WIDTH), height: inch(PAGE_HEIGHT) },
    margin: {
      top: inch(settings.marginTop),
      right: inch(settings.marginRight),
      bottom: inch(settings.marginBottom),
      left: inch(settings.marginLeft),
      header: inch(0.5),
    },
  }

  const showCast = settings.showCastPage && castMembers.length > 0
  const front = [
    ...(settings.showTitlePage ? writer.titlePage() : []),
    ...(showCast ? writer.castPage(settings.showTitlePage) : []),
  ]

  const doc = new Document({
    title: titlePage.title,
    creator: titlePage.author || 'Stagecraft',
    sections: [
      ...(front.length ? [{ properties: { page }, children: front }] : []),
      {
        properties: { page: { ...page, pageNumbers: { start: settings.pageNumberStartsAt } } },
        headers: settings.includePageNumbers ? { default: writer.header() } : undefined,
        children: writer.body(),
      },
    ],
  })
  return Packer.toBlob(doc)
}

export async function downloadScriptDocx(script: FormattedScript): Promise<void> {
  downloadBlob(await buildScriptDocx(script), `${exportFilename(script)}.docx`)
}
