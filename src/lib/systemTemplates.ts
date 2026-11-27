import type { DocType, TemplateField, TemplateFieldType } from '../types/database'
import { DOC_TYPE_LABELS } from './templates'

// OpsMind ships exactly one system template per knowledge type. The ids are
// fixed so code, the seed migration and existing records can name the same
// template without searching by a mutable label.
export const SYSTEM_TEMPLATE_IDS: Record<DocType, string> = {
  'Technical Document': 'd0c00001-0000-4000-8000-000000000001',
  'Operational Case': 'd0c00002-0000-4000-8000-000000000002',
  'SOP': 'd0c00003-0000-4000-8000-000000000003',
  'Org Info': 'd0c00004-0000-4000-8000-000000000004',
}

export const SYSTEM_DOC_TYPES: DocType[] = [
  'Technical Document',
  'Operational Case',
  'SOP',
  'Org Info',
]

export function systemTemplateName(type: DocType): string {
  return DOC_TYPE_LABELS[type]
}

export function isSystemTemplateId(id: string | null | undefined): id is string {
  return !!id && (Object.values(SYSTEM_TEMPLATE_IDS) as string[]).includes(id)
}

export function systemTemplateIdFor(type: DocType): string {
  return SYSTEM_TEMPLATE_IDS[type]
}

export interface CoreFieldSeed {
  field_key: string
  label: string
  field_type: TemplateFieldType
  help_text: string | null
  required: boolean
}

// The frozen questions of each type.
export const CORE_FIELD_SEEDS: Record<DocType, CoreFieldSeed[]> = {
  'Technical Document': [
    {
      field_key: 'technical_information',
      label: 'Technical Information',
      field_type: 'long_text',
      help_text: 'Detailed technical information about device operation, configuration, connections, installation and technical usage. Example: connecting a Hikvision interactive display to a Mini PC using HDMI for video and USB for touch.',
      required: true,
    },
    {
      field_key: 'compatibility_limitations',
      label: 'Compatibility & Limitations',
      field_type: 'long_text',
      help_text: 'Supported operating systems, firmware and driver compatibility, hardware requirements, and known technical limitations. Example: supported Windows versions, required drivers, and known compatibility restrictions.',
      required: false,
    },
  ],
  'Operational Case': [
    {
      field_key: 'problem',
      label: 'Problem',
      field_type: 'long_text',
      help_text: 'What actually happened? Example: the interactive display shows an image, but touch functionality is not working.',
      required: true,
    },
    {
      field_key: 'findings',
      label: 'Findings',
      field_type: 'long_text',
      help_text: 'Inspection findings, diagnosis, and identified root cause when known. Example: the USB touch cable was found to be damaged.',
      required: false,
    },
    {
      field_key: 'actions_taken',
      label: 'Actions Taken',
      field_type: 'steps',
      help_text: 'Actions actually performed to resolve the problem, one per line. Example: replaced the USB cable and reconnected the display.',
      required: true,
    },
    {
      field_key: 'result_verification',
      label: 'Result & Verification',
      field_type: 'long_text',
      help_text: 'Final outcome and how the result was verified. Example: touch functionality was restored and successfully tested.',
      required: false,
    },
  ],
  'SOP': [
    {
      field_key: 'purpose_scope',
      label: 'Purpose & Scope',
      field_type: 'long_text',
      help_text: 'Why the procedure exists and where or to whom it applies. Example: standardize the process of receiving customer devices for maintenance.',
      required: true,
    },
    {
      field_key: 'requirements',
      label: 'Requirements',
      field_type: 'long_text',
      help_text: 'Required information, prerequisites, tools, and materials before starting. Example: customer details, device serial number, computer, and intake form.',
      required: false,
    },
    {
      field_key: 'procedure_steps',
      label: 'Procedure Steps',
      field_type: 'steps',
      help_text: 'Ordered instructions describing how to perform the procedure. Example: register the device, inspect its condition, photograph it, and record the reported issue.',
      required: true,
    },
    {
      field_key: 'warnings_notes',
      label: 'Warnings & Notes',
      field_type: 'long_text',
      help_text: 'Important precautions, warnings, and operational notes. Example: never accept a device without documenting its external condition.',
      required: false,
    },
  ],
  'Org Info': [
    {
      field_key: 'information',
      label: 'Information',
      field_type: 'long_text',
      help_text: 'The actual organizational information, policy, or internal instructions. Example: YAS warranty policy for Hikvision products.',
      required: true,
    },
    {
      field_key: 'responsible_contact',
      label: 'Responsible Contact',
      field_type: 'short_text',
      help_text: 'The responsible department, role, or person. Example: Technical Support Manager.',
      required: false,
    },
    {
      field_key: 'related_references',
      label: 'Related References',
      field_type: 'long_text',
      help_text: 'Related documents, policies, and procedures. Example: supplier warranty terms and the device replacement SOP.',
      required: false,
    },
  ],
}

// Retired core keys. Old records still hold answers under them.
export const LEGACY_CORE_FIELD_KEYS: string[] = [
  'technical_specifications', 'symptoms_indicators', 'diagnostic_procedure',
  'technical_solution', 'applicable_versions',
  'problem_description', 'observed_symptoms', 'diagnosis', 'root_cause',
  'resolution', 'verification_result',
  'purpose', 'scope', 'prerequisites', 'required_tools_materials',
  'procedure_steps', 'warnings_safety_notes',
  'topic_category', 'responsible_department', 'responsible_person',
  'related_procedures_documents',
]

export function isLegacyCoreFieldKey(fieldKey: string): boolean {
  return LEGACY_CORE_FIELD_KEYS.some(key => key.toLowerCase() === fieldKey.toLowerCase())
}

// Old records still name these, so they count as core rather than editable.
function isCoreKeyAnywhere(fieldKey: string): boolean {
  return (
    SYSTEM_DOC_TYPES.some(type => isCoreFieldKey(type, fieldKey)) ||
    isLegacyCoreFieldKey(fieldKey)
  )
}

export function coreFieldSeeds(type: DocType): CoreFieldSeed[] {
  return CORE_FIELD_SEEDS[type]
}

export function coreFieldKeys(type: DocType): string[] {
  return CORE_FIELD_SEEDS[type].map(seed => seed.field_key)
}

export function isCoreFieldKey(type: DocType, fieldKey: string): boolean {
  return CORE_FIELD_SEEDS[type].some(seed => seed.field_key.toLowerCase() === fieldKey.toLowerCase())
}

export function isReservedFieldKey(type: DocType, fieldKey: string): boolean {
  if (isCoreFieldKey(type, fieldKey)) return true
  // Another type's core key would change meaning when a record is re-typed.
  if (SYSTEM_DOC_TYPES.some(other => other !== type && isCoreFieldKey(other, fieldKey))) return true
  // A retired key still names answers that are already stored.
  return isLegacyCoreFieldKey(fieldKey)
}

// Core rows from the seeds, in seed order.
export function coreFieldsAsFields(type: DocType): TemplateField[] {
  return CORE_FIELD_SEEDS[type].map((seed, index) => ({
    field_key: seed.field_key,
    label: seed.label,
    field_type: seed.field_type,
    help_text: seed.help_text,
    required: seed.required,
    display_order: index + 1,
    options: [],
    is_core: true,
    retired_at: null,
  }))
}

export function customFieldDisplayOrder(fields: TemplateField[]): number {
  return fields.reduce((max, field) => Math.max(max, field.display_order), 0) + 1
}

export function splitCoreAndCustom(fields: TemplateField[]): { core: TemplateField[]; custom: TemplateField[] } {
  const isCore = (field: TemplateField) => field.is_core === true || isCoreKeyAnywhere(field.field_key)
  return {
    core: fields.filter(isCore).sort((a, b) => a.display_order - b.display_order),
    custom: fields.filter(field => !isCore(field)).sort((a, b) => a.display_order - b.display_order),
  }
}

export function isFieldRetired(field: TemplateField): boolean {
  return !!field.retired_at
}

export function activeFields(fields: TemplateField[]): TemplateField[] {
  return fields
    .filter(field => !isFieldRetired(field))
    .slice()
    .sort((a, b) => a.display_order - b.display_order)
}
