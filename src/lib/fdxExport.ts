import type { ScriptElement } from '../types/script'
import { downloadText, exportFilename } from './export'
import type { FormattedScript } from './formatter'
import { headingLabel } from './layout'
import { groupSpeeches, type Speech } from './speeches'

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function paragraph(type: string, text: string): string {
  return `    <Paragraph Type="${type}"><Text>${escapeXml(text)}</Text></Paragraph>`
}

function dialogueLine(line: string): string {
  return paragraph(/^\(.*\)$/.test(line) ? 'Parenthetical' : 'Dialogue', line)
}

function speechToFdx({ cue, parts }: Speech): string[] {
  const own = [
    paragraph('Character', cue.text.toUpperCase()),
    ...parts.flatMap((part) =>
      part.type === 'parenthetical'
        ? [paragraph('Parenthetical', `(${part.text})`)]
        : part.text.split('\n').map((line) => paragraph('Dialogue', line)),
    ),
  ]
  if (!cue.dualCharacter) return own
  return [
    '    <Paragraph><DualDialogue>',
    ...own,
    paragraph('Character', cue.dualCharacter),
    ...(cue.dualDialogue ?? '').split('\n').filter(Boolean).map(dialogueLine),
    '    </DualDialogue></Paragraph>',
  ]
}

function elementToFdx(el: ScriptElement, script: FormattedScript): string[] {
  switch (el.type) {
    case 'act':
    case 'scene':
      return [paragraph('Scene Heading', headingLabel(el.type, el.text, script.settings))]
    case 'setting':
    case 'stage_direction':
      return [paragraph('Action', el.text)]
    case 'parenthetical':
      return [paragraph('Parenthetical', `(${el.text})`)]
    case 'dialogue':
      return el.text.split('\n').map((line) => paragraph('Dialogue', line))
    case 'lyrics':
      return el.text.split('\n').map((line) => paragraph('Lyrics', line))
    case 'song_heading':
      return [paragraph('Action', `SONG: "${el.text}"`)]
    case 'transition':
      return [paragraph('Transition', el.text.toUpperCase())]
    default:
      return []
  }
}

export function scriptToFdx(script: FormattedScript): string {
  const paragraphs = groupSpeeches(script.body).flatMap((block) =>
    block.kind === 'speech' ? speechToFdx(block) : elementToFdx(block.element, script),
  )
  const { title, subtitle, author, contact, copyright } = script.titlePage
  const front = [title, subtitle, author && `by ${author}`, ...contact.split('\n'), ...copyright.split('\n')]

  return `<?xml version="1.0" encoding="UTF-8"?>
<FinalDraft DocumentType="Script" Template="No" Version="1">
  <Content>
${paragraphs.join('\n')}
  </Content>
  <TitlePage>
    <Content>
${front.filter((t) => t.trim()).map((t) => paragraph('General', t)).join('\n')}
    </Content>
  </TitlePage>
</FinalDraft>`
}

export function downloadFdx(script: FormattedScript): void {
  downloadText(scriptToFdx(script), `${exportFilename(script)}.fdx`)
}
