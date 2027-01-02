import { describe, expect, it } from 'vitest'
import { SAMPLE_SCRIPT } from '../../types/script'
import { formatScript } from '../formatter'
import { buildReading, firstWords, formatDuration, piecesAtRate, splitForSpeech, stepAtLine, stepsToPerform } from '../tableRead'
import { NARRATOR, castVoices, usableVoices, type Voice } from '../voices'
import { longPlay } from './helpers'

const read = (raw: string) => buildReading(formatScript(raw))
const aloud = (raw: string) => read(raw).steps.map((s) => `${s.speaker || '-'}: ${s.spoken.join(' ')}`)

describe('reading a script aloud', () => {
  it('performs the sample from start to finish', () => {
    expect(aloud(SAMPLE_SCRIPT)).toEqual([
      '-: Act one',
      '-: Scene one',
      '-: A dimly lit subway platform. Late night. A single fluorescent bulb flickers.',
      '-: Marcus enters, checking his phone.',
      'MARCUS: Is this the right platform?',
      '-: An announcement crackles overhead.',
      'VOICE: The last train has departed.',
      '-: Marcus slumps onto a bench.',
      "MARCUS: Then I guess I'm walking.",
      '-: Song: Midnight Walk',
      '-: Walking down the empty street No one left to meet',
      '-: Marcus exits.',
      '-: End of scene',
    ])
  })

  it('leaves notes to the actor unspoken and reads shouting as words', () => {
    expect(aloud('ACT 1\n\nANNA\n(softly)\nI know. (beat) Go.\n\nBEN\nSTOP! I SAID I MEAN IT.').slice(1)).toEqual([
      'ANNA: I know. Go.',
      'BEN: Stop! I said I mean it.',
    ])
  })

  it('gives both speakers of a shared moment their own line', () => {
    expect(aloud('ACT 1\n\nANNA\nYes.\n\nBEN ^\nNo.').slice(1)).toEqual(['ANNA: Yes.', 'BEN: No.'])
  })

  it('lets a character sing the lyrics under their name', () => {
    expect(aloud('ACT 1\n\nANNA\n~La la la').slice(1)).toEqual(['ANNA: La la la'])
  })

  it('lists scenes with the time each takes', () => {
    const { scenes, seconds } = read('ACT 1\n\nSCENE 1\n\nANNA\nHello.\n\nSCENE 2\n\nBEN\nGoodbye to you.')
    expect(scenes.map((s) => s.label)).toEqual(['ACT I — SCENE I', 'ACT I — SCENE II'])
    expect(scenes[0].seconds + scenes[1].seconds).toBeCloseTo(seconds)
    expect(read('ANNA\nHello.\n\nACT 1\n\nBEN\nHi.').scenes.map((s) => s.label)).toEqual(['Opening', 'ACT I'])
  })

  it('never hands a voice more than it can finish', () => {
    const long = `${'word '.repeat(300)}end.`
    expect(splitForSpeech(long).every((p) => p.length <= 180)).toBe(true)
    expect(splitForSpeech(long).join(' ')).toBe(long)
    expect(splitForSpeech('…')).toEqual([])
    const slow = piecesAtRate(splitForSpeech(long), 0.75)
    expect(slow.every((p) => p.length <= 135)).toBe(true)
    expect(slow.join(' ')).toBe(long)
  })

  it('copes with an empty script', () => {
    expect(read('')).toEqual({ steps: [], scenes: [], speakers: [], seconds: 0 })
  })

  it('keeps every speech of a long play', () => {
    expect(read(longPlay(200)).steps.filter((s) => s.kind === 'speech')).toHaveLength(200)
  })
})

describe('choosing what to perform', () => {
  const { steps } = read('ACT 1\n\nANNA\nOne.\n\n(She sits.)\n\nBEN\nTwo.\n\nCLEO\nThree.\n\nANNA\nFour.')
  const said = (choices: Partial<Parameters<typeof stepsToPerform>[1]>) =>
    stepsToPerform(steps, { directions: true, myPart: '', cuesOnly: false, ...choices }).map((i) => steps[i].spoken[0])

  it('can leave out headings and directions', () => {
    expect(said({})).toHaveLength(6)
    expect(said({ directions: false })).toEqual(['One.', 'Two.', 'Three.', 'Four.'])
  })

  it('can cut to one part and its cues', () => {
    expect(said({ myPart: 'ANNA', cuesOnly: true, directions: false })).toEqual(['One.', 'Three.', 'Four.'])
    expect(said({ myPart: 'BEN', cuesOnly: true })).toEqual(['She sits.', 'Two.'])
  })

  it('picks up at the line being edited', () => {
    expect(steps[stepAtLine(steps, 9)].spoken).toEqual(['Two.'])
    expect(stepAtLine(steps, 1)).toBe(0)
    expect(stepAtLine(steps, 999)).toBe(steps.length - 1)
    expect(stepAtLine([], 5)).toBe(0)
  })

  it('starts a shared moment with its first speaker', () => {
    const shared = read('ACT 1\n\nANNA\nYes.\n\nBEN ^\nNo.').steps
    expect(shared[stepAtLine(shared, 3)].speaker).toBe('ANNA')
  })

  it('hints without giving the line away', () => {
    expect(firstWords(read('ACT 1\n\nANNA\nI never said that.').steps[1])).toBe('I never said…')
    expect(firstWords(read('ACT 1\n\nANNA\nNever mind.').steps[1])).toBe('Never…')
  })
})

describe('casting voices', () => {
  const voice = (name: string, lang = 'en-US', isDefault = false): Voice => ({ name, lang, voiceURI: name, default: isDefault, localService: true })
  const voices = [voice('Daniel', 'en-GB', true), voice('Samantha'), voice('Microsoft Zira'), voice('Microsoft David')]
  const member = (name: string, gender = '', age = '') => ({ name, gender, age, description: '' })

  it('uses the reader’s language and skips novelty voices', () => {
    const all = [voice('Zarvox'), voice('Amelie', 'fr-FR'), ...voices]
    expect(usableVoices(all, 'en-US')).toEqual(voices)
    expect(usableVoices(all, 'fr').map((v) => v.name)).toEqual(['Amelie'])
    expect(usableVoices(voices, 'xx')).toEqual(voices)
  })

  it('tells speakers apart, by gender where the cast list gives it', () => {
    const cast = castVoices(['ANNA', 'BEN', 'CLEO'], [member('ANNA', 'F'), member('BEN', 'man'), member('CLEO', 'female')], voices)
    expect(cast.get(NARRATOR)?.voice.name).toBe('Daniel')
    expect(cast.get('ANNA')?.voice.name).toBe('Samantha')
    expect(cast.get('BEN')?.voice.name).toBe('Microsoft David')
    expect(cast.get('CLEO')?.voice.name).toBe('Microsoft Zira')
  })

  it('changes pitch when there are not enough voices', () => {
    const cast = castVoices(['A', 'B', 'C'], [], [voices[0]])
    expect(new Set([...cast.values()].map((c) => c.pitch)).size).toBe(4)
  })

  it('casts online voices only when asked to, or when there are no others', () => {
    const online = { ...voice('Google US English', 'en-US', true), localService: false }
    const names = (cast: ReturnType<typeof castVoices<Voice>>) => [...cast.values()].map((c) => c.voice.name)
    expect(names(castVoices(['A', 'B', 'C', 'D', 'E'], [], [online, ...voices]))).not.toContain(online.name)
    expect(names(castVoices(['A'], [], [online, ...voices], { A: online.name }))).toContain(online.name)
    expect(names(castVoices(['A'], [], [online]))).toEqual([online.name, online.name])
  })

  it('keeps a voice picked by hand, and ignores one this device lacks', () => {
    const cast = castVoices(['ANNA', 'BEN'], [], voices, { ANNA: 'Microsoft David', BEN: 'Gone' })
    expect(cast.get('ANNA')?.voice.name).toBe('Microsoft David')
    expect(cast.get('BEN')).toBeDefined()
    expect(castVoices(['ANNA'], [], []).size).toBe(0)
  })
})

it('describes lengths of time', () => {
  expect([8, 200, 3600 * 1.5].map(formatDuration)).toEqual(['8 sec', '3 min', '1 hr 30 min'])
})
