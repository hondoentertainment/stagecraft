import type { ScriptProject, ScriptState } from '../types/script'
import { sanitizeScriptState } from './settings'

const DRAFT_KEY = 'stagecraft-draft'
const PROJECTS_KEY = 'stagecraft-projects'
const ACTIVE_PROJECT_KEY = 'stagecraft-active-project'
const ONBOARDED_KEY = 'stagecraft-onboarded'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** False when the browser refuses, for example because storage is full. */
function write(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function parse(text: string | null): unknown {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

export function saveDraft(state: ScriptState): boolean {
  return write(DRAFT_KEY, JSON.stringify({ ...state, savedAt: Date.now() }))
}

export function loadDraft(): ScriptState | null {
  return sanitizeScriptState(parse(read(DRAFT_KEY)))
}

export function hasCompletedOnboarding(): boolean {
  return read(ONBOARDED_KEY) === '1'
}

export function markOnboardingComplete(): void {
  write(ONBOARDED_KEY, '1')
}

function toProject(input: unknown): ScriptProject | null {
  const state = sanitizeScriptState(input)
  if (!state) return null
  const { id, name, updatedAt } = input as Partial<ScriptProject>
  return {
    ...state,
    id: typeof id === 'string' ? id : crypto.randomUUID(),
    name: typeof name === 'string' ? name : 'Untitled Play',
    updatedAt: typeof updatedAt === 'number' ? updatedAt : Date.now(),
  }
}

export function listProjects(): ScriptProject[] {
  const stored = parse(read(PROJECTS_KEY))
  if (!Array.isArray(stored)) return []
  return stored
    .map(toProject)
    .filter((p): p is ScriptProject => p !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export function saveProject(project: ScriptProject): boolean {
  const others = listProjects().filter((p) => p.id !== project.id)
  return write(PROJECTS_KEY, JSON.stringify([{ ...project, updatedAt: Date.now() }, ...others]))
}

export function deleteProject(id: string): void {
  write(PROJECTS_KEY, JSON.stringify(listProjects().filter((p) => p.id !== id)))
  if (getActiveProjectId() === id) setActiveProjectId(null)
}

export function getActiveProjectId(): string | null {
  return read(ACTIVE_PROJECT_KEY)
}

export function setActiveProjectId(id: string | null): void {
  write(ACTIVE_PROJECT_KEY, id)
}

export function createProject(name: string, state: ScriptState): ScriptProject {
  return { ...state, id: crypto.randomUUID(), name, updatedAt: Date.now() }
}

/** All saved projects as one file, since they otherwise live only in this browser. */
export function exportBackup(): string {
  return JSON.stringify({ app: 'stagecraft', version: 1, projects: listProjects() }, null, 2)
}

/** Adds projects from a backup file. A project already here is kept if it is newer. */
export function importBackup(text: string): number | null {
  const data = parse(text) as { app?: unknown; projects?: unknown } | null
  if (data?.app !== 'stagecraft' || !Array.isArray(data.projects)) return null
  const merged = new Map(listProjects().map((p) => [p.id, p]))
  let added = 0
  for (const project of data.projects.map(toProject)) {
    if (!project) continue
    const existing = merged.get(project.id)
    if (existing && existing.updatedAt >= project.updatedAt) continue
    merged.set(project.id, project)
    added++
  }
  return write(PROJECTS_KEY, JSON.stringify([...merged.values()])) ? added : null
}

export interface ReadPreferences {
  rate: number
  directions: boolean
  /** Stop at the user's own lines until they say so, rather than leave a gap. */
  wait: boolean
  cuesOnly: boolean
  /** Voices picked by hand, by character name. They belong to this device, not to the script. */
  voices: Record<string, string>
}

const READ_KEY = 'stagecraft-table-read'

export function loadReadPreferences(): ReadPreferences {
  const stored = (parse(read(READ_KEY)) ?? {}) as Partial<Record<keyof ReadPreferences, unknown>>
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)
  const voices = typeof stored.voices === 'object' && stored.voices ? Object.entries(stored.voices) : []
  return {
    rate: typeof stored.rate === 'number' && stored.rate >= 0.5 && stored.rate <= 2 ? stored.rate : 1,
    directions: flag(stored.directions, true),
    wait: flag(stored.wait, true),
    cuesOnly: flag(stored.cuesOnly, false),
    voices: Object.fromEntries(voices.filter(([, uri]) => typeof uri === 'string')) as Record<string, string>,
  }
}

export function saveReadPreferences(preferences: ReadPreferences): void {
  write(READ_KEY, JSON.stringify(preferences))
}
