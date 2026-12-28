export interface NoticeMessage {
  tone: 'info' | 'error'
  text: string
  action?: { label: string; run: () => void }
}

export function Notice({ notice, onDismiss }: { notice: NoticeMessage | null; onDismiss: () => void }) {
  return (
    <div
      className="no-print pointer-events-none fixed inset-x-0 bottom-16 z-[60] flex justify-center px-4 lg:bottom-6"
      role="status"
      aria-live="polite"
    >
      {notice && (
        <div
          className={`pointer-events-auto flex max-w-xl items-center gap-4 rounded-lg border bg-zinc-900 px-4 py-3 text-sm shadow-2xl ${
            notice.tone === 'error' ? 'border-red-500/60 text-red-100' : 'border-zinc-600 text-zinc-100'
          }`}
        >
          <span>{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              onClick={notice.action.run}
              className="shrink-0 font-semibold text-amber-400 hover:underline"
            >
              {notice.action.label}
            </button>
          )}
          <button type="button" onClick={onDismiss} className="shrink-0 text-zinc-400 hover:text-white">
            Dismiss
          </button>
        </div>
      )}
    </div>
  )
}
