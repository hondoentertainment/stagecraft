import type { CastMember, CastMetadata, ScriptElement } from '../types/script'
import { baseName } from './names'

export const normalizeCastKey = baseName

const AGE = /^(?:(?:early|mid|late|any)[\s-]+)?(?:\d{1,3}s?(?:\s*[-–]\s*\d{1,3}s?)?|age|teens?)(?:\s+years?\s+old)?$/i
const GENDER = /^(?:m|f|nb|male|female|man|woman|non-?binary|any gender)$/i

/** Reads one line of a cast list: `MARCUS, 30s, a driver` or `ANNA (40s, F) — a nurse`. */
export function parseCastEntry(line: string): CastMember | null {
  const match = line
    .trim()
    .match(/^(\p{Lu}[^,:(—–]*?)(?:\s*\(([^)]*)\))?(?:\s*[,:—–]\s*|\s+-+\s+|\s*\.{2,}\s*|\t+|\s{2,}|$)(.*)$/u)
  if (!match || match[1].length > 40) return null

  const member: CastMember = {
    name: match[1].trim().toUpperCase(),
    age: '',
    gender: '',
    description: '',
  }
  const take = (part: string): boolean => {
    if (!member.age && AGE.test(part)) member.age = part
    else if (!member.gender && GENDER.test(part)) member.gender = part
    else return false
    return true
  }

  const inParens = (match[2] ?? '').split(',').map((p) => p.trim()).filter(Boolean)
  const leftovers = inParens.filter((part) => !take(part))
  const rest = match[3].replace(/^[—–-]\s*/, '').split(',').map((p) => p.trim())
  while (rest.length && take(rest[0])) rest.shift()
  member.description = [...leftovers, ...rest].filter(Boolean).join(', ')
  return member
}

/** Cast members listed in the script itself, in the order the writer gave them. */
export function collectListedCast(elements: ScriptElement[]): CastMember[] {
  return elements
    .filter((el) => el.type === 'cast_entry')
    .map((el) => parseCastEntry(el.text))
    .filter((m): m is CastMember => m !== null)
}

/**
 * Cast page members: the script's own list first, then speaking characters in order
 * of appearance. Details typed in the Cast panel win over the script's list.
 */
export function mergeCastWithDetected(
  characterNames: string[],
  metadata: CastMetadata,
  listed: CastMember[] = [],
): CastMember[] {
  const merged = new Map<string, CastMember>()
  for (const member of listed) merged.set(member.name, member)
  for (const name of characterNames) {
    const key = normalizeCastKey(name)
    if (!merged.has(key)) {
      merged.set(key, { name: key, age: '', gender: '', description: '' })
    }
  }
  return [...merged.values()].map((member) => ({ ...member, ...metadata[member.name] }))
}

export function formatCastEntry(member: CastMember): string {
  const meta = [member.age, member.gender].filter(Boolean).join(', ')
  return [
    member.name,
    meta ? `(${meta})` : '',
    member.description ? `— ${member.description}` : '',
  ]
    .filter(Boolean)
    .join(' ')
}
