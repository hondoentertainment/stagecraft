import type { CastMember } from '../types/script'

/** The parts of a browser voice this needs. */
export type Voice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI' | 'default' | 'localService'>

export interface CastVoice<V extends Voice = SpeechSynthesisVoice> {
  voice: V
  pitch: number
}

/** The narrator's key among the chosen voices. No character name can contain these brackets. */
export const NARRATOR = '(narrator)'

// Browsers do not say what a voice sounds like, so this goes by the names their makers use.
const FEMALE =
  /\b(?:female|woman|allison|amelie|aria|ava|catherine|clara|emma|fiona|hazel|heera|jenny|joanna|karen|kate|libby|linda|martha|michelle|moira|natasha|nicky|salli|samantha|serena|sonia|susan|tessa|veena|victoria|zira|zoe)\b/i
const MALE =
  /\b(?:male|man|aaron|alex|andrew|arthur|brian|christopher|daniel|david|eric|george|gordon|guy|james|joey|lee|liam|mark|matthew|nathan|oliver|ravi|reed|richard|rishi|roger|ryan|steffan|thomas|tom|william)\b/i
/** Sound effects that macOS lists among its voices. */
const NOVELTY =
  /^(?:albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i

const PITCHES = [1, 0.8, 1.2, 0.65, 1.4]

export function usableVoices<V extends Voice>(voices: V[], language: string): V[] {
  const spoken = voices.filter((v) => !NOVELTY.test(v.name))
  const base = language.slice(0, 2).toLowerCase()
  const matching = spoken.filter((v) => v.lang.toLowerCase().startsWith(base))
  return matching.length ? matching : spoken
}

function wantedSound(member?: CastMember): RegExp | null {
  const gender = member?.gender.trim().toLowerCase() ?? ''
  if (/^(?:f|female|woman|girl)$/.test(gender)) return FEMALE
  if (/^(?:m|male|man|boy)$/.test(gender)) return MALE
  return null
}

function agePitch(member?: CastMember): number {
  const age = Number(member?.age.match(/\d+/)?.[0] ?? NaN)
  if (age < 13) return 0.3
  return age >= 65 ? -0.12 : 0
}

/**
 * Gives every speaker a voice of their own. When there are more speakers than voices,
 * the ones who share a voice are told apart by pitch. `chosen` holds the user's own picks.
 * Online voices send the script to their maker, so they are only cast when there is no other.
 */
export function castVoices<V extends Voice>(
  speakers: string[],
  members: CastMember[],
  voices: V[],
  chosen: Record<string, string> = {},
): Map<string, CastVoice<V>> {
  const cast = new Map<string, CastVoice<V>>()
  if (!voices.length) return cast
  const offline = voices.filter((v) => v.localService)
  const automatic = offline.length ? offline : voices
  const uses = new Map<V, number>(voices.map((v) => [v, 0]))
  const take = (key: string, voice: V, shift = 0) => {
    const count = uses.get(voice) ?? 0
    uses.set(voice, count + 1)
    cast.set(key, { voice, pitch: Math.min(2, Math.max(0.5, PITCHES[count % PITCHES.length] + shift)) })
  }
  const pick = (key: string) => voices.find((v) => v.voiceURI === chosen[key])

  take(NARRATOR, pick(NARRATOR) ?? automatic.find((v) => v.default) ?? automatic[0])
  const waiting: string[] = []
  for (const name of speakers) {
    const voice = pick(name)
    if (voice) take(name, voice, agePitch(members.find((m) => m.name === name)))
    else waiting.push(name)
  }
  for (const name of waiting) {
    const member = members.find((m) => m.name === name)
    const sound = wantedSound(member)
    const fitting = sound ? automatic.filter((v) => sound.test(v.name)) : []
    const pool = fitting.length ? fitting : automatic
    const least = pool.reduce((best, v) => ((uses.get(v) ?? 0) < (uses.get(best) ?? 0) ? v : best))
    take(name, least, agePitch(member))
  }
  return cast
}
