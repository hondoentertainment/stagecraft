import { describe, expect, it } from 'vitest'
import { SAMPLE_SCRIPT } from '../../types/script'
import { mergeDialogueLines, parseScript, remapOverrides } from '../parser'

const parse = (raw: string, overrides = {}) =>
  mergeDialogueLines(parseScript(raw, overrides))
    .filter((e) => e.type !== 'blank')
    .map((e) => [e.type, e.text])

const PLAY = (body: string) => `ACT 1\n\nSCENE 1\n\n${body}`
const parseBody = (body: string) => parse(PLAY(body)).slice(2)

describe('parseScript', () => {
  it('reads the sample script', () => {
    expect(parse(SAMPLE_SCRIPT)).toEqual([
      ['title', 'THE LAST TRAIN'],
      ['author', 'Jane Morrison'],
      ['act', '1'],
      ['scene', '1'],
      ['stage_direction', 'A dimly lit subway platform. Late night. A single fluorescent bulb flickers.'],
      ['stage_direction', 'MARCUS enters, checking his phone.'],
      ['character', 'MARCUS'],
      ['parenthetical', 'looking up'],
      ['dialogue', 'Is this the right platform?'],
      ['stage_direction', 'An announcement crackles overhead.'],
      ['character', 'VOICE (V.O.)'],
      ['dialogue', 'The last train has departed.'],
      ['stage_direction', 'MARCUS slumps onto a bench.'],
      ['character', "MARCUS (CONT'D)"],
      ['dialogue', "Then I guess I'm walking."],
      ['song_heading', 'Midnight Walk'],
      ['lyrics', 'Walking down the empty street\nNo one left to meet'],
      ['stage_direction', 'MARCUS exits.'],
      ['transition', 'END OF SCENE'],
    ])
  })

  it.each([
    'JOSÉ', 'ZOË', 'THE STRANGER', 'A WOMAN', 'MAN #1', 'ROSE & JACK', 'O’BRIEN', 'DR. SMITH', 'MARCUS (CONT’D)',
  ])('reads %s as a character', (name) => {
    expect(parseBody(`${name}\nHello.`)).toEqual([['character', name], ['dialogue', 'Hello.']])
  })

  it('keeps a direction written next to the name as a parenthetical', () => {
    expect(parseBody('MARCUS (quietly)\nHello.')).toEqual([
      ['character', 'MARCUS'],
      ['parenthetical', 'quietly'],
      ['dialogue', 'Hello.'],
    ])
  })

  it('reads name-and-colon scripts', () => {
    expect(parseBody('MARCUS: (softly) Hello.\nAnna: Hi.\nMARCUS: Bye.\nAnna: Bye.').filter(([t]) => t === 'character'))
      .toEqual([['character', 'MARCUS'], ['character', 'ANNA'], ['character', 'MARCUS'], ['character', 'ANNA']])
  })

  it('does not take a colon inside dialogue for a name', () => {
    expect(parseBody('MARCUS\nRemember: no lights.')).toEqual([
      ['character', 'MARCUS'],
      ['dialogue', 'Remember: no lights.'],
    ])
  })

  it('joins a name to its line across a blank line', () => {
    expect(parseBody('MARCUS\n\nHello.\n\nShe leaves.')).toEqual([
      ['character', 'MARCUS'],
      ['dialogue', 'Hello.'],
      ['stage_direction', 'She leaves.'],
    ])
  })

  it('keeps shouted dialogue as dialogue', () => {
    expect(parseBody('MARCUS\nSTOP\nNow.')).toEqual([['character', 'MARCUS'], ['dialogue', 'STOP\nNow.']])
  })

  it.each(['Act like you mean it.', 'Act one was better.', 'Scene stealing is what he does.', 'Act civil.', 'By morning he was gone.'])(
    'keeps "%s" as dialogue',
    (line) => {
      expect(parseBody(`MARCUS\n${line}`)[1]).toEqual(['dialogue', line])
    },
  )

  it.each([
    ['ACT ONE', [['act', 'ONE']]],
    ['Act I, Scene 2: A kitchen', [['act', 'I'], ['scene', '2'], ['setting', 'A kitchen']]],
    ['ACT TWO – SCENE THREE', [['act', 'TWO'], ['scene', 'THREE']]],
    ['Scene 2 (A kitchen.)', [['scene', '2'], ['setting', 'A kitchen.']]],
    ['SCENE 2A', [['scene', '2A']]],
    ['PROLOGUE', [['scene', 'PROLOGUE']]],
  ])('reads the heading %s', (line, expected) => {
    expect(parse(line)).toEqual(expected)
  })

  it('tells a bracketed direction from a parenthetical', () => {
    expect(parseBody('MARCUS\n(softly)\nHello.\n(He crosses to the window.)\nGoodbye.').map(([t]) => t)).toEqual([
      'character', 'parenthetical', 'dialogue', 'stage_direction', 'dialogue',
    ])
  })

  it('joins a direction that runs over several lines', () => {
    expect(parseBody('(A dimly lit platform.\nLate night.)')).toEqual([
      ['stage_direction', 'A dimly lit platform. Late night.'],
    ])
  })

  it('reads a cast list before the first act', () => {
    const types = parse('My Play\nBy Jane\n\nCHARACTERS\n\nMARCUS, 30s, a driver\nANNA - his sister\n\nSETTING: A bus.\n\nACT 1\n\nMARCUS\nHi.')
    expect(types.map(([t]) => t)).toEqual([
      'title', 'author', 'cast_heading', 'cast_entry', 'cast_entry', 'setting', 'act', 'character', 'dialogue',
    ])
  })

  it('takes a title in capitals for a title, not a character', () => {
    expect(parse('HAMLET\nBy William Shakespeare\n\nACT 1')[0]).toEqual(['title', 'HAMLET'])
    expect(parse('OUR TOWN\n\nA play in three acts\n\nACT 1').slice(0, 2)).toEqual([
      ['title', 'OUR TOWN'],
      ['subtitle', 'A play in three acts'],
    ])
    expect(parse('MARCUS\nHello there.')[0]).toEqual(['character', 'MARCUS'])
  })

  it('pairs simultaneous speeches, in both notations', () => {
    for (const body of ['ANNA\nStop that.\nNow.\n\nBEN ^\nYou stop.\nNo.']) {
      const cue = parseScript(PLAY(body)).find((e) => e.type === 'character')
      expect(cue).toMatchObject({ text: 'ANNA', dualCharacter: 'BEN', dualDialogue: 'You stop.\nNo.' })
    }
    const legacy = parseScript(PLAY('[DUAL: BEN]\nANNA\nStop that.\nYou stop.')).find((e) => e.type === 'character')
    expect(legacy).toMatchObject({ text: 'ANNA', dualCharacter: 'BEN', dualDialogue: 'You stop.' })
  })

  it('loses no words', () => {
    const raw = 'My Play\n\nA lone chair sits center.\n\nANNA\nBefore the act.\n\nACT 1\n\n[Lights shift]\n\nLoose words here'
    const text = parse(raw).map(([, t]) => t).join(' ')
    for (const word of ['lone', 'Before', 'shift', 'Loose']) expect(text).toContain(word)
  })
})

describe('type corrections', () => {
  it('changes how the following lines are read', () => {
    expect(parse('ACT 1\n\nMarcus\nHello.', { 3: 'character' }).slice(1)).toEqual([
      ['character', 'MARCUS'],
      ['dialogue', 'Hello.'],
    ])
  })

  it('does not learn a shout as a character after a manually marked mixed-case cue', () => {
    const raw = 'ACT ONE\n\nMarcus\n\nSTOP\n\nLower your voice.'
    expect(parse(raw, { 3: 'character' }).slice(1, 3)).toEqual([
      ['character', 'MARCUS'], ['dialogue', 'STOP'],
    ])
  })

  it('does not learn a shout as a character after a dual marker', () => {
    const raw = 'ACT ONE\n\nANNA\n\n[DUAL: BEN]\n\nSTOP\n\nLower your voice.'
    expect(parse(raw).slice(1, 3)).toEqual([
      ['character', 'ANNA'], ['dialogue', 'STOP'],
    ])
  })

  it('follow their line when the script is edited above them', () => {
    expect(remapOverrides('a\nb\nc', 'a\nnew\nb\nc', { 1: 'act', 3: 'scene' })).toEqual({ 1: 'act', 4: 'scene' })
    expect(remapOverrides('a\nb\nc', 'b\nc', { 1: 'act', 3: 'scene' })).toEqual({ 2: 'scene' })
    expect(remapOverrides('a\nb\nc', 'a\nbx\nc', { 2: 'act' })).toEqual({ 2: 'act' })
  })
})
