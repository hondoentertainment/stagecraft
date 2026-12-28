import type { FormatSettings } from '../types/script'

const WORDS = [
  'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN',
  'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN',
  'EIGHTEEN', 'NINETEEN', 'TWENTY',
]

const ROMAN_STEPS: [number, string][] = [
  [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
  [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
]

export function toRoman(n: number): string {
  let rest = n
  let out = ''
  for (const [value, symbol] of ROMAN_STEPS) {
    while (rest >= value) {
      out += symbol
      rest -= value
    }
  }
  return out
}

/** Reads `3`, `III` or `THREE`. Returns null for anything else, including `3A`. */
export function parseNumberToken(token: string): number | null {
  const upper = token.toUpperCase()
  if (/^\d{1,3}$/.test(upper)) return Number(upper)
  const word = WORDS.indexOf(upper)
  if (word >= 0) return word + 1
  if (/^[IVXLC]+$/.test(upper)) {
    for (let n = 1; n < 200; n++) if (toRoman(n) === upper) return n
  }
  return null
}

export function formatNumber(num: string, style: FormatSettings['actSceneStyle']): string {
  const n = parseNumberToken(num)
  if (!n) return num.toUpperCase()
  if (style === 'roman') return toRoman(n)
  if (style === 'words') return WORDS[n - 1] ?? String(n)
  return String(n)
}
