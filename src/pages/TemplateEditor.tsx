import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  FIELD_TYPES,
  FIELD_TYPE_LABELS,
  addCustomField,
  getTemplateById,
  isTemplatesSchemaMissing,
  archiveCustomField,
  unarchiveCustomField,
  slugFieldKey,
  updateCustomField,
} from '../services/templates'
import type { CustomFieldInput } from '../services/templates'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS } from '../lib/permissions'
import {
  DOC_TYPE_LABELS,
  FIELD_TYPE_STYLES,
  SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE,
  TEMPLATES_UNAVAILABLE_MESSAGE,
} from '../lib/templates'
import {
  coreFieldsAsFields,
  isFieldRetired,
  isReservedFieldKey,
  isSystemTemplateId,
  splitCoreAndCustom,
} from '../lib/systemTemplates'
import type {
  TemplateField,
  TemplateFieldType,
  TemplateWithFields,
} from '../types/database'
import {
  ArrowLeft,
  Archive,
  ArchiveRestore,
  Layers,
  Loader2,
  Lock,
  Plus,
  Save,
  SlidersHorizontal,
} from 'lucide-react'

// Devices are modelled as their own records and linked to documents, so a
// template field that re-lists them would duplicate the device catalogue.
const DEVICE_LABEL_HINT = /\bdevice|\bmodel\b/i

// Only choice fields carry a list of allowed answers; steps are free entries the
// author adds while filling the form.
const OPTION_TYPES: TemplateFieldType[] = ['single_select', 'multi_select']

function emptyDraft(): CustomFieldInput {
  return { label: '', field_type: 'short_text', help_text: '', required: false, options: [] }
}

// One textarea, one option per line, is the least markup that still reads as a
// list to an administrator.
function parseOptions(text: string): string[] {
  return text.split('\n').map(line => line.trim()).filter(Boolean)
}

function draftOptionsText(draft: CustomFieldInput): string {
  return (draft.options || []).join('\n')
}

export function TemplateEditor() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { user, can } = useAuth()

  const [template, setTemplate] = useState<TemplateWithFields | null>(null)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<{ kind: 'archive' | 'unarchive'; field: TemplateField } | null>(null)

  // Draft for a field that does not exist yet, and the open edits of fields that do.
  const [draft, setDraft] = useState<CustomFieldInput>(emptyDraft)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, CustomFieldInput>>({})

  const canManage = can(PERMISSIONS.MANAGE_TEMPLATES)

  useEffect(() => {
    async function load() {
      try {
        setTemplate(await getTemplateById(id))
      } catch (err) {
        console.error('Error loading template:', err)
        if (isTemplatesSchemaMissing(err)) setUnavailable(true)
        else setError((err as Error).message)
      } finally {
        setLoading(false)
      }
    }
    if (id) load()
  }, [id])

  const fields = template?.fields ?? []
  const type = template?.knowledge_type
  const split = splitCoreAndCustom(fields)

  // The core block is defined by the system, so a template whose rows have not
  // been seeded yet still shows the questions it will be seeded with.
  const core = useMemo(() => {
    if (split.core.length > 0) return split.core
    return type ? coreFieldsAsFields(type) : []
  }, [split.core, type])

  const custom = split.custom
  const activeCustom = custom.filter(field => !isFieldRetired(field))

  // The warning follows the same rule the service enforces: the label is checked
  // through the key it would be born with, before a duplicate suffix hides it.
  const draftReserved = useMemo(() => {
    if (!type || !draft.label.trim()) return false
    return isReservedFieldKey(type, slugFieldKey(draft.label, new Set()))
  }, [draft.label, type])
  const draftIncomplete =
    !draft.label.trim() ||
    (OPTION_TYPES.includes(draft.field_type) && (draft.options || []).length === 0) ||
    draftReserved

  function applyResult(result: TemplateWithFields, message: string) {
    setTemplate(result)
    setEditingId(null)
    setNotice(message)
  }

  const logDefinitionChange = (title: string, details: string) =>
    logActivity({
      user_id: user?.id,
      action: 'edit',
      target_type: 'template',
      target_id: id,
      target_title: title,
      details,
    })

  const handleAdd = async () => {
    if (!type) return
    try {
      setBusy(true)
      setError(null)
      setNotice(null)
      const result = await addCustomField(id, draft)
      setAdding(false)
      setDraft(emptyDraft())
      applyResult(result, `Added "${draft.label.trim()}". Authors see it on their next document.`)
      await logDefinitionChange(result.name, `Added custom field to ${result.name}: ${draft.label.trim()}`)
    } catch (err) {
      console.error('Failed to add custom field:', err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const handleSaveEdit = async (field: TemplateField) => {
    const patch = edits[field.id ?? '']
    if (!patch || !field.id) return
    try {
      setBusy(true)
      setError(null)
      setNotice(null)
      const result = await updateCustomField(id, field.id, patch)
      setEdits(prev => {
        const next = { ...prev }
        delete next[field.id as string]
        return next
      })
      applyResult(result, `Saved "${patch.label.trim()}". Documents already written keep the definition they were saved with.`)
      await logDefinitionChange(result.name, `Edited custom field of ${result.name}: ${patch.label.trim()}`)
    } catch (err) {
      console.error('Failed to update custom field:', err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // A dialog asks first; this runs only once the Admin confirms.
  const runPending = async () => {
    if (!pending?.field.id) return
    const { kind, field } = pending
    try {
      setBusy(true)
      setError(null)
      setNotice(null)
      if (kind === 'archive') {
        const result = await archiveCustomField(id, field.id as string)
        applyResult(result, `Archived "${field.label}". Earlier versions keep their own copy of the answer.`)
        await logDefinitionChange(result.name, `Archived custom field of ${result.name}: ${field.label}`)
      } else {
        const result = await unarchiveCustomField(id, field.id as string)
        applyResult(result, `Unarchived "${field.label}". It asks again on new documents.`)
        await logDefinitionChange(result.name, `Unarchived custom field of ${result.name}: ${field.label}`)
      }
    } catch (err) {
      console.error(`Failed to ${kind} custom field:`, err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
      setPending(null)
    }
  }

  const startEdit = (field: TemplateField) => {
    setEditingId(field.id ?? null)
    setEdits(prev => ({
      ...prev,
      [field.id as string]: {
        label: field.label,
        field_type: field.field_type,
        help_text: field.help_text || '',
        required: field.required,
        options: field.options || [],
      },
    }))
  }

  const patchEdit = (fieldId: string, patch: Partial<CustomFieldInput>) => {
    setEdits(prev => ({ ...prev, [fieldId]: { ...prev[fieldId], ...patch } }))
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <span className="ml-3 text-sm text-slate-500">Loading template...</span>
      </div>
    )
  }

  if (unavailable) {
    return (
      <div className="flex flex-col items-center justify-center bg-amber-50 border border-amber-200 rounded-xl py-14 px-6 text-center">
        <Layers className="w-10 h-10 text-amber-300 mb-3" />
        <p className="text-[13px] font-semibold text-amber-900">{TEMPLATES_UNAVAILABLE_MESSAGE}</p>
      </div>
    )
  }

  if (!template || !type) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <p className="text-[13px] text-slate-600">{error || SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE}</p>
        <button
          onClick={() => navigate('/templates')}
          className="mt-3 flex items-center gap-1.5 text-[13px] font-medium text-blue-600"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to templates
        </button>
      </div>
    )
  }

  const manageable = canManage && isSystemTemplateId(id)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            onClick={() => navigate('/templates')}
            className="flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-700 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Templates
          </button>
          <h1 className="text-xl font-bold text-slate-900 truncate">{template.name}</h1>
          <p className="text-[12px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
              System template
            </span>
            <span>{DOC_TYPE_LABELS[type]}</span>
            <span>·</span>
            <span>Updated {new Date(template.updated_at).toLocaleDateString()}</span>
          </p>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
          <p className="text-[13px] text-emerald-800">{notice}</p>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3.5">
          <p className="text-[13px] text-red-700">{error}</p>
        </div>
      )}

      {!manageable && canManage && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
          <p className="text-[12px] text-slate-600">
            Only the four system templates carry custom fields, so this definition is read-only.
          </p>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <h2 className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide">
            System core fields ({core.length})
          </h2>
        </div>
        <p className="px-5 pt-3 text-[12px] text-slate-500">
          Every record of this knowledge type answers these questions. Their keys, types and labels are set
          by the system so search, reporting and history keep meaning the same thing; neither an Admin nor an
          author can change them here.
        </p>

        <div className="divide-y divide-slate-50 px-5 py-2">
          {core.map((field, index) => (
            <div key={field.field_key} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-semibold text-slate-400 w-5 text-right shrink-0">{index + 1}</span>
                  <p className="text-[13px] font-semibold text-slate-800 truncate">{field.label}</p>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${FIELD_TYPE_STYLES[field.field_type]}`}>
                    {FIELD_TYPE_LABELS[field.field_type]}
                  </span>
                  {field.required && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-red-50 text-red-600 shrink-0">
                      Required
                    </span>
                  )}
                </div>
              </div>
              {field.help_text && (
                <p className="text-[11px] text-slate-400 mt-1 pl-7">{field.help_text}</p>
              )}
              {(field.options || []).length > 0 && (
                <p className="text-[11px] text-slate-400 mt-1 pl-7">
                  {(field.options || []).join(' · ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            <h2 className="text-[12px] font-semibold text-slate-500 uppercase tracking-wide">
              Custom fields ({activeCustom.length} active)
            </h2>
          </div>
          {manageable && !adding && (
            <button
              onClick={() => {
                setAdding(true)
                setDraft(emptyDraft())
                setError(null)
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add custom field
            </button>
          )}
        </div>

        {adding && (
          <div className="p-5 bg-slate-50/70 border-b border-slate-100">
            <p className="text-[12px] font-semibold text-slate-700 mb-3">New custom field</p>
            <FieldInputs
              value={draft}
              onChange={patch => setDraft(prev => ({ ...prev, ...patch }))}
              disabled={busy}
              reservedWarning={draftReserved}
            />
            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => { setAdding(false); setDraft(emptyDraft()) }}
                className="px-3 py-1.5 text-[12px] font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleAdd}
                disabled={busy || draftIncomplete}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-medium rounded-lg transition-colors disabled:opacity-50"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Add field
              </button>
            </div>
          </div>
        )}

        {custom.length === 0 && !adding ? (
          <div className="py-12 text-center">
            <p className="text-[13px] text-slate-400">No custom fields yet.</p>
            <p className="text-[12px] text-slate-300 mt-1">
              {manageable
                ? 'Add the extra questions this knowledge type needs on top of its core fields.'
                : 'The core fields are all this template asks so far.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {custom.map(field => {
              const retired = isFieldRetired(field)
              const editing = !retired && editingId === field.id
              const value = editing && field.id ? edits[field.id] : null
              return (
                <div key={field.id || field.field_key} className={`p-5 ${retired ? 'opacity-70' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="text-[11px] font-semibold text-slate-400 w-5 text-right shrink-0">
                        {retired ? '–' : activeCustom.indexOf(field) + 1}
                      </span>
                      <p className="text-[13px] font-semibold text-slate-800 truncate">{field.label}</p>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${FIELD_TYPE_STYLES[field.field_type]}`}>
                        {FIELD_TYPE_LABELS[field.field_type]}
                      </span>
                      {field.required && !retired && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-red-50 text-red-600">Required</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {manageable && !retired && !editing && (
                        <>
                          <button
                            onClick={() => startEdit(field)}
                            className="px-2 py-1 text-[12px] font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => setPending({ kind: 'archive', field })}
                            disabled={busy}
                            className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg disabled:opacity-40"
                            title="Archive field"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {manageable && retired && (
                        <button
                          onClick={() => setPending({ kind: 'unarchive', field })}
                          disabled={busy}
                          className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg disabled:opacity-40"
                          title="Unarchive field"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {!editing && field.help_text && (
                    <p className="text-[11px] text-slate-400 mt-1 pl-7">{field.help_text}</p>
                  )}
                  {!editing && (field.options || []).length > 0 && (
                    <p className="text-[11px] text-slate-400 mt-1 pl-7">{(field.options || []).join(' · ')}</p>
                  )}

                  {editing && value && field.id && (
                    <div className="mt-3 pl-7">
                      <FieldInputs
                        value={value}
                        onChange={patch => patchEdit(field.id as string, patch)}
                        disabled={busy}
                      />
                      <div className="flex items-center justify-end gap-2 mt-3">
                        <button
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 text-[12px] font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => handleSaveEdit(field)}
                          disabled={busy || !value.label.trim()}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-medium rounded-lg transition-colors disabled:opacity-50"
                        >
                          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          Save changes
                        </button>
                      </div>
                    </div>
                  )}

                  {!editing && DEVICE_LABEL_HINT.test(field.label) && (
                    <p className="mt-2 ml-7 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                      Devices already have their own profile, and a document links to them in its Linked
                      Devices section. Prefer that relationship over a field that repeats device names.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <div className="px-5 py-3 border-t border-slate-100">
          <p className="text-[11px] text-slate-400">
            Archiving keeps the field so earlier versions still name their questions. Definitions are saved as
            soon as you confirm a change, and each document version keeps the copy it was written with.
          </p>
        </div>
      </div>
      {pending && (
        <ConfirmDialog
          title={pending.kind === 'archive' ? 'Archive custom field' : 'Unarchive custom field'}
          message={pending.kind === 'archive'
            ? 'Authors stop seeing it on new documents. Answers already recorded stay readable in history. You can undo this later.'
            : 'It becomes active again and authors are asked for it on new documents.'}
          target={pending.field.label}
          tone={pending.kind === 'archive' ? 'warning' : 'positive'}
          icon={pending.kind === 'archive' ? Archive : ArchiveRestore}
          confirmLabel={pending.kind === 'archive' ? 'Archive' : 'Unarchive'}
          busy={busy}
          onConfirm={runPending}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  )
}

interface FieldInputsProps {
  value: CustomFieldInput
  onChange: (patch: Partial<CustomFieldInput>) => void
  disabled: boolean
  reservedWarning?: boolean
}

function FieldInputs({ value, onChange, disabled, reservedWarning }: FieldInputsProps) {
  const usesOptions = OPTION_TYPES.includes(value.field_type)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-1">
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Label</label>
          <input
            type="text"
            value={value.label}
            disabled={disabled}
            onChange={e => onChange({ label: e.target.value })}
            placeholder="Warranty Status"
            className="w-full px-2.5 py-1.5 text-[12px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Type</label>
          <select
            value={value.field_type}
            disabled={disabled}
            onChange={e => {
              const nextType = e.target.value as TemplateFieldType
              onChange({
                field_type: nextType,
                options: OPTION_TYPES.includes(nextType) ? value.options || [] : [],
              })
            }}
            className="w-full px-2.5 py-1.5 text-[12px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
          >
            {FIELD_TYPES.map(fieldType => (
              <option key={fieldType} value={fieldType}>{FIELD_TYPE_LABELS[fieldType]}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Help text</label>
          <input
            type="text"
            value={value.help_text || ''}
            disabled={disabled}
            onChange={e => onChange({ help_text: e.target.value })}
            placeholder="Shown under the field while filling a document"
            className="w-full px-2.5 py-1.5 text-[12px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
          />
        </div>

        <div className="flex items-end">
          <label className="inline-flex items-center gap-2 text-[12px] text-slate-600">
            <input
              type="checkbox"
              checked={!!value.required}
              disabled={disabled}
              onChange={e => onChange({ required: e.target.checked })}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
            />
            Required
          </label>
        </div>
      </div>

      {usesOptions && (
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Options (one per line)
          </label>
          <textarea
            rows={3}
            value={draftOptionsText(value)}
            disabled={disabled}
            onChange={e => onChange({ options: parseOptions(e.target.value) })}
            placeholder={'Hardware\nFirmware\nNetwork'}
            className="w-full px-2.5 py-1.5 text-[12px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y disabled:bg-slate-50"
          />
        </div>
      )}

      {reservedWarning && (
        <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          A core field of this knowledge type already answers that. Pick another label so the custom field
          does not shadow it.
        </p>
      )}
    </div>
  )
}
