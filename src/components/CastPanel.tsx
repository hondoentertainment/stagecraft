import type { CastMember, CastMetadata } from '../types/script'
import { normalizeCastKey } from '../lib/castPage'

interface CastPanelProps {
  members: CastMember[]
  castMetadata: CastMetadata
  onChange: (metadata: CastMetadata) => void
}

export function CastPanel({ members, castMetadata, onChange }: CastPanelProps) {
  const updateMember = (member: CastMember, patch: Partial<CastMember>) => {
    const key = normalizeCastKey(member.name)
    onChange({
      ...castMetadata,
      [key]: { ...member, ...patch, name: key },
    })
  }

  if (members.length === 0) {
    return (
      <p className="text-xs text-zinc-500">
        No speaking characters detected yet. Add character cues in ALL CAPS.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-500">
        Dramatists Guild cast page — add age, gender, and brief descriptions.
      </p>
      {members.map((member) => (
        <div
          key={member.name}
          className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3"
        >
          <p className="text-sm font-semibold text-amber-400">{member.name}</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Age"
              aria-label={`${member.name}: age`}
              value={member.age}
              onChange={(e) => updateMember(member, { age: e.target.value })}
              className="input-field text-xs"
            />
            <input
              type="text"
              placeholder="Gender"
              aria-label={`${member.name}: gender`}
              value={member.gender}
              onChange={(e) => updateMember(member, { gender: e.target.value })}
              className="input-field text-xs"
            />
          </div>
          <input
            type="text"
            placeholder="Brief description"
              aria-label={`${member.name}: brief description`}
            value={member.description}
            onChange={(e) =>
              updateMember(member, { description: e.target.value })
            }
            className="input-field text-xs"
          />
        </div>
      ))}
    </div>
  )
}
