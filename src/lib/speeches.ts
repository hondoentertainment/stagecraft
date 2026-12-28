import type { ScriptElement } from '../types/script'

export interface Speech {
  kind: 'speech'
  cue: ScriptElement
  parts: ScriptElement[]
}

export interface Single {
  kind: 'single'
  element: ScriptElement
}

export type ScriptBlock = Speech | Single

/** Groups each cue with its lines. Blank lines are dropped: spacing is the layout's job. */
export function groupSpeeches(elements: ScriptElement[]): ScriptBlock[] {
  const blocks: ScriptBlock[] = []
  let speech: Speech | null = null

  for (const element of elements) {
    if (element.type === 'blank') continue
    if (element.type === 'character') {
      speech = { kind: 'speech', cue: element, parts: [] }
      blocks.push(speech)
    } else if (speech && (element.type === 'dialogue' || element.type === 'parenthetical')) {
      speech.parts.push(element)
    } else {
      speech = null
      blocks.push({ kind: 'single', element })
    }
  }
  return blocks
}
