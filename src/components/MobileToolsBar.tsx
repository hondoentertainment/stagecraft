import { useModal } from '../hooks/useModal'
import { TOOL_TABS, type ToolTab } from './toolTabs'

export function MobileToolsBar({
  activeTab,
  onTabChange,
  open,
  onOpenChange,
  children,
}: {
  activeTab: ToolTab
  onTabChange: (tab: ToolTab) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}) {
  const sheetRef = useModal<HTMLDivElement>(open, () => onOpenChange(false))

  return (
    <div className="no-print lg:hidden">
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex border-t border-zinc-800 bg-zinc-950/95 backdrop-blur-md"
        aria-label="Script tools"
      >
        {TOOL_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              onTabChange(tab.id)
              onOpenChange(true)
            }}
            aria-current={open && activeTab === tab.id ? 'page' : undefined}
            className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
              open && activeTab === tab.id
                ? 'text-amber-400'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/50"
            aria-label="Close script tools"
            onClick={() => onOpenChange(false)}
          />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${TOOL_TABS.find((t) => t.id === activeTab)?.label ?? 'Script'} panel`}
            className="safe-bottom fixed inset-x-0 bottom-[52px] z-50 flex max-h-[60vh] flex-col rounded-t-2xl border border-b-0 border-zinc-800 bg-zinc-950 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <h2 className="text-sm font-semibold text-white">
                {TOOL_TABS.find((t) => t.id === activeTab)?.label}
              </h2>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-lg px-3 py-1.5 text-sm text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{children}</div>
          </div>
        </>
      )}
    </div>
  )
}
