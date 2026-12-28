import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SAMPLE_SCRIPT } from '../../types/script'
import { formatScript } from '../formatter'
import { PAGE_WIDTH, charWidthInches, linesPerPage, wrapText, type LayoutPage } from '../layout'
import { FORMAT_PRESETS, getPresetSettings } from '../presets'
import { longPlay } from './helpers'

const texts = (page: LayoutPage) => page.lines.flatMap((l) => (l ? [l.text] : []))
const scriptPages = (pages: LayoutPage[]) => pages.filter((p) => p.kind === 'script')

describe('page layout', () => {
  it.each(FORMAT_PRESETS.map((p) => p.id))('keeps every line inside the margins: %s', (id) => {
    const settings = getPresetSettings(id)
    const script = formatScript(`${longPlay(60)}\n\nANNA\n${'x'.repeat(200)}\n\n(${'long direction '.repeat(80)})`, settings)
    const rightEdge = PAGE_WIDTH - settings.marginRight + 0.001
    for (const page of script.pages) {
      expect(page.lines.length).toBeLessThanOrEqual(linesPerPage(settings))
      for (const line of page.lines) {
        if (!line) continue
        expect(line.x).toBeGreaterThanOrEqual(settings.marginLeft - 0.001)
        expect(line.x + line.text.length * charWidthInches(settings)).toBeLessThanOrEqual(rightEdge)
      }
    }
  })

  it('puts every word on a page', () => {
    const all = formatScript(longPlay(200)).pages.flatMap(texts).join(' ')
    for (let i = 0; i < 200; i++) expect(all).toContain(`word${i}x`)
  })

  it('marks a speech that runs onto the next page', () => {
    const script = formatScript(`ACT 1\n\nANNA\n${'Words and more words. '.repeat(300)}`)
    const pages = scriptPages(script.pages).map(texts)
    expect(pages.length).toBeGreaterThan(2)
    expect(pages[0].at(-1)).toBe('(MORE)')
    expect(pages[1][0]).toBe("ANNA (CONT'D)")
    expect(pages.at(-1)!.at(-1)).not.toBe('(MORE)')
  })

  it('never leaves a name or heading alone at the foot of a page', () => {
    for (let filler = 1; filler < 60; filler++) {
      const raw = `ACT 1\n\n${Array(filler).fill('(Beat.)').join('\n\n')}\n\nSCENE 2\n\n(A room.)\n\nANNA\nHello.\n\nBEN\nHi.`
      for (const page of scriptPages(formatScript(raw).pages)) {
        const last = page.lines.at(-1)
        expect(['character', 'scene', 'act']).not.toContain(last?.kind)
      }
    }
  })

  it('stops at the smallest settings instead of looping', () => {
    const settings = { ...DEFAULT_SETTINGS, marginTop: 5, marginBottom: 5, fontSize: 18, characterIndent: 8 }
    expect(formatScript(longPlay(5), settings).pages.length).toBeGreaterThan(1)
  })

  it('sets simultaneous speeches in two columns without cutting them', () => {
    const long = 'This is a long line that would not fit in a narrow column.'
    const script = formatScript(`ACT 1\n\nANNA\n${long}\n\nBEN ^\n${long} Really.`)
    const rows = script.pages.at(-1)!.lines.filter((l) => l?.right)
    expect(rows[0]).toMatchObject({ text: 'ANNA', right: { text: 'BEN' } })
    expect(rows.slice(1).map((r) => r!.right!.text).join(' ')).toBe(`${long} Really.`)
    expect(script.characterNames).toEqual(['ANNA', 'BEN'])
  })

  it('numbers script pages from the chosen start and skips front matter', () => {
    const script = formatScript(longPlay(60), { ...DEFAULT_SETTINGS, pageNumberStartsAt: 5 })
    expect(script.pages.map((p) => p.number).slice(0, 4)).toEqual([undefined, undefined, 5, 6])
    expect(script.pageCount).toBe(script.pages.length)
  })

  it('wraps long words', () => {
    expect(wrapText('abcdefghijkl mn', 8)).toEqual(['abcdefgh', 'ijkl mn'])
  })
})

describe('fractional lines per page', () => {
  it('uses whole lines, so a title page footer still lays out', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      showTitlePage: true,
      linesPerPage: 40.5,
      titlePage: { ...DEFAULT_SETTINGS.titlePage, contact: 'Agent', copyright: '2026' },
    }
    expect(linesPerPage(settings)).toBe(40)
    expect(() => formatScript(SAMPLE_SCRIPT, settings)).not.toThrow()
  })
})

describe('formatScript', () => {
  it('takes the title and author from the script until they are set by hand', () => {
    expect(formatScript(SAMPLE_SCRIPT).titlePage).toMatchObject({ title: 'THE LAST TRAIN', author: 'Jane Morrison' })
    const settings = { ...DEFAULT_SETTINGS, titlePage: { ...DEFAULT_SETTINGS.titlePage, title: 'Test Play' } }
    expect(formatScript(SAMPLE_SCRIPT, settings).plainText).toContain('TEST PLAY')
  })

  it('capitalizes names but not ordinary words that match a name', () => {
    const { plainText } = formatScript('ACT 1\n\nWILL\nHi.\n\n(Will exits. He will return.)')
    expect(plainText).toContain('(WILL exits. He will return.)')
  })

  it('keeps brackets that end a direction', () => {
    expect(formatScript('ACT 1\n\nLights up (blue)').plainText).toContain('(Lights up (blue))')
  })

  it('numbers acts in each style, whatever the script uses', () => {
    const heading = (raw: string, actSceneStyle: 'roman' | 'arabic' | 'words') =>
      formatScript(raw, { ...DEFAULT_SETTINGS, actSceneStyle }).plainText
    expect(heading('ACT FOUR', 'arabic')).toContain('ACT 4')
    expect(heading('ACT IV', 'words')).toContain('ACT FOUR')
    expect(heading('SCENE 14', 'roman')).toContain('SCENE XIV')
    expect(heading('EPILOGUE', 'roman')).not.toContain('SCENE')
  })

  it('builds the cast page from the script’s own list plus anyone who speaks', () => {
    const script = formatScript(
      'My Play\n\nCHARACTERS\nANNA, 40s, F, a nurse\nTHE GHOST - never speaks\n\nACT 1\n\nBEN\nHi.\n\nANNA\nHi.',
      DEFAULT_SETTINGS,
      {},
      { BEN: { name: 'BEN', age: '20', gender: '', description: '' } },
    )
    expect(script.castMembers).toEqual([
      { name: 'ANNA', age: '40s', gender: 'F', description: 'a nurse' },
      { name: 'THE GHOST', age: '', gender: '', description: 'never speaks' },
      { name: 'BEN', age: '20', gender: '', description: '' },
    ])
  })
})

describe('warnings', () => {
  const messages = (raw: string) => formatScript(raw).warnings.map((w) => w.message)

  it('has nothing to say about well-formed scripts', () => {
    expect(messages(SAMPLE_SCRIPT)).toEqual([])
    expect(messages(longPlay(50))).toEqual([])
  })

  it('spots a likely misspelled name', () => {
    const raw = longPlay(8) + '\n\nMARCSU\nHello.'
    expect(messages(raw)).toEqual(['"MARCSU" speaks once. Did you mean "MARCUS"?'])
  })

  it('flags missing headings, settings and dialogue', () => {
    expect(messages('MARCUS\nHello.')).toEqual(['No act or scene headings detected.'])
    expect(messages('SCENE 1\n\nMARCUS\nHi.\n\nANNA')).toEqual([
      'Scene heading lacks a setting line.',
      '"ANNA" reads as a character name but has no dialogue.',
    ])
  })
})
