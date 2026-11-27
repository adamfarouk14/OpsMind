import { isManufacturerTaken, NEW_MANUFACTURER } from '../lib/devices'
import { ChevronDown } from 'lucide-react'

interface ManufacturerFieldProps {
  value: string
  options: string[]
  adding: boolean
  onAddingChange: (adding: boolean) => void
  onChange: (manufacturer: string) => void
}

export function ManufacturerField({ value, options, adding, onAddingChange, onChange }: ManufacturerFieldProps) {
  const taken = adding && isManufacturerTaken(value, options)
  // A name saved before the list existed still has to render as the selected row.
  const showSavedOnly = !adding && !!value && !options.some(item => item.toLowerCase() === value.toLowerCase())

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Manufacturer *</label>
      <div className="relative">
        <select
          value={adding ? NEW_MANUFACTURER : value}
          onChange={e => {
            const next = e.target.value
            const isAdding = next === NEW_MANUFACTURER
            onAddingChange(isAdding)
            onChange(isAdding ? '' : next)
          }}
          className="w-full appearance-none px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white pr-8"
        >
          <option value="">Select a manufacturer</option>
          {showSavedOnly && <option value={value}>{value}</option>}
          {options.map(manufacturer => (
            <option key={manufacturer} value={manufacturer}>{manufacturer}</option>
          ))}
          <option value={NEW_MANUFACTURER}>Other (type a new name)</option>
        </select>
        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
      </div>

      {adding && (
        <div className="mt-2">
          <input
            autoFocus
            type="text"
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder="New manufacturer name"
            className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:border-transparent ${
              taken ? 'border-red-300 focus:ring-red-500' : 'border-slate-200 focus:ring-blue-500'
            }`}
          />
          <p className={`text-xs mt-1 ${taken ? 'text-red-600' : 'text-slate-400'}`}>
            {taken
              ? 'The manufacturer already exists. Pick it from the list.'
              : 'Type the new manufacturer name.'}
          </p>
        </div>
      )}
    </div>
  )
}
