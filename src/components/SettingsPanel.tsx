import { useState } from 'react'
import { useModal } from '../hooks/useModal'
import type { FormatPresetId, FormatSettings } from '../types/script'
import { FORMAT_PRESETS, applyPreset } from '../lib/presets'

interface SettingsPanelProps {
  settings: FormatSettings
  /** What the script itself says, shown where a field is left empty. */
  detected: { title: string; subtitle: string; author: string }
  onChange: (settings: FormatSettings) => void
  open: boolean
  onClose: () => void
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400">
        {label}
      </span>
      {children}
    </label>
  )
}

/** Keeps what is being typed, and passes it on only once it is a usable number. */
function NumberInput({
  value,
  min,
  max,
  step,
  onChange,
}: {
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={typed ?? value}
      onChange={(e) => {
        setTyped(e.target.value)
        const next = Number(e.target.value)
        if (e.target.value && next >= min && next <= max) onChange(next)
      }}
      onBlur={() => setTyped(null)}
      className="input-field"
    />
  )
}

export function SettingsPanel({
  settings,
  detected,
  onChange,
  open,
  onClose,
}: SettingsPanelProps) {
  const panelRef = useModal<HTMLElement>(open, onClose)

  if (!open) return null

  const update = <K extends keyof FormatSettings>(key: K, value: FormatSettings[K]) => {
    onChange({ ...settings, [key]: value, formatPreset: 'custom' })
  }

  const updateTitle = (key: keyof FormatSettings['titlePage'], value: string) => {
    onChange({
      ...settings,
      titlePage: { ...settings.titlePage, [key]: value },
    })
  }

  const handlePreset = (presetId: FormatPresetId) => {
    onChange(applyPreset(presetId, settings))
  }

  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        aria-label="Close settings"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-panel-title"
        className="relative h-full w-full max-w-md overflow-y-auto border-l border-zinc-800 bg-zinc-950 p-6 shadow-2xl"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 id="settings-panel-title" className="text-lg font-semibold text-white">
            Format Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="space-y-8">
          <section>
            <h3 className="mb-4 text-sm font-semibold text-amber-400">Format Preset</h3>
            <div className="grid gap-2">
              {FORMAT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePreset(preset.id)}
                  className={`rounded-lg border px-3 py-2.5 text-left transition ${
                    settings.formatPreset === preset.id
                      ? 'border-amber-500/50 bg-amber-500/10'
                      : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                  }`}
                >
                  <p className="text-sm font-medium text-zinc-200">{preset.label}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">{preset.description}</p>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-4 text-sm font-semibold text-amber-400">Title Page</h3>
            <div className="space-y-4">
              <Field label="Title">
                <input
                  type="text"
                  value={settings.titlePage.title}
                  onChange={(e) => updateTitle('title', e.target.value)}
                  placeholder={detected.title}
                  className="input-field"
                />
              </Field>
              <Field label="Subtitle">
                <input
                  type="text"
                  value={settings.titlePage.subtitle}
                  onChange={(e) => updateTitle('subtitle', e.target.value)}
                  placeholder={detected.subtitle}
                  className="input-field"
                />
              </Field>
              <Field label="Author">
                <input
                  type="text"
                  value={settings.titlePage.author}
                  onChange={(e) => updateTitle('author', e.target.value)}
                  placeholder={detected.author}
                  className="input-field"
                />
              </Field>
              <Field label="Contact Info (bottom right of title page)">
                <textarea
                  value={settings.titlePage.contact}
                  onChange={(e) => updateTitle('contact', e.target.value)}
                  rows={3}
                  className="input-field resize-none"
                  placeholder="Mailing address, phone, email, agent"
                />
              </Field>
              <Field label="Copyright (bottom left of title page)">
                <input
                  type="text"
                  value={settings.titlePage.copyright}
                  onChange={(e) => updateTitle('copyright', e.target.value)}
                  className="input-field"
                  placeholder="© 2026 Author Name"
                />
              </Field>
              <Field label="Synopsis (for submission package)">
                <textarea
                  value={settings.synopsis}
                  onChange={(e) => onChange({ ...settings, synopsis: e.target.value })}
                  rows={4}
                  className="input-field resize-none"
                  placeholder="Brief plot summary for agents and theatres"
                />
              </Field>
              <label className="flex items-center gap-3 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings.showTitlePage}
                  onChange={(e) => update('showTitlePage', e.target.checked)}
                  className="size-4 rounded border-zinc-600 bg-zinc-900 accent-amber-500"
                />
                Include title page
              </label>
              <label className="flex items-center gap-3 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings.showCastPage}
                  onChange={(e) => update('showCastPage', e.target.checked)}
                  className="size-4 rounded border-zinc-600 bg-zinc-900 accent-amber-500"
                />
                Include cast of characters page (Dramatists Guild)
              </label>
            </div>
          </section>

          <section>
            <h3 className="mb-4 text-sm font-semibold text-amber-400">Layout</h3>
            <div className="space-y-4">
              <Field label="Font Size (pt)">
                <NumberInput min={10} max={14} step={1} value={settings.fontSize} onChange={(v) => update('fontSize', v)} />
              </Field>
              <Field label="Character Indent (in)">
                <NumberInput min={2} max={5} step={0.5} value={settings.characterIndent} onChange={(v) => update('characterIndent', v)} />
              </Field>
              <Field label="Dialogue Indent (in)">
                <NumberInput min={1} max={4} step={0.5} value={settings.dialogueIndent} onChange={(v) => update('dialogueIndent', v)} />
              </Field>
              <Field label="Parenthetical Indent (in)">
                <NumberInput min={1} max={4} step={0.5} value={settings.parentheticalIndent} onChange={(v) => update('parentheticalIndent', v)} />
              </Field>
              <Field label="Stage Direction Indent (in)">
                <NumberInput min={1} max={4} step={0.5} value={settings.stageDirectionIndent} onChange={(v) => update('stageDirectionIndent', v)} />
              </Field>
              <Field label="Lines Per Page">
                <NumberInput min={40} max={60} step={1} value={settings.linesPerPage} onChange={(v) => update('linesPerPage', v)} />
              </Field>
              <Field label="Act / Scene Number Style">
                <select
                  value={settings.actSceneStyle}
                  onChange={(e) =>
                    update('actSceneStyle', e.target.value as FormatSettings['actSceneStyle'])
                  }
                  className="input-field"
                >
                  <option value="roman">Roman (I, II, III)</option>
                  <option value="arabic">Arabic (1, 2, 3)</option>
                  <option value="words">Words (ONE, TWO)</option>
                </select>
              </Field>
              <Field label="Stage Direction Style">
                <select
                  value={settings.stageDirectionStyle}
                  onChange={(e) =>
                    update(
                      'stageDirectionStyle',
                      e.target.value as FormatSettings['stageDirectionStyle'],
                    )
                  }
                  className="input-field"
                >
                  <option value="italic">Italic text</option>
                  <option value="parentheses">Wrapped in (parentheses)</option>
                  <option value="plain">Plain text</option>
                </select>
              </Field>
              <label className="flex items-center gap-3 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings.includePageNumbers}
                  onChange={(e) => update('includePageNumbers', e.target.checked)}
                  className="size-4 rounded border-zinc-600 bg-zinc-900 accent-amber-500"
                />
                Include page numbers
              </label>
              <label className="flex items-center gap-3 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={settings.doubleSpaceAfterCharacter}
                  onChange={(e) => update('doubleSpaceAfterCharacter', e.target.checked)}
                  className="size-4 rounded border-zinc-600 bg-zinc-900 accent-amber-500"
                />
                Double-space after character names
              </label>
            </div>
          </section>

          <section>
            <h3 className="mb-4 text-sm font-semibold text-amber-400">Page Margins (in)</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Left">
                <NumberInput min={1} max={2.5} step={0.25} value={settings.marginLeft} onChange={(v) => update('marginLeft', v)} />
              </Field>
              <Field label="Right">
                <NumberInput min={0.5} max={2} step={0.25} value={settings.marginRight} onChange={(v) => update('marginRight', v)} />
              </Field>
              <Field label="Top">
                <NumberInput min={0.75} max={2} step={0.25} value={settings.marginTop} onChange={(v) => update('marginTop', v)} />
              </Field>
              <Field label="Bottom">
                <NumberInput min={0.5} max={2} step={0.25} value={settings.marginBottom} onChange={(v) => update('marginBottom', v)} />
              </Field>
            </div>
          </section>
        </div>
      </aside>
    </div>
  )
}
