import { Plus, X } from 'lucide-react'
import { SPEC_LABEL_SUGGESTIONS } from '../lib/devices'
import type { SpecRow } from '../lib/devices'

const INPUT = 'w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'

interface SpecificationsEditorProps {
  rows: SpecRow[]
  onChange: (rows: SpecRow[]) => void
}

export function SpecificationsEditor({ rows, onChange }: SpecificationsEditorProps) {
  const update = (index: number, patch: Partial<SpecRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))

  return (
    <div className="space-y-2">
      {rows.length === 0 && (
        <p className="text-[12px] text-slate-400">No specifications yet. None of them is required.</p>
      )}

      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_auto] gap-2 items-center">
          <input
            type="text"
            value={row.label}
            list="spec-label-options"
            onChange={e => update(index, { label: e.target.value })}
            placeholder="Specification"
            className={INPUT}
          />
          <input
            type="text"
            value={row.value}
            onChange={e => update(index, { value: e.target.value })}
            placeholder="Value"
            className={INPUT}
          />
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            title="Remove this specification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}

      <datalist id="spec-label-options">
        {SPEC_LABEL_SUGGESTIONS.map(label => (
          <option key={label} value={label} />
        ))}
      </datalist>

      <button
        type="button"
        onClick={() => onChange([...rows, { label: '', value: '' }])}
        className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-slate-700 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Add spec
      </button>
    </div>
  )
}
