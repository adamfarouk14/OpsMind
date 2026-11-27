import { supabase } from '../lib/supabase'
import { PERMISSIONS } from '../lib/permissions'
import { requirePermission } from '../lib/session'
import {
  SYSTEM_DOC_TYPES,
  SYSTEM_TEMPLATE_IDS,
  activeFields,
  coreFieldsAsFields,
  customFieldDisplayOrder,
  isCoreFieldKey,
  isReservedFieldKey,
  isSystemTemplateId,
  systemTemplateIdFor,
  systemTemplateName,
} from '../lib/systemTemplates'
import type {
  DocType,
  KnowledgeTemplate,
  StructuredValue,
  StructuredValues,
  TemplateField,
  TemplateFieldSnapshot,
  TemplateFieldType,
  TemplateWithFields,
} from '../types/database'

export const FIELD_TYPES: TemplateFieldType[] = [
  'short_text',
  'long_text',
  'number',
  'date',
  'boolean',
  'single_select',
  'multi_select',
  'url',
  'steps',
]

export const FIELD_TYPE_LABELS: Record<TemplateFieldType, string> = {
  short_text: 'Short text',
  long_text: 'Long text',
  number: 'Number',
  date: 'Date',
  boolean: 'Yes / No',
  single_select: 'Single choice',
  multi_select: 'Multiple choice',
  url: 'Link',
  steps: 'Ordered steps',
}

export const SELECT_TYPES: TemplateFieldType[] = ['single_select', 'multi_select', 'steps']

const ARRAY_TYPES: TemplateFieldType[] = ['multi_select', 'steps']
const UNIQUE_VIOLATION = '23505'

const TEMPLATE_COLUMNS = 'id, name, knowledge_type, description, status, created_by, created_at, updated_at, retired_at'

const TEMPLATE_FIELD_COLUMNS = 'id, template_id, field_key, label, field_type, help_text, required, display_order, options, is_core, retired_at'

// Production predates the two system columns, so a read that fails only because
// they are missing retries with the older list instead of breaking the page.
const LEGACY_TEMPLATE_FIELD_COLUMNS = 'id, template_id, field_key, label, field_type, help_text, required, display_order, options'

// The template tables only exist after the P2 migration, so a missing relation
// means "module not set up yet" rather than a database error on screen.
export function isTemplatesSchemaMissing(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null
  const message = (err?.message || '').toLowerCase()
  return (
    err?.code === '42P01' ||
    message.includes('schema cache') ||
    (message.includes('template') && message.includes('does not exist'))
  )
}

function friendlyTemplateError(error: any): Error | null {
  const message: string = error?.message || ''
  if (error?.code === UNIQUE_VIOLATION && message.toLowerCase().includes('name')) {
    return new Error('A template with this name already exists.')
  }
  if (message.includes('System templates are fixed')) {
    return new Error('OpsMind keeps exactly one template per knowledge type, so templates cannot be added or removed.')
  }
  if (message.includes('System template names are defined by the product')) {
    return new Error('The name of a system template is set by the product.')
  }
  if (message.includes('always belongs to the knowledge type it was seeded for')) {
    return new Error('A system template always belongs to the knowledge type it was seeded for.')
  }
  if (message.includes('retire a custom field instead')) {
    return new Error('Templates stay in place; archive the custom field you no longer want authors to see.')
  }
  if (message.includes('Template fields are retired, never deleted')) {
    return new Error('Custom fields are archived, not deleted, so older answers stay readable.')
  }
  if (message.includes('Core fields are protected') || message.includes('Core fields are defined by the system seed')) {
    return new Error('Core fields are defined by the system and cannot be changed.')
  }
  if (message.includes('core field key')) {
    return new Error('That field key belongs to a protected core field. Choose another label.')
  }
  if (message.includes('Only the four system knowledge templates can be attached')) {
    return new Error('Only a system template can be attached to a document.')
  }
  if (message.includes('the system template of its own knowledge type')) {
    return new Error('A document can only use the template of its own knowledge type.')
  }
  if (message.includes('A stored template definition cannot contain markup')) {
    return new Error('A field definition cannot contain HTML.')
  }
  if (message.toLowerCase().includes('template_fields_options_match_type') ||
      message.toLowerCase().includes('check constraint')) {
    return new Error('A field definition is invalid. Selection fields need at least one option.')
  }
  return null
}

// ============ DEFINITION VALIDATION ============
export function isSafeTemplateText(value: string): boolean {
  // Field text becomes form markup; angle brackets are the injection path.
  return !/[<>]/.test(value)
}

export function slugFieldKey(label: string, taken: Set<string>): string {
  const base = (label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'field'
  let key = /^[a-z]/.test(base) ? base : `f_${base}`
  let index = 2
  while (taken.has(key)) key = `${base}_${index++}`
  return key
}

export function validateFieldDefinitions(fields: TemplateField[]): string[] {
  const errors: string[] = []
  const keys = new Set<string>()

  if (fields.length === 0) errors.push('A template needs at least one field.')
  if (fields.length > 40) errors.push('A template cannot hold more than 40 fields.')

  fields.forEach((field, index) => {
    const where = `Field ${index + 1}`

    if (!field.label.trim()) errors.push(`${where}: a label is required.`)
    else if (field.label.trim().length > 140) errors.push(`${where}: the label is too long.`)
    else if (!isSafeTemplateText(field.label)) errors.push(`${where}: the label cannot contain HTML.`)

    if (!/^[a-z][a-z0-9_]{1,59}$/.test(field.field_key)) {
      errors.push(`${where}: "${field.field_key}" is not a valid field key.`)
    }
    if (keys.has(field.field_key.toLowerCase())) {
      errors.push(`${where}: the key "${field.field_key}" is used twice.`)
    }
    keys.add(field.field_key.toLowerCase())

    if (!FIELD_TYPES.includes(field.field_type)) errors.push(`${where}: unknown field type.`)
    if (field.help_text && !isSafeTemplateText(field.help_text)) {
      errors.push(`${where}: the help text cannot contain HTML.`)
    }

    const options = field.options || []
    if (field.field_type === 'single_select' || field.field_type === 'multi_select') {
      if (options.length === 0) errors.push(`${where}: a choice field needs at least one option.`)
      if (options.length > 60) errors.push(`${where}: too many options.`)
      if (options.some(o => !o.trim())) errors.push(`${where}: an option is empty.`)
      if (options.some(o => !isSafeTemplateText(o))) errors.push(`${where}: an option contains HTML.`)
    } else if (options.length > 0 && field.field_type !== 'steps') {
      errors.push(`${where}: only choice fields may carry options.`)
    }
  })

  return errors
}

// Selection options are the only list a field may carry, so every other type is
// written back empty.
function definedOptions(fieldType: TemplateFieldType, options: string[] | undefined): string[] {
  return fieldType === 'single_select' || fieldType === 'multi_select'
    ? (options || []).map(option => option.trim()).filter(Boolean)
    : []
}

function storedOptions(field: TemplateField): string[] {
  return definedOptions(field.field_type, field.options)
}

// One definition row as the database stores it.
function fieldRow(templateId: string, field: TemplateField, displayOrder: number): Record<string, unknown> {
  return {
    template_id: templateId,
    field_key: field.field_key,
    label: field.label.trim(),
    field_type: field.field_type,
    help_text: field.help_text?.trim() ? field.help_text.trim() : null,
    required: !!field.required,
    display_order: displayOrder,
    options: storedOptions(field),
  }
}

export function snapshotFields(fields: TemplateField[]): TemplateFieldSnapshot[] {
  return fields
    .slice()
    .sort((a, b) => a.display_order - b.display_order)
    .map(field => ({
      field_key: field.field_key,
      label: field.label,
      field_type: field.field_type,
      help_text: field.help_text ?? null,
      required: !!field.required,
      display_order: field.display_order,
      options: field.options || [],
    }))
}

// ============ READS ============
async function queryTemplateFields(
  build: (columns: string) => PromiseLike<{ data: any[] | null; error: any }>
): Promise<TemplateField[]> {
  const first = await build(TEMPLATE_FIELD_COLUMNS)
  if (!first.error) return (first.data || []) as TemplateField[]
  if (first.error?.code !== '42703') throw friendlyTemplateError(first.error) || first.error

  const retry = await build(LEGACY_TEMPLATE_FIELD_COLUMNS)
  if (retry.error) throw friendlyTemplateError(retry.error) || retry.error
  return (retry.data || []) as TemplateField[]
}

async function getTemplateFields(id: string): Promise<TemplateField[]> {
  return queryTemplateFields(columns =>
    supabase
      .from('template_fields')
      .select(columns)
      .eq('template_id', id)
      .order('display_order', { ascending: true })
  )
}

export async function getTemplateById(id: string): Promise<TemplateWithFields> {
  const { data: template, error } = await supabase
    .from('knowledge_templates')
    .select(TEMPLATE_COLUMNS)
    .eq('id', id)
    .single()

  if (error) throw friendlyTemplateError(error) || error

  return { ...(template as KnowledgeTemplate), fields: await getTemplateFields(id) }
}

// The four system templates are the whole catalogue, so the list page reads them
// by their fixed ids rather than searching for whatever an Admin happened to name.
export async function getSystemTemplates(): Promise<TemplateWithFields[]> {
  const { data: templates, error } = await supabase
    .from('knowledge_templates')
    .select(TEMPLATE_COLUMNS)
    .in('id', Object.values(SYSTEM_TEMPLATE_IDS))

  if (error) throw friendlyTemplateError(error) || error

  const rows = (templates || []) as KnowledgeTemplate[]
  const withFields: TemplateWithFields[] = []
  for (const template of rows) {
    withFields.push({ ...template, fields: await getTemplateFields(template.id) })
  }
  return SYSTEM_DOC_TYPES
    .map(type => withFields.find(row => row.knowledge_type === type))
    .filter((row): row is TemplateWithFields => !!row)
}

// One knowledge type resolves to exactly one template, so the authoring forms ask
// for it by type instead of listing candidates. A missing row means the seed
// migration has not run yet, which the pages report as an unconfigured module.
export async function getSystemTemplateForType(type: DocType): Promise<TemplateWithFields | null> {
  const { data: template, error } = await supabase
    .from('knowledge_templates')
    .select(TEMPLATE_COLUMNS)
    .eq('id', systemTemplateIdFor(type))
    .maybeSingle()

  if (error) throw friendlyTemplateError(error) || error
  if (!template) return null

  return { ...(template as KnowledgeTemplate), fields: await getTemplateFields(template.id) }
}

// Authoring and new snapshots use the live definition; retired fields stay out so
// no fresh answer can be recorded against a withdrawn question.
export async function getActiveFieldsForType(type: DocType): Promise<TemplateField[]> {
  const template = await getSystemTemplateForType(type)
  return template ? activeFields(template.fields) : coreFieldsAsFields(type)
}

// ============ CUSTOM FIELD WRITES ============
// Core rows are written once by the seed migration and refused by a database
// guard, so the only definition an Admin can change through this service is a
// custom field. An edit lands on the live rows and stops there: a template has no
// version history of its own.

export interface CustomFieldInput {
  label: string
  field_type: TemplateFieldType
  help_text?: string | null
  required?: boolean
  options?: string[]
}

// Two rows answering the same question would drift apart. The label is compared
// through the same slug the key is built from.
function reservedLabelClash(type: DocType, label: string, ownKey?: string): string | null {
  const baseKey = slugFieldKey(label, new Set())
  if (ownKey && baseKey.toLowerCase() === ownKey.toLowerCase()) return null
  if (!isReservedFieldKey(type, baseKey)) return null
  if (isCoreFieldKey(type, baseKey)) {
    return `"${label.trim()}" is already a core field of the ${systemTemplateName(type)} template.`
  }
  return `"${label.trim()}" names a protected system field, so its saved answers would be read as this field's.`
}

async function loadSystemTemplate(id: string): Promise<{ template: KnowledgeTemplate; fields: TemplateField[] }> {
  if (!isSystemTemplateId(id)) {
    throw new Error('Only the four system knowledge templates can be edited here.')
  }
  const template = await getTemplateById(id)
  return { template, fields: template.fields }
}

export async function addCustomField(templateId: string, input: CustomFieldInput): Promise<TemplateWithFields> {
  await requirePermission(PERMISSIONS.MANAGE_TEMPLATES, 'Only an Admin can add template fields.')

  const { template, fields } = await loadSystemTemplate(templateId)
  const type = template.knowledge_type
  const taken = new Set(fields.map(field => field.field_key.toLowerCase()))

  const field: TemplateField = {
    template_id: templateId,
    field_key: slugFieldKey(input.label, taken),
    label: input.label.trim(),
    field_type: input.field_type,
    help_text: input.help_text?.trim() || null,
    required: !!input.required,
    display_order: customFieldDisplayOrder(fields),
    options: definedOptions(input.field_type, input.options),
    is_core: false,
    retired_at: null,
  }

  const clash = reservedLabelClash(type, field.label)
  if (clash) throw new Error(clash)

  const errors = validateFieldDefinitions([...fields, field])
  if (errors.length > 0) throw new Error(errors[0])

  const { error } = await supabase
    .from('template_fields')
    .insert({ ...fieldRow(templateId, field, field.display_order), is_core: false })

  if (error) throw friendlyTemplateError(error) || error
  return getTemplateById(template.id)
}

export async function updateCustomField(
  templateId: string,
  fieldId: string,
  input: CustomFieldInput
): Promise<TemplateWithFields> {
  await requirePermission(PERMISSIONS.MANAGE_TEMPLATES, 'Only an Admin can edit template fields.')

  const { template, fields } = await loadSystemTemplate(templateId)
  const current = fields.find(field => field.id === fieldId)
  if (!current) throw new Error('This custom field no longer exists.')
  if (current.is_core) throw new Error('Core fields are defined by the system and cannot be changed.')

  const merged: TemplateField = {
    ...current,
    label: input.label.trim(),
    field_type: input.field_type,
    help_text: input.help_text?.trim() || null,
    required: !!input.required,
    options: definedOptions(input.field_type, input.options),
  }

  const clash = reservedLabelClash(template.knowledge_type, merged.label, merged.field_key)
  if (clash) throw new Error(clash)

  const next = fields.map(field => (field.id === fieldId ? merged : field))
  const errors = validateFieldDefinitions(next)
  if (errors.length > 0) throw new Error(errors[0])

  // The key keeps whatever it was created with: saved answers reference it, and
  // renaming it would strand every value recorded under the old one.
  const { error } = await supabase
    .from('template_fields')
    .update({
      label: merged.label,
      field_type: merged.field_type,
      help_text: merged.help_text,
      required: merged.required,
      options: storedOptions(merged),
    })
    .eq('id', fieldId)
    .eq('template_id', templateId)

  if (error) throw friendlyTemplateError(error) || error
  return getTemplateById(template.id)
}

export async function archiveCustomField(templateId: string, fieldId: string): Promise<TemplateWithFields> {
  await requirePermission(PERMISSIONS.MANAGE_TEMPLATES, 'Only an Admin can archive template fields.')

  const { template, fields } = await loadSystemTemplate(templateId)
  const current = fields.find(field => field.id === fieldId)
  if (!current) throw new Error('This custom field no longer exists.')
  if (current.is_core) throw new Error('Core fields are mandatory system fields and cannot be archived.')
  if (current.retired_at) return getTemplateById(templateId)

  // The row stays: versions written against it still name their question, and
  // deleting the row would turn their stored answers into unreadable keys.
  const { error } = await supabase
    .from('template_fields')
    .update({ retired_at: new Date().toISOString() })
    .eq('id', fieldId)
    .eq('template_id', templateId)

  if (error) throw friendlyTemplateError(error) || error
  return getTemplateById(template.id)
}

export async function unarchiveCustomField(templateId: string, fieldId: string): Promise<TemplateWithFields> {
  await requirePermission(PERMISSIONS.MANAGE_TEMPLATES, 'Only an Admin can edit template fields.')

  const { template, fields } = await loadSystemTemplate(templateId)
  const current = fields.find(field => field.id === fieldId)
  if (!current) throw new Error('This custom field no longer exists.')
  if (current.is_core) throw new Error('Core fields are always active.')
  if (!current.retired_at) return getTemplateById(templateId)

  const { error } = await supabase
    .from('template_fields')
    .update({ retired_at: null })
    .eq('id', fieldId)
    .eq('template_id', templateId)

  if (error) throw friendlyTemplateError(error) || error
  return getTemplateById(template.id)
}

// ============ STRUCTURED VALUES ============
export function emptyStructuredValues(fields: TemplateField[]): StructuredValues {
  const values: StructuredValues = {}
  for (const field of fields) {
    values[field.field_key] = ARRAY_TYPES.includes(field.field_type) ? [] : null
  }
  return values
}

export function cleanStructuredValue(field: TemplateField, raw: unknown): StructuredValue {
  if (ARRAY_TYPES.includes(field.field_type)) {
    const list = Array.isArray(raw) ? raw : raw === null || raw === undefined || raw === '' ? [] : [raw]
    return list.map(item => String(item).trim()).filter(Boolean)
  }

  // A yes/no answer has three states: unanswered, No and Yes. Only the first is null.
  if (field.field_type === 'boolean') {
    if (raw === null || raw === undefined || raw === '') return null
    return raw === true || raw === 'true'
  }

  if (raw === null || raw === undefined) return null
  const text = String(raw).trim()
  if (!text) return null

  if (field.field_type === 'number') {
    const numeric = Number(text)
    return Number.isFinite(numeric) ? numeric : null
  }
  return text
}

export function validateStructuredValues(
  fields: TemplateField[],
  values: StructuredValues
): Record<string, string> {
  const errors: Record<string, string> = {}

  for (const field of fields) {
    const value = values[field.field_key]

    if (ARRAY_TYPES.includes(field.field_type)) {
      const list = Array.isArray(value) ? value : []
      if (field.required && list.length === 0) {
        errors[field.field_key] = `${field.label} needs at least one entry.`
        continue
      }
      const allowed = field.options || []
      if (field.field_type === 'multi_select') {
        const offList = list.filter(item => !allowed.includes(item))
        if (offList.length > 0) {
          errors[field.field_key] = `${field.label}: "${offList[0]}" is not one of the listed choices.`
        }
      }
      continue
    }

    if (field.field_type === 'boolean') {
      // Required means an answer was chosen, and No is an answer.
      if (field.required && (value === null || value === undefined)) {
        errors[field.field_key] = `${field.label} is required.`
      }
      continue
    }

    const empty = value === null || value === undefined || String(value).trim() === ''
    if (field.required && empty) {
      errors[field.field_key] = `${field.label} is required.`
      continue
    }
    if (empty) continue

    if (field.field_type === 'number' && !Number.isFinite(Number(value))) {
      errors[field.field_key] = `${field.label} must be a number.`
    }
    if (field.field_type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
      errors[field.field_key] = `${field.label} must be a date.`
    }
    if (field.field_type === 'url' && !/^https?:\/\/\S+$/i.test(String(value))) {
      errors[field.field_key] = `${field.label} must be an http(s) link.`
    }
    if (field.field_type === 'single_select' && !(field.options || []).includes(String(value))) {
      errors[field.field_key] = `${field.label}: "${value}" is not one of the listed choices.`
    }
  }

  return errors
}

// A chosen "No" is an answer, so only blanks and empty lists count as absent.
export function hasStructuredValue(value: StructuredValue): boolean {
  if (value === null || value === undefined || value === '') return false
  if (Array.isArray(value)) return value.length > 0
  return true
}

// Keys that hold an answer but are absent from the definition now in use. They
// happen when a template is edited or swapped, and the record must not lose them.
export function orphanedFieldKeys(
  fields: TemplateField[] | TemplateFieldSnapshot[],
  values: StructuredValues
): string[] {
  const defined = new Set(fields.map(field => field.field_key))
  return Object.keys(values).filter(key => !defined.has(key) && hasStructuredValue(values[key]))
}

// Explicit opt-out from the safety net above: the author chooses to drop them.
export function dropUnmatched(
  values: StructuredValues,
  fields: TemplateField[] | TemplateFieldSnapshot[]
): StructuredValues {
  const defined = new Set(fields.map(field => field.field_key))
  const next: StructuredValues = {}
  for (const [key, value] of Object.entries(values)) {
    if (defined.has(key)) next[key] = value
  }
  return next
}

export function prepareStructuredPayload(
  fields: TemplateField[],
  values: StructuredValues
): StructuredValues {
  const payload: StructuredValues = {}
  for (const field of fields) {
    payload[field.field_key] = cleanStructuredValue(field, values[field.field_key])
  }
  for (const key of orphanedFieldKeys(fields, values)) {
    payload[key] = values[key]
  }
  return payload
}

function formatValue(field: { field_type: TemplateFieldType }, value: StructuredValue): string {
  if (value === null || value === undefined || value === '') return ''
  if (Array.isArray(value)) return value.join(field.field_type === 'steps' ? '\n' : ', ')
  if (field.field_type === 'boolean') return value ? 'Yes' : 'No'
  if (field.field_type === 'date') {
    const date = new Date(String(value))
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString()
  }
  return String(value)
}

// Rendering goes through the definition that travelled with the record, so an
// old version never displays against a newer template.
export function renderStructuredFields(
  definition: TemplateFieldSnapshot[] | TemplateField[] | null | undefined,
  values: StructuredValues | null | undefined
): { key: string; label: string; text: string }[] {
  if (!values) return []

  const fields = definition || []
  const rows = fields
    .slice()
    .sort((a, b) => a.display_order - b.display_order)
    .map(field => ({
      key: field.field_key,
      label: field.label,
      text: formatValue(field, values[field.field_key] ?? null),
    }))
    .filter(row => row.text !== '')

  // Answers the travelling definition no longer names — or never named, when
  // the record has no snapshot — are still shown, so data cannot go unread.
  const defined = new Set(fields.map(field => field.field_key))
  for (const [key, value] of Object.entries(values)) {
    if (defined.has(key) || !hasStructuredValue(value)) continue
    const inferred: TemplateFieldType = Array.isArray(value)
      ? 'multi_select'
      : typeof value === 'boolean' ? 'boolean' : 'short_text'
    rows.push({
      key,
      label: key.replace(/_/g, ' '),
      text: formatValue({ field_type: inferred }, value),
    })
  }

  return rows
}
