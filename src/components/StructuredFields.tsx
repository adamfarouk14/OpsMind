import { Plus, Trash2, ArrowUp, ArrowDown, ExternalLink, Layers } from 'lucide-react'
import { renderStructuredFields } from '../services/templates'
import { systemTemplateName } from '../lib/systemTemplates'
import { SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE, TEMPLATES_UNAVAILABLE_MESSAGE } from '../lib/templates'
import type {
  DocType,
  StructuredValue,
  StructuredValues,
  TemplateField,
  TemplateFieldSnapshot,
  TemplateWithFields,
} from '../types/database'

interface FormProps {
  fields: TemplateField[]
  values: StructuredValues
  onChange: (fieldKey: string, value: StructuredValue) => void
  errors?: Record<string, string>
}

const inputClass =
  'w-full px-3 py-2 text-[13px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent placeholder:text-slate-400'

function FieldShell(props: {
  field: TemplateField
  error?: string
  children: React.ReactNode
}) {
  const { field, error, children } = props
  return (
    <div className="space-y-1.5">
      <label className="block text-[12px] font-semibold text-slate-700">
        {field.label}
        {field.required && <span className="text-red-500 ml-0.5">*</span>}
      </label>
      {children}
      {field.help_text && !error && (
        <p className="text-[11px] text-slate-400">{field.help_text}</p>
      )}
      {error && <p className="text-[11px] text-red-600 font-medium">{error}</p>}
    </div>
  )
}

export function StructuredFieldsForm(props: FormProps) {
  const { fields, values, onChange, errors = {} } = props

  const read = (key: string): StructuredValue => values[key] ?? null
  const readList = (key: string): string[] => {
    const value = values[key]
    return Array.isArray(value) ? value : []
  }

  return (
    <div className="space-y-4">
      {fields.map(field => {
        const error = errors[field.field_key]
        const value = read(field.field_key)

        if (field.field_type === 'boolean') {
          return (
            <FieldShell key={field.field_key} field={field} error={error}>
              <div className="flex items-center gap-2">
                {[true, false].map(choice => (
                  <label
                    key={String(choice)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] cursor-pointer transition-colors ${
                      value === choice
                        ? 'border-blue-500 bg-blue-50 text-blue-700 font-medium'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`structured_${field.field_key}`}
                      checked={value === choice}
                      onChange={() => onChange(field.field_key, choice)}
                      className="w-3.5 h-3.5 border-slate-300 text-blue-600"
                    />
                    {choice ? 'Yes' : 'No'}
                  </label>
                ))}
              </div>
            </FieldShell>
          )
        }

        if (field.field_type === 'multi_select') {
          const selected = readList(field.field_key)
          return (
            <FieldShell key={field.field_key} field={field} error={error}>
              <div className="flex flex-wrap gap-2">
                {field.options.map(option => (
                  <label
                    key={option}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] cursor-pointer transition-colors ${
                      selected.includes(option)
                        ? 'border-blue-500 bg-blue-50 text-blue-700 font-medium'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(option)}
                      onChange={e => onChange(
                        field.field_key,
                        e.target.checked
                          ? [...selected, option]
                          : selected.filter(item => item !== option)
                      )}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                    />
                    {option}
                  </label>
                ))}
              </div>
            </FieldShell>
          )
        }

        if (field.field_type === 'steps') {
          const steps = readList(field.field_key)
          const write = (next: string[]) => onChange(field.field_key, next)
          return (
            <FieldShell key={field.field_key} field={field} error={error}>
              <div className="space-y-2">
                {steps.map((step, index) => (
                  <div key={index} className="flex items-start gap-2">
                    <span className="mt-2 text-[11px] font-semibold text-slate-400 w-4 text-right">{index + 1}.</span>
                    <input
                      type="text"
                      value={step}
                      onChange={e => write(steps.map((s, i) => (i === index ? e.target.value : s)))}
                      className={inputClass}
                      placeholder="Describe this step"
                    />
                    <button
                      type="button"
                      onClick={() => write(steps.filter((_, i) => i !== index))}
                      className="mt-1.5 p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Remove step"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <div className="mt-0.5 flex flex-col">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => {
                          const next = steps.slice()
                          ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
                          write(next)
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === steps.length - 1}
                        onClick={() => {
                          const next = steps.slice()
                          ;[next[index + 1], next[index]] = [next[index], next[index + 1]]
                          write(next)
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => write([...steps, ''])}
                  className="flex items-center gap-1.5 text-[12px] font-medium text-blue-600 hover:text-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add step
                </button>
              </div>
            </FieldShell>
          )
        }

        if (field.field_type === 'single_select') {
          return (
            <FieldShell key={field.field_key} field={field} error={error}>
              <select
                value={value === null || value === undefined ? '' : String(value)}
                onChange={e => onChange(field.field_key, e.target.value)}
                className={inputClass}
              >
                <option value="">Select…</option>
                {field.options.map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </FieldShell>
          )
        }

        if (field.field_type === 'long_text') {
          return (
            <FieldShell key={field.field_key} field={field} error={error}>
              <textarea
                rows={4}
                value={value === null || value === undefined ? '' : String(value)}
                onChange={e => onChange(field.field_key, e.target.value)}
                className={`${inputClass} resize-y`}
                placeholder={field.help_text || ''}
              />
            </FieldShell>
          )
        }

        const htmlType =
          field.field_type === 'number' ? 'number'
            : field.field_type === 'date' ? 'date'
              : field.field_type === 'url' ? 'url'
                : 'text'

        return (
          <FieldShell key={field.field_key} field={field} error={error}>
            <input
              type={htmlType}
              value={value === null || value === undefined ? '' : String(value)}
              onChange={e => onChange(field.field_key, e.target.value)}
              className={inputClass}
            />
          </FieldShell>
        )
      })}
    </div>
  )
}

// Answers recorded under fields the chosen definition no longer lists. Shown so
// a template swap keeps data visible instead of quietly dropping it.
export function UnmatchedValuesNotice(props: { keys: string[]; onDiscard: () => void }) {
  if (props.keys.length === 0) return null

  return (
    <div className="flex items-start justify-between gap-3 bg-amber-50 border border-amber-200 rounded-lg p-3">
      <p className="text-[12px] text-amber-800">
        {props.keys.length} saved {props.keys.length === 1 ? 'answer uses' : 'answers use'} a field this
        template no longer lists ({props.keys.join(', ')}). They stay with the record unless you discard them.
      </p>
      <button
        type="button"
        onClick={props.onDiscard}
        className="text-[12px] font-medium text-amber-800 hover:text-amber-900 underline whitespace-nowrap"
      >
        Discard
      </button>
    </div>
  )
}

interface SystemSectionProps {
  type: DocType
  template: TemplateWithFields | null
  fields: TemplateField[]
  values: StructuredValues
  errors: Record<string, string>
  onChange: (fieldKey: string, value: StructuredValue) => void
  unmatchedKeys: string[]
  onDiscardUnmatched: () => void
  unavailable: boolean
}

// Every knowledge type carries exactly one system template, so the authoring
// forms state which definition is in use instead of offering a choice.
export function SystemTemplateSection(props: SystemSectionProps) {
  if (props.unavailable) {
    return (
      <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mt-4">
        {TEMPLATES_UNAVAILABLE_MESSAGE}
      </p>
    )
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-start gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <Layers className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-slate-800">
            {props.template
              ? props.template.name
              : `${systemTemplateName(props.type)} core questions`}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {props.template?.description ||
              'Loaded automatically from the knowledge type; the core questions cannot be switched off.'}
          </p>
          {!props.template && (
            <p className="text-[11px] text-amber-700 mt-1.5">{SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE}</p>
          )}
        </div>
      </div>

      <UnmatchedValuesNotice keys={props.unmatchedKeys} onDiscard={props.onDiscardUnmatched} />

      {props.fields.length > 0 && (
        <div className="border-t border-slate-100 pt-4 space-y-4">
          <h3 className="text-xs font-semibold text-slate-900">Template information</h3>
          <StructuredFieldsForm
            fields={props.fields}
            values={props.values}
            errors={props.errors}
            onChange={props.onChange}
          />
        </div>
      )}
    </div>
  )
}

interface ViewProps {
  definition: TemplateFieldSnapshot[] | TemplateField[] | null | undefined
  values: StructuredValues | null | undefined
  title?: string
}
// Read-only rendering used by the document and version pages. Rows with no
// recorded value are dropped rather than printed as blanks.
export function StructuredFieldsView(props: ViewProps) {
  const rows = renderStructuredFields(props.definition, props.values)
  if (rows.length === 0) return null

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/60">
        <h3 className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide">
          {props.title || 'Structured information'}
        </h3>
      </div>
      <dl className="divide-y divide-slate-50">
        {rows.map(row => (
          <div key={row.key} className="px-5 py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
            <dt className="text-[12px] font-semibold text-slate-500">{row.label}</dt>
            <dd className="sm:col-span-2 text-[13px] text-slate-800 whitespace-pre-wrap break-words">
              {row.text.startsWith('http') ? (
                <a
                  href={row.text}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                >
                  {row.text}
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                row.text
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
