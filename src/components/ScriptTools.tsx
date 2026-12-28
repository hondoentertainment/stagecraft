import type { CastMetadata, ScriptElementType, TypeOverrides } from '../types/script'
import type { FormattedScript } from '../lib/formatter'
import { CastPanel } from './CastPanel'
import { FormattingGuide } from './FormattingGuide'
import { ReportsPanel } from './ReportsPanel'
import { ScriptOutline } from './ScriptOutline'
import type { ToolTab } from './toolTabs'

interface ScriptToolsProps {
  tab: ToolTab
  script: FormattedScript
  typeOverrides: TypeOverrides
  castMetadata: CastMetadata
  onTypeOverride: (lineNumber: number, type: ScriptElementType | null) => void
  onCastChange: (metadata: CastMetadata) => void
  onLineClick: (lineNumber: number) => void
}

export function ScriptTools({
  tab,
  script,
  typeOverrides,
  castMetadata,
  onTypeOverride,
  onCastChange,
  onLineClick,
}: ScriptToolsProps) {
  switch (tab) {
    case 'outline':
      return (
        <ScriptOutline
          script={script}
          typeOverrides={typeOverrides}
          onTypeOverride={onTypeOverride}
          onLineClick={onLineClick}
        />
      )
    case 'cast':
      return <CastPanel members={script.castMembers} castMetadata={castMetadata} onChange={onCastChange} />
    case 'reports':
      return <ReportsPanel script={script} />
    case 'tips':
      return <FormattingGuide />
  }
}
