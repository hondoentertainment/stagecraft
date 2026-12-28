export type ToolTab = 'outline' | 'cast' | 'reports' | 'tips'

export const TOOL_TABS: { id: ToolTab; label: string }[] = [
  { id: 'outline', label: 'Outline' },
  { id: 'cast', label: 'Cast' },
  { id: 'reports', label: 'Reports' },
  { id: 'tips', label: 'Guide' },
]
