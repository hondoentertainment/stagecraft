import { memo } from 'react'
import type { FormattedScript } from '../lib/formatter'
import type { FormatSettings } from '../types/script'
import { PAGE_HEIGHT, PAGE_WIDTH, type LayoutPage, type LineKind, type TextRun } from '../lib/layout'

interface ScriptPagesProps {
  script: FormattedScript
}

/**
 * Draws the laid-out pages. Sizes are in em, where 1em is 12pt at full size, so the
 * whole sheet shrinks to fit narrow screens without changing any line break.
 */
export const ScriptPages = memo(function ScriptPages({ script }: ScriptPagesProps) {
  return (
    <div className="script-pages">
      <div className="script-pages-scale">
        {script.pages.map((page, i) => (
          <Page key={i} page={page} index={i} settings={script.settings} />
        ))}
      </div>
    </div>
  )
})

const LANDMARKS: Partial<Record<LineKind, number>> = { title: 2, 'cast-heading': 2, act: 3, scene: 4 }

function pageName(page: LayoutPage): string {
  if (page.kind === 'title') return 'Title page'
  if (page.kind === 'cast') return 'Cast page'
  return `Page ${page.number}`
}

interface PageProps {
  page: LayoutPage
  index: number
  settings: FormatSettings
}

function sameRun(a?: TextRun | null, b?: TextRun | null): boolean {
  if (!a || !b) return !a === !b
  return a.text === b.text && a.x === b.x && a.bold === b.bold && a.italic === b.italic
}

/** Each edit lays the script out again, but most pages come out the same and need no redraw. */
function samePage(a: PageProps, b: PageProps): boolean {
  return (
    a.settings === b.settings &&
    a.index === b.index &&
    a.page.number === b.page.number &&
    a.page.header?.left === b.page.header?.left &&
    a.page.lines.length === b.page.lines.length &&
    a.page.lines.every((line, i) => {
      const other = b.page.lines[i]
      return sameRun(line, other) && line?.kind === other?.kind && sameRun(line?.right, other?.right)
    })
  )
}

const Page = memo(function Page({ page, index, settings }: PageProps) {
  const { fontSize, marginTop, marginLeft, marginRight } = settings
  // Inside a page, 1em is the script's own font size.
  const em = (inches: number) => `${(inches * 72) / fontSize}em`
  const style = (run: TextRun, top: string) => ({
    left: em(run.x),
    top,
    fontWeight: run.bold ? 700 : undefined,
    fontStyle: run.italic ? 'italic' : undefined,
  })

  return (
    <section className={`sheet ${page.kind}-page`} aria-label={pageName(page)} data-page={index + 1}>
      <div
        className="sheet-text"
        style={{ fontSize: `${fontSize / 12}em`, width: em(PAGE_WIDTH), height: em(PAGE_HEIGHT) }}
      >
        {page.header && (
          <div className="page-header" style={{ top: em(0.5), left: em(marginLeft), right: em(marginRight) }}>
            <span className="page-title">{page.header.left}</span>
            <span className="page-num">{page.header.right}</span>
          </div>
        )}
        {page.lines.map((line, row) => {
          if (!line) return null
          const top = `calc(${em(marginTop)} + ${row}em)`
          const level = LANDMARKS[line.kind]
          return (
            <div key={row}>
              {line.text && (
                <div
                  className={`line ${line.kind}`}
                  style={style(line, top)}
                  role={level ? 'heading' : undefined}
                  aria-level={level}
                >
                  {line.text}
                </div>
              )}
              {line.right && (
                <div className={`line ${line.kind}`} style={style(line.right, top)}>
                  {line.right.text}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}, samePage)
