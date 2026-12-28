import type { ScriptElement } from '../types/script'
import { downloadText, exportFilename } from './export'
import type { FormattedScript } from './formatter'
import { headingLabel } from './layout'
import { groupSpeeches, type Speech } from './speeches'

/** `@` forces a cue that Fountain would otherwise not recognize, such as one with no letters A-Z first. */
function cueLine(name: string): string {
  return /^[A-Z]/.test(name) ? name : `@${name}`
}

function speechToFountain({ cue, parts }: Speech): string[] {
  const lines = [
    cueLine(cue.text.toUpperCase()),
    ...parts.flatMap((p) => (p.type === 'parenthetical' ? [`(${p.text})`] : p.text.split('\n'))),
  ]
  if (cue.dualCharacter) {
    lines.push('', `${cueLine(cue.dualCharacter)} ^`, ...(cue.dualDialogue ?? '').split('\n').filter(Boolean))
  }
  return lines
}

/** `!` stops Fountain from reading an all-caps direction as a character. */
function actionLine(text: string): string {
  return text === text.toUpperCase() || /^[.>~#=@!]/.test(text) ? `!${text}` : text
}

function elementToFountain(el: ScriptElement, script: FormattedScript): string[] {
  switch (el.type) {
    case 'act':
      return [`# ${headingLabel('act', el.text, script.settings)}`]
    case 'scene':
      return [`## ${headingLabel('scene', el.text, script.settings)}`]
    case 'lyrics':
      return el.text.split('\n').map((l) => `~${l}`)
    case 'song_heading':
      return [`!SONG: "${el.text}"`]
    case 'transition':
      return [`> ${el.text.toUpperCase()}`]
    case 'parenthetical':
      return [`(${el.text})`]
    default:
      return [actionLine(el.text)]
  }
}

export function scriptToFountain(script: FormattedScript): string {
  const { title, subtitle, author, copyright, contact } = script.titlePage
  const header = [
    `Title: ${title}`,
    subtitle && `Source: ${subtitle}`,
    author && `Author: ${author}`,
    copyright && `Copyright: ${copyright}`,
    contact && `Contact:\n${contact.split('\n').map((l) => `    ${l}`).join('\n')}`,
  ].filter(Boolean)

  const blocks = groupSpeeches(script.body).map((block) =>
    (block.kind === 'speech' ? speechToFountain(block) : elementToFountain(block.element, script)).join('\n'),
  )
  return `${[header.join('\n'), ...blocks].join('\n\n')}\n`
}

export function downloadFountain(script: FormattedScript): void {
  downloadText(scriptToFountain(script), `${exportFilename(script)}.fountain`)
}
