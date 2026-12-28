/** `MARCUS (CONT'D)` → `MARCUS` */
export function baseName(cue: string): string {
  return cue.replace(/\s*\([^)]*\)/g, '').trim().toUpperCase()
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Puts character names in capitals inside stage directions. Only text that already
 * starts with a capital counts as a name, so a character called WILL does not turn
 * "he will leave" into "he WILL leave".
 */
export function capitalizeNames(text: string, names: string[]): string {
  let result = text
  for (const name of names) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'giu')
    result = result.replace(re, (match) =>
      name.length > 1 && /^\p{Lu}/u.test(match) ? name : match,
    )
  }
  return result
}
