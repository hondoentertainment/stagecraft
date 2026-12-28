/** Selects a line and scrolls to it, allowing for long lines that wrap. */
export function selectLine(textarea: HTMLTextAreaElement, lineNumber: number): void {
  const lines = textarea.value.split('\n')
  const start = lines.slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0)
  textarea.focus({ preventScroll: true })
  textarea.setSelectionRange(start, start + (lines[lineNumber - 1]?.length ?? 0))

  const mirror = textarea.cloneNode() as HTMLTextAreaElement
  mirror.style.cssText = `position:absolute;visibility:hidden;height:0;min-height:0;flex:none;width:${textarea.clientWidth}px`
  mirror.value = textarea.value.slice(0, start)
  textarea.parentElement!.append(mirror)
  const offset = mirror.scrollHeight
  mirror.remove()
  textarea.scrollTop = Math.max(0, offset - textarea.clientHeight / 3)
  textarea.scrollIntoView({ block: 'nearest' })
}
