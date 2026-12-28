/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../types/script'
import {
  createProject,
  deleteProject,
  exportBackup,
  getActiveProjectId,
  importBackup,
  listProjects,
  loadDraft,
  saveDraft,
  saveProject,
  setActiveProjectId,
} from '../storage'

const state = { rawScript: 'MARCUS\nHi.', settings: DEFAULT_SETTINGS, typeOverrides: {}, castMetadata: {} }

beforeEach(() => localStorage.clear())

describe('storage', () => {
  it('updates a saved project instead of adding a copy', () => {
    const project = createProject('Play', state)
    saveProject(project)
    saveProject({ ...project, rawScript: 'New' })
    expect(listProjects().map((p) => p.rawScript)).toEqual(['New'])
  })

  it('keeps every project', () => {
    for (let i = 0; i < 60; i++) saveProject(createProject(`Play ${i}`, state))
    expect(listProjects()).toHaveLength(60)
  })

  it('reports when the browser refuses to save', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(saveDraft(state)).toBe(false)
    expect(saveProject(createProject('Play', state))).toBe(false)
    spy.mockRestore()
  })

  it('survives damaged data', () => {
    localStorage.setItem('stagecraft-draft', '{"rawScript":5}')
    localStorage.setItem('stagecraft-projects', '[null, {"rawScript":"ok"}]')
    expect(loadDraft()).toBeNull()
    expect(listProjects()).toHaveLength(1)
  })

  it('restores a backup without overwriting newer work', () => {
    const project = createProject('Play', state)
    saveProject(project)
    const backup = exportBackup()
    expect(importBackup(backup)).toBe(0)
    setActiveProjectId(project.id)
    deleteProject(project.id)
    expect(getActiveProjectId()).toBeNull()
    expect(importBackup(backup)).toBe(1)
    expect(listProjects()[0]).toMatchObject({ id: project.id, name: 'Play' })
    expect(importBackup('{}')).toBeNull()
  })
})
