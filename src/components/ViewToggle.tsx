export type View = 'split' | 'editor' | 'preview'

export function ViewToggle({
  view,
  onChange,
}: {
  view: View
  onChange: (v: View) => void
}) {
  const options: { id: View; label: string }[] = [
    { id: 'split', label: 'Split' },
    { id: 'editor', label: 'Edit' },
    { id: 'preview', label: 'Preview' },
  ]

  return (
    <div
      className="flex rounded-lg bg-zinc-900 p-1"
      role="tablist"
      aria-label="Editor view"
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="tab"
          aria-selected={view === opt.id}
          onClick={() => onChange(opt.id)}
          className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition sm:px-3 ${
            view === opt.id
              ? 'bg-zinc-700 text-white'
              : 'text-zinc-500 hover:text-zinc-300'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
