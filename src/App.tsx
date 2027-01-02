import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ExportMenu } from './components/ExportMenu'
import { MobileToolsBar } from './components/MobileToolsBar'
import { Notice, type NoticeMessage } from './components/Notice'
import { OnboardingModal } from './components/OnboardingModal'
import { ProjectsPanel } from './components/ProjectsPanel'
import { ScriptPages } from './components/ScriptPages'
import { ScriptTools } from './components/ScriptTools'
import { ScriptUpload } from './components/ScriptUpload'
import { SettingsPanel } from './components/SettingsPanel'
import { TOOL_TABS, type ToolTab } from './components/toolTabs'
import { ViewToggle, type View } from './components/ViewToggle'
import { useAutosave, type AutosaveStatus } from './hooks/useAutosave'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { usePrinting } from './hooks/usePrinting'
import { copyToClipboard, downloadText, exportFilename } from './lib/export'
import { formatScript, type FormattedScript } from './lib/formatter'
import { deriveTitleFromImport, type ImportResult } from './lib/importScript'
import { parseScript, remapOverrides } from './lib/parser'
import { applyPreset } from './lib/presets'
import { buildShareUrl, decodeShareLink } from './lib/share'
import {
  createProject,
  getActiveProjectId,
  hasCompletedOnboarding,
  listProjects,
  loadDraft,
  saveProject,
  setActiveProjectId,
} from './lib/storage'
import { selectLine } from './lib/textareaScroll'
import { DEFAULT_SETTINGS, SAMPLE_SCRIPT } from './types/script'
import type { ScriptElementType, ScriptProject, ScriptState } from './types/script'

const SAMPLE_STATE: ScriptState = {
  rawScript: SAMPLE_SCRIPT,
  settings: DEFAULT_SETTINGS,
  typeOverrides: {},
  castMetadata: {},
}

const TableRead = lazy(() => import('./components/TableRead').then((m) => ({ default: m.TableRead })))

/** Runs an export from its own chunk. May return a note for the user. */
type Exporter = (script: FormattedScript) => Promise<string | undefined | void>

const EXPORTERS = {
  docx: async (script) => (await import('./lib/docxExport')).downloadScriptDocx(script),
  pdf: async (script) => (await import('./lib/pdfExport')).downloadScriptPdf(script),
  fountain: async (script) => (await import('./lib/fountainExport')).downloadFountain(script),
  fdx: async (script) => (await import('./lib/fdxExport')).downloadFdx(script),
  zip: async (script) => (await import('./lib/submissionExport')).downloadSubmissionPackage(script),
} satisfies Record<string, Exporter>

/** Browsers take seconds to paste a whole play into a text box, so larger pastes skip that path. */
const LARGE_PASTE = 20_000

const isShareLink = () => window.location.hash.startsWith('#s=')

export default function App() {
  const [state, setState] = useState<ScriptState>(() => loadDraft() ?? SAMPLE_STATE)
  const [projectId, setProjectId] = useState(getActiveProjectId)
  const [notice, setNotice] = useState<NoticeMessage | null>(null)
  const [onboardingOpen, setOnboardingOpen] = useState(() => !hasCompletedOnboarding() && !isShareLink())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [reading, setReading] = useState<{ script: FormattedScript; startLine: number } | null>(null)
  const [view, setView] = useState<View>('split')
  const [toolTab, setToolTab] = useState<ToolTab>('outline')
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  /** Set while a line is being fixed from the table read, which then picks up there. */
  const fixingLine = useRef<number | null>(null)

  const autosaveStatus = useAutosave(state)
  const printing = usePrinting()

  // Typing stays quick in a full-length play: the pages catch up when there is time.
  const deferred = useDeferredValue(state)
  const script = useMemo(() => format(deferred), [deferred])
  const currentScript = useCallback(
    () => (deferred === state ? script : format(state)),
    [deferred, state, script],
  )

  const update = useCallback((patch: Partial<ScriptState>) => {
    setState((prev) => ({ ...prev, ...patch }))
  }, [])

  const linkProject = useCallback((id: string | null) => {
    setActiveProjectId(id)
    setProjectId(id)
  }, [])

  /** Swaps in a different script, always with a way back to the one it replaced. */
  const replaceScript = useCallback(
    (next: ScriptState, nextProjectId: string | null, text: string) => {
      const previous = state
      const previousProjectId = projectId
      setState(next)
      linkProject(nextProjectId)
      setNotice({
        tone: 'info',
        text,
        action: {
          label: 'Undo',
          run: () => {
            setState(previous)
            linkProject(previousProjectId)
            setNotice(null)
          },
        },
      })
    },
    [state, projectId, linkProject],
  )

  const openSharedLink = useCallback(async () => {
    if (!isShareLink()) return
    const shared = await decodeShareLink(window.location.hash)
    window.history.replaceState(null, '', window.location.pathname)
    if (!shared) {
      setNotice({ tone: 'error', text: 'That share link is incomplete or damaged. Ask for a new one.' })
      return
    }
    const own = state.rawScript.trim() && state.rawScript !== SAMPLE_SCRIPT
    if (own) {
      const name = `${format(state).titlePage.title} (before shared script)`
      if (!saveProject(createProject(name, state))) {
        setNotice({
          tone: 'error',
          text: 'The shared script was not opened, because your own draft could not be saved first.',
        })
        return
      }
    }
    replaceScript(
      shared,
      null,
      own ? 'Opened the shared script. Your own draft is saved in Projects.' : 'Opened the shared script.',
    )
  }, [state, replaceScript])

  const openSharedLinkRef = useRef(openSharedLink)
  useEffect(() => {
    openSharedLinkRef.current = openSharedLink
  }, [openSharedLink])
  useEffect(() => {
    const open = () => void openSharedLinkRef.current()
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])

  const flashSaved = () => {
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 2000)
  }

  const saveAs = (name: string): boolean => {
    const project = createProject(name, state)
    if (!saveProject(project)) return false
    linkProject(project.id)
    flashSaved()
    return true
  }

  const handleSave = () => {
    const existing = listProjects().find((p) => p.id === projectId)
    const saved = existing
      ? saveProject({ ...existing, ...state })
      : saveAs(currentScript().titlePage.title)
    if (saved) flashSaved()
    else setNotice({ tone: 'error', text: 'Not saved: this browser’s storage is full or blocked. Export a copy to keep your work.' })
  }

  const handleCopy = async () => {
    if (await copyToClipboard(currentScript().plainText)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else {
      setNotice({ tone: 'error', text: 'The browser blocked copying. Use Export → .txt instead.' })
    }
  }

  const handleShare = async () => {
    const { rawScript, ...rest } = state
    const url = await buildShareUrl(window.location.origin, { v: 1, script: rawScript, ...rest })
    const ok = await copyToClipboard(url)
    setNotice(
      ok
        ? {
            tone: 'info',
            text:
              url.length > 8000
                ? 'Link copied. It holds the whole script, so it is long and some chat and email apps may cut it off. Sending an export is safer.'
                : 'Link copied. It holds the whole script, so anyone with the link can read it.',
          }
        : { tone: 'error', text: 'The browser blocked copying the link.' },
    )
  }

  const runExport = async (key: keyof typeof EXPORTERS) => {
    setExporting(key)
    try {
      const run: Exporter = EXPORTERS[key]
      const note = await run(currentScript())
      if (note) setNotice({ tone: 'info', text: note })
    } catch (error) {
      console.error(error)
      setNotice({ tone: 'error', text: `The .${key} export failed. Reload the page and try again, or pick another format.` })
    } finally {
      setExporting(null)
    }
  }

  const handleImport = (result: ImportResult) => {
    const hasTitle = parseScript(result.text).some((e) => e.type === 'title')
    replaceScript(
      {
        rawScript: result.text,
        typeOverrides: {},
        castMetadata: {},
        settings: {
          ...state.settings,
          synopsis: '',
          titlePage: {
            title: hasTitle ? '' : deriveTitleFromImport(result.filename),
            subtitle: '',
            author: '',
            contact: result.titlePage?.contact ?? state.settings.titlePage.contact,
            copyright: result.titlePage?.copyright ?? '',
          },
        },
      },
      null,
      `Imported ${result.filename}.`,
    )
  }

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    if (text.length < LARGE_PASTE) return
    event.preventDefault()
    const { value, selectionStart, selectionEnd } = event.currentTarget
    const rawScript = value.slice(0, selectionStart) + text + value.slice(selectionEnd)
    replaceScript(
      { ...state, rawScript, typeOverrides: remapOverrides(value, rawScript, state.typeOverrides) },
      projectId,
      'Pasted the script.',
    )
  }

  const handleTypeOverride = (lineNumber: number, type: ScriptElementType | null) => {
    const next = { ...state.typeOverrides }
    if (type) next[lineNumber] = type
    else delete next[lineNumber]
    update({ typeOverrides: next })
  }

  const handleLineClick = (lineNumber: number) => {
    if (textareaRef.current) selectLine(textareaRef.current, lineNumber)
  }

  /** Goes to a line from somewhere that covers or replaces the editor. */
  const showInEditor = (line: number) => {
    if (view === 'preview') setView('split')
    // The editor may only appear with the next render.
    setTimeout(() => handleLineClick(line), 50)
  }

  const openTableRead = () => {
    const editor = textareaRef.current
    const before = editor?.value.slice(0, editor.selectionStart) ?? ''
    // The cursor rests at the end after typing or pasting, which is no reason to start there.
    const atEnd = before.trimEnd() === editor?.value.trimEnd()
    const cursorLine = atEnd && !fixingLine.current ? 1 : before.split('\n').length
    // Without an editor on screen there is no cursor, only the line that was sent there.
    const startLine = editor ? cursorLine : (fixingLine.current ?? 1)
    fixingLine.current = null
    setReading({ script: currentScript(), startLine })
  }

  const showWarnings = () => {
    setToolTab('outline')
    if (view !== 'split') setView('split')
    if (window.matchMedia('(max-width: 1023px)').matches) setMobileToolsOpen(true)
  }

  useKeyboardShortcuts({
    onSave: handleSave,
    onPrint: () => window.print(),
    onCopy: () => void handleCopy(),
  })

  const tools = {
    tab: toolTab,
    script,
    typeOverrides: state.typeOverrides,
    castMetadata: state.castMetadata,
    onTypeOverride: handleTypeOverride,
    onCastChange: (castMetadata: ScriptState['castMetadata']) => update({ castMetadata }),
  }

  const projectActions = [
    { label: savedFlash ? 'Saved!' : 'Save', title: 'Save project (Ctrl+S)', run: handleSave },
    { label: 'Projects', run: () => setProjectsOpen(true) },
    { label: 'Share', title: 'Copy a link that contains this script', run: () => void handleShare() },
    { label: 'Settings', run: () => setSettingsOpen(true) },
  ]

  return (
    <div className="flex min-h-screen flex-col lg:h-screen print:block print:h-auto">
      <header className="no-print sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1800px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="hidden size-9 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-sm font-bold text-black min-[420px]:flex"
            >
              S
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-white sm:text-lg">Stagecraft</h1>
              <p className="hidden text-xs text-zinc-400 xl:block">
                Professional playwright formatter
                <SaveStatus savedFlash={savedFlash} autosaveStatus={autosaveStatus} />
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ViewToggle view={view} onChange={setView} />
            {projectActions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={action.run}
                title={action.title}
                className="btn-secondary hidden md:inline-flex"
              >
                {action.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => update({ settings: applyPreset('dramatists-guild', state.settings) })}
              title="Apply the Dramatists Guild format"
              className="btn-secondary hidden xl:inline-flex"
            >
              DG format
            </button>
            <ExportMenu
              copied={copied}
              exporting={exporting}
              onCopy={() => void handleCopy()}
              onTxt={() => {
                const current = currentScript()
                downloadText(current.plainText, `${exportFilename(current)}.txt`)
              }}
              onDocx={() => void runExport('docx')}
              onPdf={() => void runExport('pdf')}
              onFountain={() => void runExport('fountain')}
              onFdx={() => void runExport('fdx')}
              onSubmission={() => void runExport('zip')}
              onPrint={() => window.print()}
            />
          </div>
        </div>
        <nav aria-label="Project" className="flex justify-around border-t border-zinc-800/60 md:hidden">
          <button type="button" onClick={openTableRead} className="min-h-[44px] flex-1 text-xs text-amber-400">
            Table read
          </button>
          {[...projectActions, { label: 'Print', run: () => window.print() }].map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.run}
              className="min-h-[44px] flex-1 text-xs text-zinc-300"
            >
              {action.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="no-print mx-auto flex min-h-0 w-full max-w-[1800px] flex-1 flex-col pb-[52px] lg:flex-row lg:pb-0">
        {view !== 'preview' && (
          <section
            aria-label="Editor"
            className={`flex min-h-[40vh] flex-1 flex-col border-b border-zinc-800 lg:min-h-0 lg:border-b-0 lg:border-r ${
              view === 'split' ? 'lg:max-w-[42%]' : ''
            }`}
          >
            <ScriptUpload
              onImport={handleImport}
              onLoadSample={() => replaceScript(SAMPLE_STATE, null, 'Loaded the sample script.')}
            >
              <textarea
                ref={textareaRef}
                value={state.rawScript}
                onChange={(e) => {
                  const rawScript = e.target.value
                  setState((prev) => ({
                    ...prev,
                    rawScript,
                    typeOverrides: remapOverrides(prev.rawScript, rawScript, prev.typeOverrides),
                  }))
                }}
                onPaste={handlePaste}
                spellCheck={false}
                placeholder="Paste, type, or upload a script (.txt, .docx, .fountain, .fdx, .md)…"
                aria-label="Raw script editor"
                className="min-h-[300px] flex-1 resize-none bg-transparent px-4 py-4 font-[family-name:var(--font-script)] text-base leading-relaxed text-zinc-200 outline-none placeholder:text-zinc-500 sm:text-sm lg:min-h-0"
              />
            </ScriptUpload>
          </section>
        )}

        {view !== 'editor' && (
          <section aria-label="Preview" className="flex min-h-[50vh] min-w-0 flex-1 flex-col lg:min-h-0">
            <div className="flex items-center justify-between gap-3 border-b border-zinc-800/60 px-4 py-1.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Formatted Preview
                <span className="ml-2 font-normal normal-case text-zinc-400">
                  {script.pageCount} pages · ~{script.estimatedRuntimeMinutes} min
                </span>
                {script.warnings.length > 0 && (
                  <button
                    type="button"
                    onClick={showWarnings}
                    className="ml-2 font-normal normal-case text-amber-400 hover:underline"
                  >
                    {script.warnings.length} warning{script.warnings.length === 1 ? '' : 's'}
                  </button>
                )}
              </h2>
              <button
                type="button"
                onClick={openTableRead}
                title="Hear the play read aloud, or rehearse a part"
                className="btn-secondary !px-3 !py-1.5 !text-xs"
              >
                Table read
              </button>
            </div>

            <div className="flex min-h-0 flex-1">
              <div className="min-w-0 flex-1 overflow-y-auto bg-zinc-900/50 p-4 sm:p-6" tabIndex={0} role="region" aria-label="Script pages">
                <ScriptPages script={script} />
              </div>

              {view === 'split' && (
                <aside className="hidden w-64 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950/50 p-4 lg:flex xl:w-72">
                  <div className="mb-3 flex gap-1 rounded-lg bg-zinc-900 p-1" role="tablist" aria-label="Script tools">
                    {TOOL_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={toolTab === tab.id}
                        onClick={() => setToolTab(tab.id)}
                        className={`min-h-[36px] flex-1 rounded-md px-1 py-1.5 text-xs font-medium transition ${
                          toolTab === tab.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <ScriptTools {...tools} onLineClick={handleLineClick} />
                  </div>
                </aside>
              )}
            </div>
          </section>
        )}
      </main>

      {view !== 'editor' && (
        <MobileToolsBar
          activeTab={toolTab}
          onTabChange={setToolTab}
          open={mobileToolsOpen}
          onOpenChange={setMobileToolsOpen}
        >
          <ScriptTools
            {...tools}
            onLineClick={(line) => {
              setMobileToolsOpen(false)
              showInEditor(line)
            }}
          />
        </MobileToolsBar>
      )}

      {settingsOpen && (
        <SettingsPanel
          settings={state.settings}
          detected={script.titlePage}
          onChange={(settings) => update({ settings })}
          open
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <OnboardingModal
        open={onboardingOpen}
        currentSettings={state.settings}
        onApply={(settings) => update({ settings })}
        onClose={() => setOnboardingOpen(false)}
      />

      {projectsOpen && (
        <ProjectsPanel
          onClose={() => setProjectsOpen(false)}
          activeProjectId={projectId}
          defaultName={script.titlePage.title}
          onSaveAs={saveAs}
          onLoadProject={({ id, name, rawScript, settings, typeOverrides, castMetadata }: ScriptProject) =>
            replaceScript({ rawScript, settings, typeOverrides, castMetadata }, id, `Opened ${name}.`)
          }
          onDeleted={(id) => {
            if (id === projectId) linkProject(null)
          }}
        />
      )}

      {reading && (
        <Suspense>
          <TableRead
            {...reading}
            onClose={() => setReading(null)}
            onEditLine={(line) => {
              setReading(null)
              fixingLine.current = line
              showInEditor(line)
            }}
          />
        </Suspense>
      )}

      <Notice notice={notice} onDismiss={() => setNotice(null)} />

      {printing && (
        <div className="print-only">
          <ScriptPages script={currentScript()} />
        </div>
      )}
    </div>
  )
}

function format(state: ScriptState): FormattedScript {
  return formatScript(state.rawScript, state.settings, state.typeOverrides, state.castMetadata)
}

function SaveStatus({ savedFlash, autosaveStatus }: { savedFlash: boolean; autosaveStatus: AutosaveStatus }) {
  if (savedFlash) return <span className="ml-2 text-emerald-400">· Project saved</span>
  if (autosaveStatus === 'pending') return <span className="ml-2">· Saving draft…</span>
  if (autosaveStatus === 'saved') return <span className="ml-2 text-emerald-400">· Draft saved</span>
  if (autosaveStatus === 'failed') {
    return <span className="ml-2 text-red-400">· Draft not saved: browser storage is full</span>
  }
  return null
}
