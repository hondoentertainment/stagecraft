import type { FormattedScript } from './formatter'
import { headingLabel } from './layout'
import { baseName } from './names'

export interface CharacterReport {
  name: string
  lineCount: number
  wordCount: number
}

export interface SceneReport {
  act: string
  scene: string
  setting: string
  characters: string[]
  lineNumber: number
}

export interface ScriptReport {
  characters: CharacterReport[]
  scenes: SceneReport[]
  pageCount: number
  runtimeMinutes: number
  totalDialogueLines: number
}

export function generateScriptReport(script: FormattedScript): ScriptReport {
  const { elements, settings } = script
  const characters = new Map<string, CharacterReport>()
  const scenes: SceneReport[] = []
  let act = ''
  let scene: SceneReport | null = null
  let speaker = ''
  let totalDialogueLines = 0

  const currentScene = (lineNumber: number): SceneReport => {
    if (!scene) {
      scene = { act, scene: '', setting: '', characters: [], lineNumber }
      scenes.push(scene)
    }
    return scene
  }
  const addSpeaker = (cue: string, lineNumber: number): string => {
    const name = baseName(cue)
    const present = currentScene(lineNumber).characters
    if (!present.includes(name)) present.push(name)
    if (!characters.has(name)) characters.set(name, { name, lineCount: 0, wordCount: 0 })
    return name
  }
  const addLines = (name: string, text: string) => {
    const entry = characters.get(name)
    if (!entry) return
    const lines = text.split('\n').filter((l) => l && !/^\(.*\)$/.test(l))
    entry.lineCount += lines.length
    entry.wordCount += lines.join(' ').split(/\s+/).filter(Boolean).length
    totalDialogueLines += lines.length
  }

  for (const el of elements) {
    switch (el.type) {
      case 'act':
        act = headingLabel('act', el.text, settings)
        scene = null
        speaker = ''
        break
      case 'scene':
        scene = {
          act,
          scene: headingLabel('scene', el.text, settings),
          setting: '',
          characters: [],
          lineNumber: el.lineNumber,
        }
        scenes.push(scene)
        speaker = ''
        break
      case 'setting':
      case 'stage_direction': {
        // The first direction after a heading describes the place.
        const target = scene as SceneReport | null
        if (target && !target.setting && !target.characters.length) target.setting = el.text
        break
      }
      case 'character':
        speaker = addSpeaker(el.text, el.lineNumber)
        if (el.dualCharacter) {
          addLines(addSpeaker(el.dualCharacter, el.lineNumber), el.dualDialogue ?? '')
        }
        break
      case 'dialogue':
        addLines(speaker, el.text)
        break
    }
  }

  return {
    characters: [...characters.values()].sort((a, b) => b.lineCount - a.lineCount),
    scenes,
    pageCount: script.pageCount,
    runtimeMinutes: script.estimatedRuntimeMinutes,
    totalDialogueLines,
  }
}

export function sceneLabel(scene: SceneReport): string {
  return [scene.act, scene.scene].filter(Boolean).join(' — ') || `From line ${scene.lineNumber}`
}

export function formatCharacterListReport(report: ScriptReport): string {
  const lines = ['CAST OF CHARACTERS', '', '='.repeat(40), '']
  for (const char of report.characters) {
    lines.push(
      `${char.name.padEnd(24)} ${char.lineCount} lines  (${char.wordCount} words)`,
    )
  }
  lines.push('', `Total speaking roles: ${report.characters.length}`)
  return lines.join('\n')
}

export function formatSceneBreakdownReport(report: ScriptReport): string {
  const lines = ['SCENE BREAKDOWN', '', '='.repeat(40), '']
  for (const scene of report.scenes) {
    lines.push(sceneLabel(scene))
    if (scene.setting) lines.push(`  Setting: ${scene.setting}`)
    if (scene.characters.length) {
      lines.push(`  Characters: ${scene.characters.join(', ')}`)
    }
    lines.push('')
  }
  lines.push(`Total scenes: ${report.scenes.length}`)
  lines.push(`Estimated pages: ${report.pageCount}`)
  lines.push(`Estimated runtime: ~${report.runtimeMinutes} minutes`)
  return lines.join('\n')
}
