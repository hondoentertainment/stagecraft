/**
 * @vitest-environment jsdom
 */
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SAMPLE_SCRIPT, type ScriptElement } from '../../types/script'
import { buildScriptDocx } from '../docxExport'
import { scriptToFdx } from '../fdxExport'
import { formatScript, type FormattedScript } from '../formatter'
import { scriptToFountain } from '../fountainExport'
import { importScriptFile } from '../importScript'
import { buildScriptPdf } from '../pdfExport'
import { buildSubmissionPackage } from '../submissionExport'
import { longPlay, readPdf } from './helpers'

const PLAY = `The Long Night

By Jane Morrison

ACT I

SCENE I

(A room. Night.)

THE STRANGER
(softly)
Hello there.
Is anyone home?

ANNA
STOP
Who are you?

(THE STRANGER sits. He will wait.)

LIGHTS SHIFT ACROSS THE ROOM.

ANNA (V.O.)
I waited too.

ANNA
Go away.

BEN ^
Come back.
Please.

SONG: "Night Song"

~First line
~Second line

PROLOGUE

JOSÉ
Buenas noches.

BLACKOUT.`

/** What must survive a trip through another format. */
const essence = (script: FormattedScript) =>
  script.elements
    .filter((e) => !['blank', 'title', 'author'].includes(e.type))
    .map((e: ScriptElement) => [e.type, e.text.toUpperCase(), e.dualCharacter, e.dualDialogue].filter(Boolean).join('|'))

async function reimport(content: BlobPart, name: string) {
  const result = await importScriptFile(new File([content], name))
  if (!('text' in result)) throw new Error(result.message)
  return formatScript(result.text)
}

describe('PDF', () => {
  it('draws every speech, on the pages and lines the preview shows', async () => {
    const script = formatScript(longPlay(200))
    const { pageCount, runs } = await readPdf((await buildScriptPdf(script)).blob)
    expect(pageCount).toBe(script.pageCount)

    script.pages.forEach((page, i) => {
      const drawn = runs.filter((r) => r.page === i).map((r) => r.text)
      const expected = page.lines.flatMap((l) => (l ? [l.text, l.right?.text] : [])).filter(Boolean)
      const header = page.header ? [page.header.left, page.header.right] : []
      expect(drawn).toEqual([...header, ...expected])
    })
    expect(Math.min(...runs.map((r) => r.y))).toBeGreaterThan(72)
  })

  it('applies type corrections', async () => {
    const script = formatScript('ACT 1\n\nMarcus\nHello.', DEFAULT_SETTINGS, { 3: 'character' })
    const { runs } = await readPdf((await buildScriptPdf(script)).blob)
    expect(runs.map((r) => r.text)).toContain('MARCUS')
  })

  it('replaces letters the font lacks and says which', async () => {
    const script = formatScript('ACT 1\n\nANNA\nPřítel “café” — 你.')
    const { blob, replaced } = await buildScriptPdf(script)
    expect(replaced).toEqual(['ř', '你'])
    expect((await readPdf(blob)).runs.some((r) => r.text.startsWith('Prítel'))).toBe(true)
  })

  it('handles an empty script', async () => {
    const settings = { ...DEFAULT_SETTINGS, showTitlePage: false }
    for (const raw of ['', '   \n\n', '\n']) {
      const script = formatScript(raw, settings)
      const pdf = await readPdf((await buildScriptPdf(script)).blob)
      expect(script.pageCount).toBe(1)
      expect(script.pages).toEqual([{ kind: 'script', number: settings.pageNumberStartsAt, lines: [] }])
      expect(pdf.pageCount).toBe(script.pageCount)
      expect(pdf.runs).toEqual([])
    }
    const withTitle = formatScript('', DEFAULT_SETTINGS)
    expect(withTitle.pages.map((page) => page.kind)).toEqual(['title'])
    expect((await readPdf((await buildScriptPdf(withTitle)).blob)).pageCount).toBe(1)
  })
})

describe('round trips', () => {
  const original = formatScript(PLAY)

  it('Fountain', async () => {
    const back = await reimport(scriptToFountain(original), 'play.fountain')
    expect(essence(back)).toEqual(essence(original))
    expect(back.titlePage).toMatchObject({ title: 'The Long Night', author: 'Jane Morrison' })
  })

  it('Final Draft', async () => {
    const back = await reimport(scriptToFdx(original), 'play.fdx')
    expect(essence(back)).toEqual(essence(original))
    expect(back.titlePage).toMatchObject({ title: 'The Long Night', author: 'Jane Morrison' })
  })

  it.each(['A Comedy', 'A COMEDY'])('Final Draft restores an authorless subtitle: %s', async (subtitle) => {
    const settings = { ...DEFAULT_SETTINGS, titlePage: {
      ...DEFAULT_SETTINGS.titlePage, title: 'NIGHT', subtitle, contact: 'Agent\n555-0100', copyright: '© 2026',
    } }
    const script = formatScript('ACT ONE\n\nANNA\nHello.', settings)
    const result = await importScriptFile(new File([scriptToFdx(script)], 'play.fdx'))
    if (!('text' in result)) throw new Error(result.message)
    const back = formatScript(result.text, DEFAULT_SETTINGS, result.typeOverrides)
    expect(back.titlePage).toMatchObject({ title: 'NIGHT', subtitle, author: '' })
    expect(result.titlePage).toMatchObject({ title: 'NIGHT', subtitle, contact: 'Agent\n555-0100', copyright: '© 2026' })
    expect(back.body.filter((e) => e.type !== 'blank').map((e) => e.type)).toEqual(['act', 'character', 'dialogue'])
  })

  it('Word', async () => {
    const docx = await buildScriptDocx(formatScript(longPlay(20)))
    const back = await reimport(await docx.arrayBuffer(), 'play.docx')
    expect(back.elements.filter((e) => e.type === 'character')).toHaveLength(20)
    expect(back.elements.filter((e) => e.type === 'dialogue')).toHaveLength(20)
    expect(back.titlePage).toMatchObject({ title: 'MY PLAY', author: 'Jane' })
  })
})

describe('Word document', () => {
  it('measures indents from the margin and restarts page numbers after the front matter', async () => {
    const zip = await JSZip.loadAsync(await (await buildScriptDocx(formatScript(SAMPLE_SCRIPT))).arrayBuffer())
    const xml = await zip.file('word/document.xml')!.async('string')
    // 3.5in from the page edge is 2in past a 1.5in margin.
    expect(xml).toMatch(/w:left="2880"/)
    expect(xml).toMatch(/<w:pgNumType w:start="1"/)
    expect(xml).toMatch(/w:pgSz w:w="12240" w:h="15840"/)
  })
})

describe('submission package', () => {
  it('contains the script, reports and synopsis', async () => {
    const script = formatScript(SAMPLE_SCRIPT, { ...DEFAULT_SETTINGS, synopsis: 'A man misses a train.' })
    const { blob } = await buildSubmissionPackage(script)
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    expect(Object.keys(zip.files).sort()).toEqual([
      'README.txt',
      'cast-of-characters.txt',
      'scene-breakdown.txt',
      'synopsis.txt',
      'the-last-train.pdf',
      'the-last-train.txt',
    ])
    expect(await zip.file('README.txt')!.async('string')).toContain('Title: THE LAST TRAIN')
  })
})
