/**
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Document, Packer, Paragraph } from 'docx'
import { describe, expect, it } from 'vitest'
import { formatScript } from '../formatter'
import { fdxToRaw, importScriptFile, wordParagraphsToScript, wordParagraphsToText } from '../importScript'

async function importFixture(name: string) {
  const path = join(process.cwd(), 'src/lib/__tests__/fixtures', name)
  return importScriptFile(new File([readFileSync(path)], name))
}
const types = (raw: string) =>
  formatScript(raw).elements.filter((e) => e.type !== 'blank').map((e) => e.type)

describe('importScriptFile', () => {
  it('imports the fountain fixture', async () => {
    const result = await importFixture('sample.fountain')
    if (!('text' in result)) throw new Error(result.message)
    expect(result.format).toBe('.fountain')
    expect(types(result.text)).toEqual([
      'title', 'author', 'stage_direction', 'character', 'dialogue', 'lyrics', 'transition',
    ])
  })

  it('imports the fdx fixture', async () => {
    const result = await importFixture('sample.fdx')
    if (!('text' in result)) throw new Error(result.message)
    expect(types(result.text)).toEqual(['stage_direction', 'character', 'dialogue'])
  })

  it('reads text files saved in an older Windows encoding', async () => {
    const result = await importScriptFile(new File([new Uint8Array([0x4a, 0x4f, 0x53, 0xc9])], 'old.txt'))
    expect(result).toMatchObject({ text: 'JOSÉ' })
  })

  it('explains what to do with files it cannot read', async () => {
    expect(await importScriptFile(new File(['x'], 'play.pdf'))).toMatchObject({
      message: expect.stringContaining('Save the script as .docx or .txt'),
    })
    expect(await importScriptFile(new File(['not a zip'], 'play.docx'))).toHaveProperty('message')
    expect(await importScriptFile(new File(['<a/>'], 'play.fdx'))).toHaveProperty('message')
  })
})

describe('Final Draft import', () => {
  it('does not guess a subtitle from an unmarked external FDX footer', () => {
    const raw = fdxToRaw('<FinalDraft><TitlePage><Content><Paragraph><Text>Night</Text></Paragraph><Paragraph><Text>Agent name</Text></Paragraph></Content></TitlePage><Content><Paragraph Type="Character"><Text>Anna</Text></Paragraph><Paragraph Type="Dialogue"><Text>Hello.</Text></Paragraph></Content></FinalDraft>')
    expect(raw).toBe('Night\n\nANNA\nHello.')
  })

  it('keeps action after dialogue out of the speech', () => {
    const raw = fdxToRaw(`<FinalDraft><Content>
      <Paragraph Type="Character"><Text>Anna</Text></Paragraph>
      <Paragraph Type="Dialogue"><Text>Hel</Text><Text>lo.</Text></Paragraph>
      <Paragraph Type="Action"><Text>She leaves.</Text></Paragraph>
    </Content></FinalDraft>`)
    expect(raw).toBe('ANNA\nHello.\n\n(She leaves.)')
  })
})

describe('Word import', () => {
  const p = (text: string, indent = 0, italic = false) => ({ text, indent, italic })

  it('handles speeches separated by empty paragraphs', () => {
    const text = wordParagraphsToText([p('MARCUS'), p('Hello.'), p(''), p('ANNA'), p('Hi.'), p(''), p('She leaves.')])
    expect(types(text)).toEqual(['character', 'dialogue', 'character', 'dialogue', 'stage_direction'])
  })

  it('preserves consecutive equal-indent shouts and the next speaker', () => {
    const result = wordParagraphsToScript([p(''), p('BEN'), p('STOP'), p('WAIT'), p('ANNA'), p('Why?')])
    expect(result.text).toBe('BEN\nSTOP\nWAIT\n\nANNA\nWhy?')
    expect(result.typeOverrides).toEqual({ 2: 'dialogue', 3: 'dialogue' })
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nWAIT', 'Why?'])
  })

  it('passes dialogue corrections through a real DOCX import', async () => {
    const buffer = await Packer.toArrayBuffer(new Document({ sections: [{
      children: ['BEN', 'STOP', 'WAIT', 'ANNA', 'Why?'].map((text) => new Paragraph(text)),
    }] }))
    const result = await importScriptFile(new File([buffer], 'shouts.docx'))
    if (!('text' in result)) throw new Error(result.message)
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nWAIT', 'Why?'])
  })

  it('keeps a repeated identical shout before ordinary dialogue', () => {
    const result = wordParagraphsToScript([p('BEN'), p('STOP'), p('STOP'), p('Listen.'), p('ANNA'), p('Why?')])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nSTOP\nListen.', 'Why?'])
  })

  it('recognizes same-indent speakers with a spaced or shouted first line', () => {
    for (const paragraphs of [
      [p('BEN'), p('Hello.'), p('ANNA'), p(''), p('Why?')],
      [p('BEN'), p('Hello.'), p('ANNA'), p('STOP'), p('Why?')],
    ]) {
      const result = wordParagraphsToScript(paragraphs)
      const script = formatScript(result.text, undefined, result.typeOverrides)
      expect(script.characterNames).toEqual(['BEN', 'ANNA'])
      expect(script.body.filter((e) => e.type === 'dialogue').at(-1)?.text).toContain('Why?')
    }
  })

  it('does not remember a shout as a permanent non-speaker', () => {
    const result = wordParagraphsToScript([p('BEN'), p('STOP'), p('Listen.'), p('STOP'), p('Why?')])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'STOP'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nListen.', 'Why?'])
  })

  it('keeps blank spacing before and after a shouted line inside a speech', () => {
    const result = wordParagraphsToScript([p('BEN'), p(''), p(''), p('STOP'), p(''), p('Listen.'), p('ANNA'), p('Why?')])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nListen.', 'Why?'])
  })

  it('recognizes a separated new cue after a parenthetical', () => {
    const result = wordParagraphsToScript([p('BEN'), p('(rising)'), p(''), p('ANNA'), p('Why?')])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['Why?'])
  })

  it('recognizes a known cue after a parenthetical without a separator', () => {
    const result = wordParagraphsToScript([p('ANNA'), p('Hello.'), p('BEN'), p('(rising)'), p('ANNA'), p('Why?')])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.body.filter((e) => e.type === 'character').map((e) => e.text)).toEqual(['ANNA', 'BEN', 'ANNA'])
  })

  it('keeps an unmarked shout directly after a parenthetical with its speaker', () => {
    const result = wordParagraphsToScript([p('BEN'), p('(rising)'), p('STOP'), p('Listen.'), p('ANNA'), p('Why?')])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nListen.', 'Why?'])
  })

  it('keeps inline directions on explicitly styled cues', () => {
    const result = wordParagraphsToScript([
      { ...p('Ben (rising)'), styleName: 'Character' }, p('Hello.'),
      { ...p('BEN (V.O.)'), styleName: 'Character' }, p('Again.'),
    ])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN'])
    expect(script.body.filter((e) => e.type !== 'blank').map((e) => [e.type, e.text])).toEqual([
      ['character', 'BEN'], ['parenthetical', 'rising'], ['dialogue', 'Hello.'],
      ['character', 'BEN (V.O.)'], ['dialogue', 'Again.'],
    ])
  })

  it('keeps an explicitly styled shout before ordinary dialogue at the same indent', () => {
    const result = wordParagraphsToScript([
      { ...p('Ben'), styleName: 'Character' }, p('STOP'), { ...p('WAIT'), styleName: 'Dialogue' }, p('Listen to me.'),
      { ...p('Anna'), styleName: 'Character' }, p('Why?'),
    ])
    const script = formatScript(result.text, undefined, result.typeOverrides)
    expect(script.characterNames).toEqual(['BEN', 'ANNA'])
    expect(script.body.filter((e) => e.type === 'dialogue').map((e) => e.text)).toEqual(['STOP\nWAIT\nListen to me.', 'Why?'])
  })

  it('handles scripts spaced by indents and italics instead', () => {
    const text = wordParagraphsToText([
      p('MARCUS', 2880), p('Hello.', 720), p('She leaves.', 1440), p('ANNA', 2880), p('Hi.', 720), p('He sits.', 720, true),
    ])
    expect(types(text)).toEqual([
      'character', 'dialogue', 'stage_direction', 'character', 'dialogue', 'stage_direction',
    ])
  })
})
