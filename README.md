# Stagecraft

Professional playwright script formatter. Paste a raw script and get industry-standard layout — character cues, dialogue indents, stage directions, act/scene headings, pagination, and a title page.

**Production:** [stagecraft-kappa.vercel.app](https://stagecraft-kappa.vercel.app)  
**Repository:** [github.com/hondoentertainment/stagecraft](https://github.com/hondoentertainment/stagecraft)

## Demo

1. Open the production URL — sample script loads with Dramatists Guild formatting.
2. Paste or upload `.txt`, `.docx`, `.fountain`, `.fdx`, or `.md`.
3. Use **Export** for PDF, DOCX, Fountain, FDX, or a submission ZIP.
4. Click **Outline** warnings to jump to lines that need fixes.

## Features

- **Smart parsing** — Characters, dialogue, parentheticals, stage directions, transitions, lyrics, V.O./O.S./CONT'D modifiers
- **Live preview** — Real pages with page numbers and Courier type. The preview, PDF, print view and text export share one layout, so they break lines and pages in the same places
- **Page breaks** — Speeches that cross a page get `(MORE)` and `(CONT'D)`; names and headings are never left alone at the foot of a page
- **Title page** — Configurable title, subtitle, author, contact, and synopsis
- **Dramatists Guild preset (default)** — Courier 12pt, 1.5" binding margin, parenthetical stage directions, cast page, ALL CAPS lyrics
- **Table read** — Hear the play performed by your browser's own voices, a different one for each character, with the line being read highlighted. Fix a line and pick up where you were
- **Rehearsal** — Choose your part and it plays everyone else, hides your lines, waits for you, and prompts when you are stuck
- **Format presets** — Dramatists Guild, US stage, UK stage, one-act, and musical templates
- **Type overrides** — Correct parser mistakes from the structure outline; corrections stay with their line as you edit
- **Import** — `.txt`, `.docx`, `.fountain`, `.fdx`, `.md` with Fountain-aware parsing. Word scripts are read by empty lines, indents and italics. Importing can be undone
- **Export** — `.txt`, `.docx`, `.pdf`, `.fountain`, `.fdx`, submission ZIP, print/PDF
- **Cast page** — Rich cast metadata (age, gender, description) merged with the script's own character list and everyone who speaks; included in PDF, DOCX, and submission ZIP
- **Script warnings** — Likely misspelled character names, dialogue without a cue, cues without dialogue, missing settings; click to jump to the line
- **Dual dialogue** — Side-by-side columns in the preview and every export
- **Share links** — Copy a link that holds the whole script and its settings. Opening one keeps your own draft in Projects
- **Reports** — Cast list, scene breakdown, page count, runtime estimate
- **Projects** — Save and reopen scripts, with autosave. Everything stays in this browser, so use **Projects → Download backup** to keep a copy
- **PWA** — Installable app with works offline after the first visit, exports included
- **Keyboard shortcuts** — `Ctrl+S` save project, `Ctrl+P` print, `Ctrl+Shift+C` copy formatted text
- **CI** — GitHub Actions runs lint, unit tests, build, and Playwright E2E on every push

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Script Format Tips

| Element | Example |
|---------|---------|
| Character | `MARCUS` (ALL CAPS, own line) or `MARCUS: Hello.` |
| Modifier | `VOICE (V.O.)` or `MARCUS (CONT'D)` |
| Dialogue | Lines following a character name |
| Parenthetical | `(looking up)` |
| Act / Scene | `ACT 1` or `Act 1 Scene 2` |
| Stage direction | `(MARCUS exits.)` — parenthetical, 1.5" indent |
| Speaking together | `ANNA ^` for the second speaker |
| Cast list | `CHARACTERS`, then `MARCUS, 30s, a driver` before Act 1 |
| Song | `SONG: "Title"` then `~lyric line` |
| Transition | `FADE OUT.` |

## Commands

```bash
npm run dev       # Start dev server
npm run build     # Production build
npm run preview   # Preview production build
npm run test      # Unit tests (Vitest)
npm run test:e2e  # End-to-end tests (Playwright)
npm run lint      # ESLint
```

## How it fits together

| Step | File |
|------|------|
| Script text → typed elements | `src/lib/parser.ts` |
| Elements → positioned lines and pages | `src/lib/layout.ts` |
| Everything a view or export needs | `formatScript` in `src/lib/formatter.ts` |
| Draw the pages | `src/components/ScriptPages.tsx` (screen, print), `src/lib/pdfExport.ts` |
| What a table read says, and who says it | `src/lib/tableRead.ts`, `src/lib/voices.ts`, `src/lib/speak.ts` |
| Editable formats | `docxExport.ts`, `fountainExport.ts`, `fdxExport.ts` |

Word paginates its own files, so page breaks there can differ slightly from the PDF.

The PDF uses the built-in Courier font, which covers Western European letters. Other letters
are swapped for the closest plain one or `?`, with a notice. Print → Save as PDF keeps more of them.

Table read voices come from the browser and device, so they differ between computers.
On-device voices are used unless there are none; ones marked online send the text to the browser's
maker to be spoken. Voices are labelled only by name, so matching
them to a character's gender is a best guess; any of them can be changed under **Voices & options**.

## Submission Package

Use **Export → Submission ZIP** to download a package containing:

- Formatted script (PDF + plain text)
- Cast of characters
- Scene breakdown
- Synopsis (if provided in Settings)
