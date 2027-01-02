import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useModal } from '../hooks/useModal'
import { useStableHandler } from '../hooks/useStableHandler'
import { useVoices } from '../hooks/useVoices'
import { useWakeLock } from '../hooks/useWakeLock'
import type { FormattedScript } from '../lib/formatter'
import { speak, speechEngine } from '../lib/speak'
import { loadReadPreferences, saveReadPreferences, type ReadPreferences } from '../lib/storage'
import {
  buildReading,
  firstWords,
  formatDuration,
  piecesAtRate, stepAtLine,
  stepsToPerform,
  type ReadStep,
} from '../lib/tableRead'
import { NARRATOR, castVoices } from '../lib/voices'

interface TableReadProps {
  script: FormattedScript
  /** Where the cursor was in the editor, so a reading can pick up at the line just changed. */
  startLine: number
  onEditLine: (lineNumber: number) => void
  onClose: () => void
}

const RATES = [0.75, 0.9, 1, 1.15, 1.3, 1.5, 2]

export function TableRead({ script, startLine, onEditLine, onClose }: TableReadProps) {
  const reading = useMemo(() => buildReading(script), [script])
  const { steps, scenes, speakers } = reading
  const voices = useVoices()
  const [preferences, setPreferences] = useState(loadReadPreferences)
  const { rate, directions, wait, cuesOnly } = preferences
  const [myPart, setMyPart] = useState('')
  const [at, setAt] = useState(() => stepAtLine(steps, startLine))
  const [playing, setPlaying] = useState(false)
  const [stalled, setStalled] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [hint, setHint] = useState<{ step: number; level: 1 | 2 } | null>(null)
  const stopSample = useRef<(() => void) | null>(null)

  const close = useStableHandler(onClose)
  const panelRef = useModal<HTMLDivElement>(true, close)

  const cast = useMemo(
    () => castVoices(speakers, script.castMembers, voices, preferences.voices),
    [speakers, script.castMembers, voices, preferences.voices],
  )
  const order = useMemo(
    () => stepsToPerform(steps, { directions, myPart, cuesOnly }),
    [steps, directions, myPart, cuesOnly],
  )
  const current = order.find((i) => i >= at) ?? -1
  const step = steps[current] as ReadStep | undefined
  const isMine = step !== undefined && myPart !== '' && step.speaker === myPart
  const waiting = playing && isMine && wait
  const silent = stalled || cast.size === 0

  const change = (patch: Partial<ReadPreferences>) => {
    const next = { ...preferences, ...patch }
    setPreferences(next)
    saveReadPreferences(next)
  }

  const advance = useStableHandler(() => {
    const next = order.find((i) => i > current)
    setAt(next ?? steps.length)
    if (next === undefined) setPlaying(false)
  })

  // Performs the current step. Pausing, moving or changing the voice stops it, and it starts over.
  useEffect(() => {
    if (!playing || !step || waiting) return
    const voice = cast.get(step.speaker || NARRATOR) ?? cast.get(NARRATOR)
    const engine = speechEngine()
    if (isMine || silent || !voice || !engine || !step.spoken.length) {
      const timer = setTimeout(advance, (step.seconds * 1000 * (isMine ? 1.3 : 1)) / rate)
      return () => clearTimeout(timer)
    }
    return speak(engine, piecesAtRate(step.spoken, rate), { voice, rate, onDone: advance, onFail: () => setStalled(true) })
  }, [playing, step, waiting, isMine, silent, cast, rate, advance])

  useWakeLock(playing)
  useEffect(() => () => stopSample.current?.(), [])

  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    listRef.current
      ?.querySelector('[aria-current="step"]')
      ?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
  }, [current])

  const playOrPause = () => {
    stopSample.current?.()
    if (waiting) return advance()
    // At once, because iPhones only allow the first words from inside the tap.
    flushSync(() => {
      if (current === -1) setAt(0)
      setPlaying(current === -1 || !playing)
    })
  }
  const back = () => setAt(order.findLast((i) => i < (current === -1 ? steps.length : current)) ?? 0)
  const forward = () => {
    if (current !== -1) advance()
  }
  const jump = useStableHandler((index: number) => setAt(index))

  const onKey = useStableHandler((event: KeyboardEvent) => {
    const target = event.target as HTMLElement
    if (event.ctrlKey || event.metaKey || event.altKey || target.closest('select, input')) return
    if (event.key === 'ArrowRight') forward()
    else if (event.key === 'ArrowLeft') back()
    else if (event.key === ' ' && !target.closest('button')) playOrPause()
    else return
    event.preventDefault()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onKey])

  const hearSample = (name: string) => {
    const engine = speechEngine()
    const voice = cast.get(name)
    if (!engine || !voice) return
    // Stops the line being read now, or stopping it later would stop the sample too.
    flushSync(() => setPlaying(false))
    stopSample.current?.()
    const line = steps.find((s) => s.speaker === (name === NARRATOR ? '' : name) && s.spoken.length)
    stopSample.current = speak(engine, piecesAtRate([line?.spoken[0] ?? 'Hello.'], rate), {
      voice,
      rate,
      onDone: () => {},
      onFail: () => setStalled(true),
    })
  }

  const scene = scenes.findLastIndex((s) => s.start <= (current === -1 ? 0 : current))
  const place = order.indexOf(current) + 1
  const mainLabel = waiting ? 'I said it' : playing ? 'Pause' : current === -1 ? 'Play again' : 'Play'

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="table-read-title"
      className="no-print fixed inset-0 z-50 flex flex-col bg-zinc-950"
    >
      <div className="border-b border-zinc-800 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="table-read-title" className="text-lg font-semibold text-white">
              Table read
            </h2>
            <p className="truncate text-xs text-zinc-400">
              {script.titlePage.title} · about {formatDuration(reading.seconds)} aloud
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
        </div>
        <div className="mx-auto mt-3 flex max-w-4xl flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-32 text-xs text-zinc-400">
            Scene
            <select
              className="input-field mt-1"
              value={scene}
              onChange={(e) => setAt(scenes[Number(e.target.value)].start)}
            >
              {scenes.map((s, i) => (
                <option key={s.start} value={i}>
                  {s.label} ({formatDuration(s.seconds)})
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 flex-1 basis-32 text-xs text-zinc-400">
            My part
            <select className="input-field mt-1" value={myPart} onChange={(e) => setMyPart(e.target.value)}>
              <option value="">None, just listen</option>
              {speakers.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-expanded={optionsOpen}
            onClick={() => setOptionsOpen(!optionsOpen)}
            className="btn-secondary"
          >
            Voices &amp; options
          </button>
        </div>
      </div>

      {optionsOpen && (
        <div className="max-h-[45vh] overflow-y-auto border-b border-zinc-800 bg-zinc-900/60 px-4 py-4 sm:px-6">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                Speed
                <select
                  className="input-field !w-auto"
                  value={rate}
                  onChange={(e) => change({ rate: Number(e.target.value) })}
                >
                  {RATES.map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
              </label>
              <Check label="Read stage directions" on={directions} set={(v) => change({ directions: v })} />
              {myPart && (
                <>
                  <Check label="Wait for me at my lines" on={wait} set={(v) => change({ wait: v })} />
                  <Check label="Only my lines and cues" on={cuesOnly} set={(v) => change({ cuesOnly: v })} />
                </>
              )}
            </div>
            {voices.some((v) => !v.localService) && (
              <p className="text-xs text-zinc-400">
                Voices marked online send the lines they read to the browser’s maker. The others stay on this device.
              </p>
            )}
            {cast.size > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {[NARRATOR, ...speakers].map((name) => {
                  const label = name === NARRATOR ? 'Narrator' : name
                  return (
                    <div key={name} className="flex items-end gap-2">
                      <label className="min-w-0 flex-1 text-xs text-zinc-400">
                        {label}
                        <select
                          aria-label={`Voice for ${label}`}
                          className="input-field mt-1"
                          value={cast.get(name)?.voice.voiceURI}
                          onChange={(e) =>
                            change({ voices: { ...preferences.voices, [name]: e.target.value } })
                          }
                        >
                          {voices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.localService ? v.name : `${v.name} (online)`}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="btn-secondary"
                        aria-label={`Hear ${label}`}
                        onClick={() => hearSample(name)}
                      >
                        Hear
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {silent && steps.length > 0 && (
        <p role="status" className="border-b border-zinc-800 px-4 py-2 text-center text-sm text-amber-400">
          {stalled
            ? 'The voice stopped responding, so lines move on in silence at speaking pace.'
            : 'This browser has no voices to read with, so lines move on in silence at speaking pace.'}{' '}
          {stalled && (
            <button type="button" className="font-semibold underline" onClick={() => setStalled(false)}>
              Try the voice again
            </button>
          )}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6" tabIndex={0} role="region" aria-label="Lines">
        {steps.length === 0 ? (
          <p className="mt-16 text-center text-zinc-400">Nothing to read yet. Write a line, then come back.</p>
        ) : (
          <ol ref={listRef} className="mx-auto max-w-2xl space-y-1 py-[20vh] font-[family-name:var(--font-script)]">
            {steps.map((s, i) => {
              const mine = myPart !== '' && s.speaker === myPart
              const level = hint?.step === i ? hint.level : 0
              const hidden = mine && level < 2 && (current === -1 ? false : i >= current)
              return (
                <Line
                  key={i}
                  index={i}
                  step={s}
                  current={i === current}
                  mine={mine}
                  hidden={hidden}
                  hint={level === 1}
                  onJump={jump}
                />
              )
            })}
          </ol>
        )}
      </div>

      {steps.length > 0 && (
        <div className="safe-bottom border-t border-zinc-800 px-4 py-3 sm:px-6">
          {isMine && step && (
            <div className="mx-auto mb-3 flex max-w-4xl items-center justify-center gap-3 text-sm text-amber-400">
              <span role="status">Your line, {myPart}</span>
              <button
                type="button"
                className="btn-secondary"
                disabled={hint?.step === current && hint.level === 2}
                onClick={() => setHint({ step: current, level: hint?.step === current ? 2 : 1 })}
              >
                {hint?.step === current ? 'Show the line' : 'Hint'}
              </button>
            </div>
          )}
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-2">
            <button type="button" className="btn-secondary" onClick={back} aria-label="Previous line">
              Back
            </button>
            <button type="button" className="btn-primary min-w-28" onClick={playOrPause}>
              {mainLabel}
            </button>
            <button type="button" className="btn-secondary" onClick={forward} aria-label="Next line">
              Next
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!step}
              aria-label="Edit line"
              title="Go to this line in the editor"
              onClick={() => step && onEditLine(step.lineNumber)}
            >
              Edit
            </button>
            <span className="hidden text-xs tabular-nums text-zinc-400 sm:inline">
              {current === -1 ? 'Finished' : `${place} of ${order.length}`}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

function Check({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-300">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="size-4 accent-amber-500" />
      {label}
    </label>
  )
}

interface LineProps {
  index: number
  step: ReadStep
  current: boolean
  mine: boolean
  hidden: boolean
  hint: boolean
  onJump: (index: number) => void
}

/** Memoized, because a full-length play has well over a thousand of these. */
const Line = memo(function Line({ index, step, current, mine, hidden, hint, onJump }: LineProps) {
  const tone = current ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'
  const look = {
    speech: '',
    lyrics: 'font-bold',
    direction: 'italic',
    heading: 'text-center font-bold',
  }[step.kind]
  return (
    <li
      aria-current={current ? 'step' : undefined}
      onClick={() => onJump(index)}
      className={`table-read-line cursor-pointer whitespace-pre-line rounded-lg px-4 py-2 leading-relaxed ${tone} ${look}`}
    >
      {step.speaker && (
        <div className={`text-sm font-bold ${mine ? 'text-amber-400' : current ? 'text-zinc-200' : ''}`}>
          {step.speaker}
        </div>
      )}
      {hidden ? (
        <span className="text-amber-400/90">{hint ? firstWords(step) : '(your line)'}</span>
      ) : (
        step.parts.map((part, i) =>
          part.kind === 'aside' ? (
            <div key={i} className="text-sm italic">
              ({part.text})
            </div>
          ) : (
            <div key={i}>{part.text}</div>
          ),
        )
      )}
    </li>
  )
})
