import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import { downloadBlob, exportFilename } from './export'
import type { FormattedScript } from './formatter'
import { PAGE_HEIGHT, PAGE_WIDTH, type TextRun } from './layout'

const pt = (inches: number) => inches * 72
const HEADER_FROM_TOP = 0.5

export interface PdfResult {
  blob: Blob
  /** Characters the PDF's Courier font has no shape for, shown as a close match or `?`. */
  replaced: string[]
}

/** The built-in Courier covers Western European text only. */
function createEncoder(font: PDFFont) {
  const supported = new Set(font.getCharacterSet())
  const replaced = new Set<string>()
  const has = (char: string) => supported.has(char.codePointAt(0)!)

  const encode = (text: string): string =>
    [...text.normalize('NFC')]
      .map((char) => {
        if (has(char)) return char
        if (/[\s\u200b-\u200d\ufeff]/.test(char)) return /\s/.test(char) ? ' ' : ''
        replaced.add(char)
        const plain = char.normalize('NFKD').replace(/\p{M}/gu, '')
        return plain && [...plain].every(has) ? plain[0] : '?'
      })
      .join('')

  return { encode, replaced }
}

export async function buildScriptPdf(script: FormattedScript): Promise<PdfResult> {
  const { settings, titlePage, pages } = script
  const pdf = await PDFDocument.create()
  const regular = await pdf.embedFont(StandardFonts.Courier)
  const bold = await pdf.embedFont(StandardFonts.CourierBold)
  const italic = await pdf.embedFont(StandardFonts.CourierOblique)
  const { encode, replaced } = createEncoder(regular)

  pdf.setTitle(titlePage.title)
  if (titlePage.author) pdf.setAuthor(titlePage.author)
  pdf.setCreator('Stagecraft')

  for (const page of pages.length ? pages : [{ lines: [], header: undefined }]) {
    const sheet = pdf.addPage([pt(PAGE_WIDTH), pt(PAGE_HEIGHT)])
    const draw = (run: TextRun, y: number, color = rgb(0, 0, 0)) => {
      if (!run.text) return
      sheet.drawText(encode(run.text), {
        x: pt(run.x),
        y,
        size: settings.fontSize,
        font: run.bold ? bold : run.italic ? italic : regular,
        color,
      })
    }

    if (page.header) {
      const y = pt(PAGE_HEIGHT - HEADER_FROM_TOP) - settings.fontSize
      const { left, right } = page.header
      const rightX = PAGE_WIDTH - settings.marginRight - (right.length * settings.fontSize * 0.6) / 72
      draw({ text: left, x: settings.marginLeft }, y, rgb(0.4, 0.4, 0.4))
      draw({ text: right, x: rightX }, y)
    }

    page.lines.forEach((line, row) => {
      if (!line) return
      // Text sits on its baseline, about four fifths of the way down the line.
      const y = pt(PAGE_HEIGHT - settings.marginTop) - (row + 0.8) * settings.fontSize
      draw(line, y)
      if (line.right) draw(line.right, y)
    })
  }

  const bytes = await pdf.save()
  return {
    blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    replaced: [...replaced],
  }
}

export async function downloadScriptPdf(script: FormattedScript): Promise<string | undefined> {
  const { blob, replaced } = await buildScriptPdf(script)
  downloadBlob(blob, `${exportFilename(script)}.pdf`)
  return describeReplacements(replaced)
}

export function describeReplacements(replaced: string[]): string | undefined {
  if (!replaced.length) return undefined
  return `The PDF font has no ${replaced.slice(0, 8).join(' ')}, so the closest plain letter or "?" was used. Print → Save as PDF, or Word, keeps the original characters.`
}
