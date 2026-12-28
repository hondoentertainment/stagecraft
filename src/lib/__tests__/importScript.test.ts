/**
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatScript } from '../formatter'
import { fdxToRaw, importScriptFile, wordParagraphsToText } from '../importScript'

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

  it('handles scripts spaced by indents and italics instead', () => {
    const text = wordParagraphsToText([
      p('MARCUS', 2880), p('Hello.', 720), p('She leaves.', 1440), p('ANNA', 2880), p('Hi.', 720), p('He sits.', 720, true),
    ])
    expect(types(text)).toEqual([
      'character', 'dialogue', 'stage_direction', 'character', 'dialogue', 'stage_direction',
    ])
  })
})
