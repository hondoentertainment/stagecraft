import { useRef, useState } from 'react'
import { useModal } from '../hooks/useModal'
import { downloadBlob } from '../lib/export'
import { deleteProject, exportBackup, importBackup, listProjects } from '../lib/storage'
import type { ScriptProject } from '../types/script'

interface ProjectsPanelProps {
  onClose: () => void
  activeProjectId: string | null
  defaultName: string
  /** Saves the current script as a new project. False if the browser refused. */
  onSaveAs: (name: string) => boolean
  onLoadProject: (project: ScriptProject) => void
  onDeleted: (id: string) => void
}

/** Mounted only while open, so the list is always read fresh. */
export function ProjectsPanel({
  onClose,
  activeProjectId,
  defaultName,
  onSaveAs,
  onLoadProject,
  onDeleted,
}: ProjectsPanelProps) {
  const panelRef = useModal<HTMLElement>(true, onClose)
  const restoreRef = useRef<HTMLInputElement>(null)
  const [projects, setProjects] = useState(listProjects)
  const [newName, setNewName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [message, setMessage] = useState('')

  const refresh = () => setProjects(listProjects())

  const handleSave = () => {
    const saved = onSaveAs(newName.trim() || defaultName)
    setMessage(saved ? '' : 'Not saved: this browser’s storage is full or blocked.')
    if (saved) setNewName('')
    refresh()
  }

  const handleLoad = (project: ScriptProject) => {
    onLoadProject(project)
    onClose()
  }

  const handleDelete = (id: string) => {
    deleteProject(id)
    onDeleted(id)
    setConfirmDeleteId(null)
    refresh()
  }

  const handleBackup = () => {
    const date = new Date().toISOString().slice(0, 10)
    downloadBlob(new Blob([exportBackup()], { type: 'application/json' }), `stagecraft-backup-${date}.json`)
  }

  const handleRestore = async (file: File | undefined) => {
    if (!file) return
    const added = importBackup(await file.text())
    setMessage(
      added === null
        ? 'That file could not be restored. Choose a Stagecraft backup file.'
        : `Restored ${added} project${added === 1 ? '' : 's'}.`,
    )
    refresh()
  }

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        aria-label="Close projects"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="projects-panel-title"
        className="relative h-full w-full max-w-md overflow-y-auto border-l border-zinc-800 bg-zinc-950 p-6 shadow-2xl"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 id="projects-panel-title" className="text-lg font-semibold text-white">
            Projects
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="mb-6 flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Project name…"
            aria-label="Project name"
            className="input-field flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave()
            }}
          />
          <button type="button" onClick={handleSave} className="btn-primary shrink-0">
            Save as new
          </button>
        </div>

        <p className="mb-4 text-xs text-zinc-500">
          Projects are kept in this browser only. Download a backup to keep them safe or
          move them to another computer.
        </p>
        <div className="mb-4 flex gap-4 text-xs">
          <button
            type="button"
            onClick={handleBackup}
            disabled={projects.length === 0}
            className="text-amber-400 hover:underline disabled:text-zinc-600 disabled:no-underline"
          >
            Download backup
          </button>
          <button
            type="button"
            onClick={() => restoreRef.current?.click()}
            className="text-amber-400 hover:underline"
          >
            Restore backup
          </button>
          <input
            ref={restoreRef}
            type="file"
            accept=".json"
            className="hidden"
            aria-label="Backup file"
            onChange={(e) => {
              void handleRestore(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
        {message && (
          <p role="status" className="mb-4 text-xs text-zinc-200">
            {message}
          </p>
        )}

        <ul className="space-y-2">
          {projects.map((project) => (
            <li
              key={project.id}
              className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-3"
            >
              {confirmDeleteId === project.id ? (
                <div className="space-y-3">
                  <p className="text-sm text-zinc-300">
                    Delete <span className="font-medium text-white">{project.name}</span>?
                    This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDelete(project.id)}
                      className="rounded-md bg-red-600/90 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-red-500"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoad(project)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium text-zinc-200">
                      {project.name}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {project.id === activeProjectId && 'Open now · '}
                      {new Date(project.updatedAt).toLocaleString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(project.id)}
                    className="shrink-0 rounded-md px-2 py-1 text-xs text-red-400/80 transition hover:bg-red-500/10 hover:text-red-300"
                    aria-label={`Delete ${project.name}`}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
          {projects.length === 0 && (
            <li className="rounded-lg border border-dashed border-zinc-800 py-10 text-center">
              <p className="text-sm text-zinc-500">No saved projects yet</p>
              <p className="mt-1 text-xs text-zinc-600">
                Name your play above and click Save to keep a copy.
              </p>
            </li>
          )}
        </ul>
      </aside>
    </div>
  )
}
