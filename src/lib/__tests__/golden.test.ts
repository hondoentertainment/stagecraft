import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAMPLE_SCRIPT } from '../../types/script'
import { formatScript } from '../formatter'
import { getPresetSettings } from '../presets'

const fixture = (name: string) => join(import.meta.dirname, 'fixtures', name)

describe('golden file output', () => {
  it('matches the Dramatists Guild text fixture', async () => {
    await expect(formatScript(SAMPLE_SCRIPT).plainText).toMatchFileSnapshot(fixture('sample-dg.txt'))
  })

  it('formats the musical preset with ALL CAPS lyrics', () => {
    const { plainText } = formatScript(
      readFileSync(fixture('sample-musical.txt'), 'utf-8'),
      getPresetSettings('musical'),
    )
    expect(plainText).toContain('"Opening Number"')
    expect(plainText).toContain('WELCOME TO THE MIDNIGHT SHOW')
    expect(plainText).toContain('(MAYA takes a bow.)')
  })
})
