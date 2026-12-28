import { useEffect, useState } from 'react'

export function ExportMenu({
  copied,
  exporting,
  onCopy,
  onTxt,
  onDocx,
  onPdf,
  onFountain,
  onFdx,
  onSubmission,
  onPrint,
}: {
  copied: boolean
  exporting: string | null
  onCopy: () => void
  onTxt: () => void
  onDocx: () => void
  onPdf: () => void
  onFountain: () => void
  onFdx: () => void
  onSubmission: () => void
  onPrint: () => void
}) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <div className="relative flex items-center gap-2">
      <button
        type="button"
        onClick={onCopy}
        className="btn-secondary hidden min-[480px]:inline-flex"
        title="Copy formatted text (Ctrl+Shift+C)"
      >
        {copied ? 'Copied!' : 'Copy'}
      </button>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="btn-secondary"
      >
        Export {exporting ? '…' : '▾'}
      </button>
      <button type="button" onClick={onPrint} className="btn-primary hidden md:inline-flex" title="Print (Ctrl+P)">
        Print
      </button>

      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40"
            aria-label="Close export menu"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 top-full z-50 mt-1 w-48 rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
          >
            <ExportItem
              label=".txt"
              onClick={() => { onTxt(); setOpen(false) }}
            />
            <ExportItem
              label=".docx"
              loading={exporting === 'docx'}
              onClick={() => { onDocx(); setOpen(false) }}
            />
            <ExportItem
              label=".pdf"
              loading={exporting === 'pdf'}
              onClick={() => { onPdf(); setOpen(false) }}
            />
            <ExportItem
              label=".fountain"
              loading={exporting === 'fountain'}
              onClick={() => { onFountain(); setOpen(false) }}
            />
            <ExportItem
              label=".fdx"
              loading={exporting === 'fdx'}
              onClick={() => { onFdx(); setOpen(false) }}
            />
            <hr className="my-1 border-zinc-800" />
            <ExportItem
              label="Submission ZIP"
              loading={exporting === 'zip'}
              onClick={() => { onSubmission(); setOpen(false) }}
            />
          </div>
        </>
      )}
    </div>
  )
}

function ExportItem({
  label,
  onClick,
  loading,
}: {
  label: string
  onClick: () => void
  loading?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={loading}
      className="flex w-full px-4 py-2 text-left text-sm text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
    >
      {loading ? 'Exporting…' : label}
    </button>
  )
}
