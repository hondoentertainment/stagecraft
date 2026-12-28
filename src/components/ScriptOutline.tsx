import { memo, useState } from 'react'
import { useStableHandler } from '../hooks/useStableHandler'
import type { ScriptElementType, TypeOverrides } from '../types/script'
import type { FormattedScript } from '../lib/formatter'
import { ALL_ELEMENT_TYPES, getElementLabel } from '../lib/parser'

interface ScriptOutlineProps {
  script: FormattedScript
  typeOverrides: TypeOverrides
  onTypeOverride: (lineNumber: number, type: ScriptElementType | null) => void
  onLineClick: (lineNumber: number) => void
}

const TYPE_COLORS: Record<string, string> = {
  act: 'bg-violet-500/20 text-violet-300',
  scene: 'bg-blue-500/20 text-blue-300',
  character: 'bg-amber-500/20 text-amber-300',
  dialogue: 'bg-emerald-500/20 text-emerald-300',
  stage_direction: 'bg-zinc-500/20 text-zinc-300',
  parenthetical: 'bg-pink-500/20 text-pink-300',
  transition: 'bg-orange-500/20 text-orange-300',
  setting: 'bg-cyan-500/20 text-cyan-300',
  lyrics: 'bg-purple-500/20 text-purple-300',
  song_heading: 'bg-indigo-500/20 text-indigo-300',
}

export function ScriptOutline({
  script,
  typeOverrides,
  onTypeOverride,
  onLineClick,
}: ScriptOutlineProps) {
  // Rows skip redrawing when their line is unchanged, so their handlers must stay the same.
  const typeOverrideHandler = useStableHandler(onTypeOverride)
  const lineClickHandler = useStableHandler(onLineClick)

  const visible = script.elements.filter((e) => e.type !== 'blank')

  return (
    <div className="flex h-full flex-col">
      {script.warnings.length > 0 && (
        <div className="mb-4 space-y-2">
          {script.warnings.map((warning) => (
            <button
              key={warning.id}
              type="button"
              onClick={() => warning.lineNumber && onLineClick(warning.lineNumber)}
              className="block w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-200 transition hover:bg-amber-500/20"
            >
              <span>{warning.message}</span>
              {warning.fix && (
                <span className="mt-1 block text-amber-400/80">Fix: {warning.fix}</span>
              )}
              {warning.lineNumber && (
                <span className="mt-0.5 block text-amber-600">Line {warning.lineNumber}</span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Parsed Structure
        </h3>
        <span className="text-xs text-zinc-600">
          {visible.length} elements · {script.pageCount} pg · ~{script.estimatedRuntimeMinutes}m
        </span>
      </div>

      <ul className="flex-1 space-y-1 overflow-y-auto pr-1">
        {visible.length === 0 && (
          <li className="rounded-lg border border-dashed border-zinc-800 px-4 py-8 text-center">
            <p className="text-sm text-zinc-500">No script content yet</p>
            <p className="mt-1 text-xs text-zinc-600">
              Paste or upload a script to see its structure here.
            </p>
          </li>
        )}
        {visible.map((el, i) => (
          <OutlineRow
            key={i}
            type={el.type}
            text={el.text}
            lineNumber={el.lineNumber}
            isOverridden={typeOverrides[el.lineNumber] !== undefined}
            onTypeOverride={typeOverrideHandler}
            onLineClick={lineClickHandler}
          />
        ))}
      </ul>
    </div>
  )
}

interface OutlineRowProps {
  type: ScriptElementType
  text: string
  lineNumber: number
  isOverridden: boolean
  onTypeOverride: ScriptOutlineProps['onTypeOverride']
  onLineClick: ScriptOutlineProps['onLineClick']
}

const OutlineRow = memo(function OutlineRow({
  type,
  text,
  lineNumber,
  isOverridden,
  onTypeOverride,
  onLineClick,
}: OutlineRowProps) {
  // A full play has thousands of rows, so each list of types is built only when reached for.
  const [listed, setListed] = useState(false)
  const showTypes = () => setListed(true)

  return (
    <li
      className="group flex items-start gap-2 rounded-md px-2 py-1.5 text-xs [contain-intrinsic-size:auto_30px] [content-visibility:auto] hover:bg-zinc-800/50"
    >
      <select
        value={type}
        aria-label={`Type of line ${lineNumber}`}
        onPointerEnter={showTypes}
        onPointerDown={showTypes}
        onFocus={showTypes}
        onChange={(e) =>
          onTypeOverride(
            lineNumber,
            e.target.value === 'auto' ? null : (e.target.value as ScriptElementType),
          )
        }
        className={`shrink-0 rounded px-1 py-0.5 text-[10px] font-medium outline-none ${TYPE_COLORS[type] ?? 'bg-zinc-700 text-zinc-300'} ${isOverridden ? 'ring-1 ring-amber-500/50' : ''}`}
        title="Override element type"
      >
        {isOverridden && (
          <option value="auto" className="bg-zinc-900 text-zinc-200">
            Detect automatically
          </option>
        )}
        {(listed ? ALL_ELEMENT_TYPES.filter((t) => t !== 'blank') : [type]).map((t) => (
          <option key={t} value={t} className="bg-zinc-900 text-zinc-200">
            {getElementLabel(t)}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => onLineClick(lineNumber)}
        className="min-w-0 flex-1 truncate text-left text-zinc-400 transition hover:text-zinc-200"
        title={`Jump to line ${lineNumber}`}
      >
        {text || '(empty)'}
      </button>
      <button
        type="button"
        onClick={() => onLineClick(lineNumber)}
        aria-label={`Go to line ${lineNumber}`}
        className="shrink-0 text-zinc-500 transition hover:text-amber-400"
      >
        L{lineNumber}
      </button>
    </li>
  )
})
