import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../types/script'
import { scriptToFdx } from '../fdxExport'
import { formatScript } from '../formatter'
import { wordParagraphsToText } from '../importScript'
import { PAGE_WIDTH, charWidthInches, dualColumns, linesPerPage, paginate, wrapText } from '../layout'
import { parseScript } from '../parser'
import { sanitizeSettings } from '../settings'

const outline = (raw: string) =>
  parseScript(raw)
    .filter((e) => e.type !== 'blank')
    .map((e) => `${e.type}: ${e.text}`)

describe('speeches with a blank line under the name', () => {
  it('reads a name starting with THE once it is used again', () => {
    const raw = 'ACT ONE\n\nTHE STRANGER\n\nGood evening.\n\nANNA\n\nWho are you?\n\nTHE STRANGER\n\nA friend.'
    expect(outline(raw).slice(1)).toEqual([
      'character: THE STRANGER',
      'dialogue: Good evening.',
      'character: ANNA',
      'dialogue: Who are you?',
      'character: THE STRANGER',
      'dialogue: A friend.',
    ])
  })

  it('reads a name starting with THE that the cast list gives', () => {
    const raw = 'Night\nBy A. Writer\n\nCHARACTERS\n\nTHE STRANGER, a visitor\n\nACT ONE\n\nTHE STRANGER\n\nGood evening.'
    expect(outline(raw)).toContain('character: THE STRANGER')
  })

  it('still reads a one-off line in capitals as a direction', () => {
    expect(outline('ACT ONE\n\nTHE LIGHTS FADE\n\nANNA\nHello.')).toContain('stage_direction: THE LIGHTS FADE')
  })

  it('keeps shouting with the speaker', () => {
    expect(outline('ACT ONE\n\nBEN\n\nSTOP\n\nANNA\n\nWhy?').slice(1)).toEqual([
      'character: BEN',
      'dialogue: STOP',
      'character: ANNA',
      'dialogue: Why?',
    ])
    expect(outline('ACT ONE\n\nANNA\n\nHello.\n\nBEN\n\nANNA\n\nWell?').slice(3)).toEqual([
      'character: BEN',
      'character: ANNA',
      'dialogue: Well?',
    ])
    expect(outline('ACT ONE\n\nBEN (rising)\nSTOP\n\nANNA\nWhy?')).toContain('dialogue: STOP')
  })
})

describe('Word import', () => {
  const p = (text: string, indent = 0) => ({ text, indent, italic: false })
  it('keeps a shouted first line with the speaker', () => {
    const wanted = 'BEN\nSTOP\n\nANNA\nWhy?'
    expect(wordParagraphsToText([p('BEN', 3000), p('STOP', 1000), p('ANNA', 3000), p('Why?', 1000)])).toBe(wanted)
    expect(wordParagraphsToText([p('BEN'), p('STOP'), p('ANNA'), p('Why?')])).toBe(wanted)
    expect(wordParagraphsToText([p('BEN', 3000), p(''), p('STOP', 1000), p(''), p('ANNA', 3000), p('Why?', 1000)])).toBe(wanted)
  })
})

describe('content larger than a page', () => {
  const capacity = linesPerPage(DEFAULT_SETTINGS)
  const long = 'word '.repeat(1200).trim()
  const count = (script: ReturnType<typeof formatScript>, word: RegExp) =>
    script.pages.flatMap((page) => page.lines).map((l) => `${l?.text ?? ''} ${l?.right?.text ?? ''}`)
      .join(' ').match(word)?.length ?? 0

  it('does not freeze when a long paragraph is marked as a character name', () => {
    const script = formatScript(`ACT ONE\n\n${long}\nHello there.`, DEFAULT_SETTINGS, { 3: 'character' })
    const spoken = { ...script, pages: script.pages.filter((page) => page.kind === 'script') }
    expect(count(spoken, /\bWORD\b/g)).toBe(1200)
    expect(script.pages.every((page) => page.lines.length <= capacity)).toBe(true)
  })

  it('carries long title page details and cast entries onto further pages', () => {
    const contact = Array.from({ length: 70 }, (_, i) => `contact${i}`).join('\n')
    const script = formatScript(
      'ACT ONE\n\nANNA\nHello.',
      { ...DEFAULT_SETTINGS, showTitlePage: true, showCastPage: true, titlePage: { ...DEFAULT_SETTINGS.titlePage, contact } },
      {},
      { ANNA: { name: 'ANNA', age: '', gender: '', description: long } },
    )
    expect(count(script, /contact\d+/g)).toBe(70)
    expect(count(script, /\bword\b/g)).toBe(1200)
    expect(script.pages.every((page) => page.lines.length > 0 && page.lines.length <= capacity)).toBe(true)
  })
})

it('keeps text inside the right margin for any stored settings', () => {
  const settings = sanitizeSettings({ fontSize: 99, characterIndent: 99, dialogueIndent: 99, parentheticalIndent: 99, stageDirectionIndent: 99, marginLeft: 99, marginRight: 99 })
  const script = formatScript('ACT ONE\n\nThe room is dark and very quiet tonight.\n\nBARTHOLOMEW\n(quietly)\nIncomprehensibilities, all of them.', settings)
  const edge = PAGE_WIDTH - settings.marginRight + 1e-6
  for (const line of script.pages.flatMap((page) => page.lines)) {
    if (line) expect(line.x + line.text.length * charWidthInches(settings)).toBeLessThanOrEqual(edge)
  }
})

it('wraps lyrics and dual dialogue headings inside narrow columns', () => {
  expect(wrapText('ABCDEFGH', 3)).toEqual(['ABC', 'DEF', 'GH'])
  const settings = sanitizeSettings({ fontSize: 18, dialogueIndent: 5, marginLeft: 3, marginRight: 2 })
  const cw = charWidthInches(settings)
  const edge = PAGE_WIDTH - settings.marginRight + 1e-6
  const lyric = formatScript('ACT ONE\n\n~INCOMPREHENSIBILITIES', settings)
  const lyricLines = lyric.pages.flatMap((page) => page.lines).filter((line) => line?.kind === 'lyrics')
  expect(lyricLines.map((line) => line?.text).join('')).toBe('INCOMPREHENSIBILITIES')
  for (const line of lyricLines) {
    if (line) expect(line.x + line.text.length * cw).toBeLessThanOrEqual(edge)
  }
  const { left, right, width } = dualColumns(settings)
  const pages = paginate([
    { type: 'character', text: 'BENJAMIN SMITH', lineNumber: 1, dualCharacter: 'ALEXANDRIA JONES', dualDialogue: 'Hello.' },
    { type: 'dialogue', text: 'Hi.', lineNumber: 2 },
  ], settings, [])
  const names = pages.flat().filter((line) => line?.kind === 'character')
  expect(names.map((line) => line?.text).join(' ')).toBe('BENJAMIN SMITH')
  expect(names.map((line) => line?.right?.text ?? '').join(' ')).toBe('ALEXANDRIA JONES')
  for (const line of names) {
    if (!line) continue
    expect(line.x + line.text.length * cw).toBeLessThanOrEqual(left + width + 1e-6)
    if (line.right) expect(line.right.x + line.right.text.length * cw).toBeLessThanOrEqual(right + width + 1e-6)
  }
})

it('puts every title page detail in the Final Draft file', () => {
  const titlePage = { ...DEFAULT_SETTINGS.titlePage, title: 'Night', subtitle: 'A Comedy', author: 'A. Writer', contact: 'Agent\n555-0100', copyright: '© 2026' }
  const fdx = scriptToFdx(formatScript('ACT ONE\n\nANNA\nHello.', { ...DEFAULT_SETTINGS, titlePage }))
  const front = fdx.slice(fdx.indexOf('<TitlePage>'))
  expect([...front.matchAll(/<Text>(.*?)<\/Text>/g)].map((m) => m[1])).toEqual([
    'Night', 'A Comedy', 'by A. Writer', 'Agent', '555-0100', '© 2026',
  ])
})
