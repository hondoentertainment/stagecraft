import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib'

/** A play long enough to break across many pages. Every speech has its own word. */
export function longPlay(speeches: number): string {
  const body = Array.from(
    { length: speeches },
    (_, i) =>
      `${i % 2 ? 'ANNA' : 'MARCUS'}\nThis is speech word${i}x and it carries on for a while so that it has to wrap onto another line, and then a third line as well before it stops.`,
  )
  return `My Play\nBy Jane\n\nACT 1\n\nSCENE 1\n\n(A room.)\n\n${body.join('\n\n')}`
}

export interface PdfText {
  text: string
  x: number
  y: number
  page: number
}

/** Every string drawn in a PDF, with its position in points. */
export async function readPdf(blob: Blob): Promise<{ pageCount: number; runs: PdfText[] }> {
  const pdf = await PDFDocument.load(await blob.arrayBuffer())
  const runs: PdfText[] = []
  pdf.getPages().forEach((page, index) => {
    const contents = page.node.Contents()
    const streams =
      contents instanceof PDFArray
        ? contents.asArray().map((ref) => pdf.context.lookup(ref))
        : [contents]
    for (const stream of streams) {
      if (!(stream instanceof PDFRawStream)) continue
      const source = inflateSync(stream.contents).toString('latin1')
      for (const m of source.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm\s*(?:[\d.]+ TL\s*)?<([0-9A-F]*)> Tj/g)) {
        runs.push({
          x: Number(m[1]),
          y: Number(m[2]),
          text: Buffer.from(m[3], 'hex').toString('latin1'),
          page: index,
        })
      }
    }
  })
  return { pageCount: pdf.getPageCount(), runs }
}
