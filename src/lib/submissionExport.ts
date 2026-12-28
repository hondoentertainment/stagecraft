import JSZip from 'jszip'
import { downloadBlob, exportFilename } from './export'
import type { FormattedScript } from './formatter'
import { buildScriptPdf, describeReplacements } from './pdfExport'
import {
  formatCharacterListReport,
  formatSceneBreakdownReport,
  generateScriptReport,
} from './reports'

export async function buildSubmissionPackage(
  script: FormattedScript,
): Promise<{ blob: Blob; replaced: string[] }> {
  const zip = new JSZip()
  const name = exportFilename(script)
  const report = generateScriptReport(script)
  const synopsis = script.settings.synopsis.trim()
  const pdf = await buildScriptPdf(script)

  zip.file(`${name}.txt`, script.plainText)
  zip.file(`${name}.pdf`, await pdf.blob.arrayBuffer())
  zip.file('cast-of-characters.txt', formatCharacterListReport(report))
  zip.file('scene-breakdown.txt', formatSceneBreakdownReport(report))
  if (synopsis) zip.file('synopsis.txt', synopsis)

  zip.file(
    'README.txt',
    [
      'SUBMISSION PACKAGE',
      '==================',
      '',
      `Title: ${script.titlePage.title}`,
      `Author: ${script.titlePage.author || '—'}`,
      `Pages: ${report.pageCount}`,
      `Estimated runtime: ~${report.runtimeMinutes} minutes`,
      '',
      'Contents:',
      `  ${name}.pdf       — Formatted script (PDF)`,
      `  ${name}.txt       — Formatted script (plain text)`,
      '  cast-of-characters.txt',
      '  scene-breakdown.txt',
      ...(synopsis ? ['  synopsis.txt'] : []),
    ].join('\n'),
  )

  return { blob: await zip.generateAsync({ type: 'blob' }), replaced: pdf.replaced }
}

export async function downloadSubmissionPackage(script: FormattedScript): Promise<string | undefined> {
  const { blob, replaced } = await buildSubmissionPackage(script)
  downloadBlob(blob, `${exportFilename(script)}-submission.zip`)
  return describeReplacements(replaced)
}
