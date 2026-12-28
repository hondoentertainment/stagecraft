import { describe, expect, it } from 'vitest'
import { SAMPLE_SCRIPT } from '../../types/script'
import { formatScript } from '../formatter'
import { generateScriptReport, sceneLabel } from '../reports'

describe('generateScriptReport', () => {
  it('counts a combined act and scene heading as one scene', () => {
    const report = generateScriptReport(formatScript(SAMPLE_SCRIPT))
    expect(report.scenes.map(sceneLabel)).toEqual(['ACT I — SCENE I'])
    expect(report.scenes[0]).toMatchObject({
      setting: expect.stringContaining('subway platform'),
      characters: ['MARCUS', 'VOICE'],
    })
    expect(report.characters).toEqual([
      { name: 'MARCUS', lineCount: 2, wordCount: 10 },
      { name: 'VOICE', lineCount: 1, wordCount: 5 },
    ])
  })

  it('credits both people in simultaneous speeches', () => {
    const report = generateScriptReport(formatScript('ACT 1\n\nANNA\nOne two.\n\nBEN ^\nThree.'))
    expect(report.characters.map((c) => [c.name, c.wordCount])).toEqual([['ANNA', 2], ['BEN', 1]])
  })
})
