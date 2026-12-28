export function FormattingGuide() {
  return (
    <div className="space-y-4 text-xs leading-relaxed text-zinc-400">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
        Formatting Guide
      </h3>
      <div className="space-y-3">
        <GuideItem title="Upload" example=".txt, .docx, .fountain">
          Upload or drag a script file into the editor to convert automatically.
        </GuideItem>
        <GuideItem title="Character names" example="MARCUS">
          Use ALL CAPS on their own line before dialogue, or write MARCUS: Hello.
        </GuideItem>
        <GuideItem title="Modifiers" example="VOICE (V.O.)">
          V.O., O.S., CONT'D, and similar extensions are supported.
        </GuideItem>
        <GuideItem title="Parentheticals" example="(quietly)">
          Wrap actor direction in parentheses on its own line.
        </GuideItem>
        <GuideItem title="Act & Scene" example="ACT 1 / SCENE 2">
          Mark structural breaks — combined or separate lines work.
        </GuideItem>
        <GuideItem title="Stage directions" example="(MARCUS exits.)">
          Dramatists Guild format uses parenthetical action lines at 1.5&quot;.
        </GuideItem>
        <GuideItem title="Lyrics" example='SONG: "Title" / ~lyric line'>
          DG musical format: ALL CAPS lyrics with one indent.
        </GuideItem>
        <GuideItem title="Speaking together" example="ANNA ^">
          Add ^ after the second name to set two speeches side by side.
        </GuideItem>
        <GuideItem title="Cast page" example="CHARACTERS / MARCUS, 30s, a driver">
          List characters before Act 1, or fill in the Cast tab. Speaking roles are added for you.
        </GuideItem>
        <GuideItem title="Transitions" example="FADE OUT.">
          Standard transitions are set to the right margin automatically.
        </GuideItem>
        <GuideItem title="Shortcuts" example="Ctrl+S / Ctrl+P / Ctrl+Shift+C">
          Save the project, print, or copy the formatted text.
        </GuideItem>
      </div>
    </div>
  )
}

function GuideItem({
  title,
  example,
  children,
}: {
  title: string
  example: string
  children: React.ReactNode
}) {
  return (
    <div>
      <p className="font-medium text-zinc-300">{title}</p>
      <code className="mt-0.5 block font-[family-name:var(--font-script)] text-amber-500/90">
        {example}
      </code>
      <p className="mt-1">{children}</p>
    </div>
  )
}
