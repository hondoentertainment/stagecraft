import type {
  CastMetadata,
  FormatPresetId,
  FormatSettings,
  ScriptState,
  TypeOverrides,
} from '../types/script'
import { DEFAULT_SETTINGS } from '../types/script'
import { ALL_ELEMENT_TYPES } from './parser'

/** Together these leave every column at least 1.5 inches wide, and room for the page header. */
const NUMBER_LIMITS = {
  fontSize: [8, 18],
  dialogueIndent: [0, 5],
  characterIndent: [0, 5],
  parentheticalIndent: [0, 5],
  stageDirectionIndent: [0, 5],
  linesPerPage: [20, 80],
  marginLeft: [0.25, 3],
  marginRight: [0.25, 2],
  marginTop: [0.75, 3],
  marginBottom: [0.25, 3],
  pageNumberStartsAt: [0, 999],
} as const satisfies Partial<Record<keyof FormatSettings, readonly [number, number]>>

const CHOICES = {
  stageDirectionStyle: ['italic', 'parentheses', 'plain'],
  actSceneStyle: ['roman', 'arabic', 'words'],
  lyricsStyle: ['normal', 'uppercase'],
  formatPreset: ['dramatists-guild', 'us-stage', 'uk-stage', 'one-act', 'musical', 'custom'] satisfies FormatPresetId[],
} as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Fills gaps and rejects values that would break the layout. Used on anything stored or shared. */
export function sanitizeSettings(input: unknown): FormatSettings {
  const source = isRecord(input) ? input : {}
  const result: Record<string, unknown> = { ...DEFAULT_SETTINGS }

  for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
    const value = source[key]
    if (typeof fallback === 'boolean' && typeof value === 'boolean') result[key] = value
  }
  for (const [key, [min, max]] of Object.entries(NUMBER_LIMITS)) {
    const value = source[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = Math.min(max, Math.max(min, value))
    }
  }
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if ((allowed as readonly unknown[]).includes(source[key])) result[key] = source[key]
  }
  if (typeof source.synopsis === 'string') result.synopsis = source.synopsis

  const titlePage: Record<string, string> = { ...DEFAULT_SETTINGS.titlePage }
  if (isRecord(source.titlePage)) {
    for (const key of Object.keys(titlePage)) {
      const value = source.titlePage[key]
      if (typeof value === 'string') titlePage[key] = value
    }
  }
  // Earlier versions stored this placeholder, which hid the title written in the script.
  if (titlePage.title === 'Untitled Play') titlePage.title = ''
  result.titlePage = titlePage

  return result as unknown as FormatSettings
}

export function sanitizeOverrides(input: unknown): TypeOverrides {
  if (!isRecord(input)) return {}
  return Object.fromEntries(
    Object.entries(input).filter(
      ([line, type]) => /^\d+$/.test(line) && (ALL_ELEMENT_TYPES as unknown[]).includes(type),
    ),
  ) as TypeOverrides
}

export function sanitizeCast(input: unknown): CastMetadata {
  if (!isRecord(input)) return {}
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  return Object.fromEntries(
    Object.entries(input)
      .filter(([, member]) => isRecord(member))
      .map(([name, member]) => {
        const m = member as Record<string, unknown>
        return [name, { name, age: text(m.age), gender: text(m.gender), description: text(m.description) }]
      }),
  )
}

export function sanitizeScriptState(input: unknown): ScriptState | null {
  if (!isRecord(input) || typeof input.rawScript !== 'string') return null
  return {
    rawScript: input.rawScript,
    settings: sanitizeSettings(input.settings),
    typeOverrides: sanitizeOverrides(input.typeOverrides),
    castMetadata: sanitizeCast(input.castMetadata),
  }
}
