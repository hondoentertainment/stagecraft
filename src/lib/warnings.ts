import type { ScriptElement, ScriptWarning } from '../types/script'
import { baseName } from './names'

/** True when one typed letter (added, dropped, changed or swapped) separates two names. */
function isOneSlipAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let end = 0
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const restA = a.slice(start, a.length - end)
  const restB = b.slice(start, b.length - end)
  if (restA.length <= 1 && restB.length <= 1) return true
  return restA.length === 2 && restB.length === 2 && restA[0] === restB[1] && restA[1] === restB[0]
}

export function collectWarnings(elements: ScriptElement[]): ScriptWarning[] {
  const warnings: ScriptWarning[] = []
  const content = elements.filter((e) => e.type !== 'blank')
  const cues = new Map<string, { count: number; firstLine: number }>()

  content.forEach((el, i) => {
    const next = content[i + 1]

    if (el.type === 'character') {
      const name = baseName(el.text)
      const seen = cues.get(name)
      if (seen) seen.count++
      else cues.set(name, { count: 1, firstLine: el.lineNumber })

      if (next?.type !== 'dialogue' && next?.type !== 'parenthetical' && !el.dualDialogue) {
        warnings.push({
          id: `silent-${el.lineNumber}`,
          message: `"${el.text}" reads as a character name but has no dialogue.`,
          lineNumber: el.lineNumber,
          fix: 'Add their line below, or change the type in the list below.',
        })
      }
    }

    if (el.type === 'dialogue') {
      const cue = content
        .slice(0, i)
        .findLast((e) => !['dialogue', 'parenthetical', 'stage_direction'].includes(e.type))
      if (cue?.type !== 'character') {
        warnings.push({
          id: `orphan-${el.lineNumber}`,
          message: 'Dialogue without a character cue above it.',
          lineNumber: el.lineNumber,
          fix: 'Add an ALL CAPS character name on the line before this dialogue.',
        })
      }
    }

    if (el.type === 'scene' && next?.type !== 'setting' && next?.type !== 'stage_direction') {
      warnings.push({
        id: `scene-setting-${el.lineNumber}`,
        message: 'Scene heading lacks a setting line.',
        lineNumber: el.lineNumber,
        fix: 'Add a parenthetical setting line, e.g. (A living room. Evening.)',
      })
    }
  })

  for (const [name, { count, firstLine }] of cues) {
    if (count > 1 || name.length < 4) continue
    const likely = [...cues].find(([other, info]) => info.count >= 3 && isOneSlipAway(name, other))
    if (likely) {
      warnings.push({
        id: `typo-${firstLine}`,
        message: `"${name}" speaks once. Did you mean "${likely[0]}"?`,
        lineNumber: firstLine,
        fix: `Change to ${likely[0]} if this is a typo.`,
      })
    }
  }

  if (content.length && !content.some((e) => e.type === 'act' || e.type === 'scene')) {
    warnings.push({
      id: 'no-structure',
      message: 'No act or scene headings detected.',
      fix: 'Add ACT and SCENE markers, e.g. "Act 1 Scene 1".',
    })
  }

  return warnings
}
