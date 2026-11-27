import type { DocType, TemplateFieldType, TemplateStatus } from '../types/database'

export const DOC_TYPES: DocType[] = ['SOP', 'Technical Document', 'Operational Case', 'Org Info']

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  'SOP': 'SOP',
  'Technical Document': 'Technical Document',
  'Operational Case': 'Operational Case',
  'Org Info': 'Organizational Information',
}

// The database enum keeps 'Org Info'; only the displayed label changes.
export const docTypeLabel = (type: string | null | undefined): string =>
  DOC_TYPE_LABELS[type as DocType] ?? type ?? ''

export const DOC_TYPE_PLURAL_LABELS: Record<DocType, string> = {
  SOP: 'SOPs',
  'Technical Document': 'Technical Documents',
  'Operational Case': 'Operational Cases',
  'Org Info': 'Organizational Information',
}

export const docTypePluralLabel = (type: string | null | undefined): string =>
  DOC_TYPE_PLURAL_LABELS[type as DocType] ?? type ?? ''

export const TEMPLATE_STATUSES: TemplateStatus[] = ['Draft', 'Published', 'Retired']

export const TEMPLATE_STATUS_STYLES: Record<TemplateStatus, string> = {
  Draft: 'bg-slate-100 text-slate-600',
  Published: 'bg-emerald-50 text-emerald-700',
  Retired: 'bg-amber-50 text-amber-700',
}

export const FIELD_TYPE_STYLES: Record<TemplateFieldType, string> = {
  short_text: 'bg-blue-50 text-blue-700',
  long_text: 'bg-indigo-50 text-indigo-700',
  number: 'bg-cyan-50 text-cyan-700',
  date: 'bg-violet-50 text-violet-700',
  boolean: 'bg-teal-50 text-teal-700',
  single_select: 'bg-fuchsia-50 text-fuchsia-700',
  multi_select: 'bg-pink-50 text-pink-700',
  url: 'bg-sky-50 text-sky-700',
  steps: 'bg-orange-50 text-orange-700',
}

export const TEMPLATES_UNAVAILABLE_MESSAGE =
  ' '

export const SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE =
  ' '
