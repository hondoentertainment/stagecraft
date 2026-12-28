import type {
  CastMember,
  CastMetadata,
  FormatSettings,
  ScriptElement,
  ScriptWarning,
  TitlePageInfo,
  TypeOverrides,
} from '../types/script'
import { DEFAULT_SETTINGS } from '../types/script'
import { collectListedCast, mergeCastWithDetected } from './castPage'
import { flowBlocks, layoutPages, linesToText, type LayoutPage, type PageLine } from './layout'
import { collectCharacterNames, mergeDialogueLines, parseScript } from './parser'
import { collectWarnings } from './warnings'

const FRONT_MATTER = new Set(['title', 'subtitle', 'author', 'cast_heading', 'cast_entry'])

/** A script after parsing, title lookup and layout. Every view and export starts here. */
export interface FormattedScript {
  settings: FormatSettings
  /** Settings values first, then whatever the script itself says. */
  titlePage: TitlePageInfo
  elements: ScriptElement[]
  body: ScriptElement[]
  characterNames: string[]
  castMembers: CastMember[]
  pages: LayoutPage[]
  plainText: string
  warnings: ScriptWarning[]
  pageCount: number
  estimatedRuntimeMinutes: number
}

function resolveTitlePage(elements: ScriptElement[], settings: FormatSettings): TitlePageInfo {
  const find = (type: ScriptElement['type']) => elements.find((e) => e.type === type)?.text ?? ''
  const { titlePage } = settings
  return {
    ...titlePage,
    title: titlePage.title.trim() || find('title') || 'Untitled Play',
    subtitle: titlePage.subtitle.trim() || find('subtitle'),
    author: titlePage.author.trim() || find('author'),
  }
}

function toPlainText(
  pages: LayoutPage[],
  body: ScriptElement[],
  settings: FormatSettings,
  characterNames: string[],
): string {
  const lines: PageLine[] = pages
    .filter((page) => page.kind !== 'script')
    .flatMap((page) => [...page.lines, null, null])
  for (const block of flowBlocks(body, settings, characterNames)) {
    if (lines.length) lines.push(...Array<null>(block.gap).fill(null))
    lines.push(...block.head, ...block.body)
  }
  return linesToText(lines, settings).join('\n').replace(/^\n+/, '').trimEnd() + '\n'
}

export function formatScript(
  raw: string,
  settings: FormatSettings = DEFAULT_SETTINGS,
  typeOverrides: TypeOverrides = {},
  castMetadata: CastMetadata = {},
): FormattedScript {
  const elements = mergeDialogueLines(parseScript(raw, typeOverrides))
  const titlePage = resolveTitlePage(elements, settings)
  const body = elements.filter((e) => !FRONT_MATTER.has(e.type))
  const characterNames = collectCharacterNames(elements)
  const castMembers = mergeCastWithDetected(characterNames, castMetadata, collectListedCast(elements))
  const pages = layoutPages({ titlePage, castMembers, body, characterNames, settings })

  return {
    settings,
    titlePage,
    elements,
    body,
    characterNames,
    castMembers,
    pages,
    plainText: toPlainText(pages, body, settings, characterNames),
    warnings: collectWarnings(elements),
    pageCount: pages.length,
    // The usual rule of thumb: a manuscript page plays for about a minute.
    estimatedRuntimeMinutes: Math.max(1, pages.filter((p) => p.kind === 'script').length),
  }
}
