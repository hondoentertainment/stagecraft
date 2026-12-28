import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../types/script'
import { sanitizeSettings } from '../settings'
import { decodeShareLink, encodeShareLink, type SharePayload } from '../share'

const roundTrip = async (payload: unknown) => decodeShareLink(await encodeShareLink(payload as SharePayload))

describe('share links', () => {
  it('carry the script and its settings', async () => {
    const decoded = await roundTrip({
      v: 1,
      script: 'MARCUS\nHello. “Zoë”',
      settings: { ...DEFAULT_SETTINGS, fontSize: 11 },
      typeOverrides: { 2: 'lyrics' },
      castMetadata: { MARCUS: { name: 'MARCUS', age: '30', gender: '', description: '' } },
    })
    expect(decoded).toMatchObject({
      rawScript: 'MARCUS\nHello. “Zoë”',
      settings: { fontSize: 11 },
      typeOverrides: { 2: 'lyrics' },
      castMetadata: { MARCUS: { age: '30' } },
    })
  })

  it('drop values of the wrong kind', async () => {
    const decoded = await roundTrip({
      v: 1,
      script: 'Hi',
      settings: { marginLeft: '1in;} body{display:none', fontSize: 9999, formatPreset: 'nope', titlePage: { title: {} } },
      typeOverrides: { 1: 'script', x: 'act' },
      castMetadata: { A: { age: { evil: true } } },
    })
    expect(decoded!.settings).toEqual({ ...DEFAULT_SETTINGS, fontSize: 18 })
    expect(decoded!.typeOverrides).toEqual({})
    expect(decoded!.castMetadata.A.age).toBe('')
  })

  it('reject damaged links', async () => {
    expect(await decodeShareLink('#s=not-a-link')).toBeNull()
    expect(await roundTrip({ v: 2, script: 'Hi' })).toBeNull()
  })
})

it('drops the old placeholder title so the script’s own title shows', () => {
  expect(sanitizeSettings({ titlePage: { title: 'Untitled Play' } }).titlePage.title).toBe('')
})
