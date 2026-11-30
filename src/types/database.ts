// Database types matching Supabase schema

export type DocType = 'SOP' | 'Technical Document' | 'Operational Case' | 'Org Info'
export type DocStatus = 'Draft' | 'In Review' | 'Approved' | 'Rejected'
export type ApprovalStatus = 'Not Started' | 'Pending' | 'Approved' | 'Rejected'
export type UserRole = 'Admin' | 'Manager' | 'Support Agent'
export type UserStatus = 'Active' | 'Inactive'
export type DeviceCategory =
  | 'POS' | 'Interactive Display' | 'Printer' | 'Laptop' | 'Computer'
  | 'Monitor' | 'Barcode Scanner' | 'Mobile' | 'Server' | 'Network' | 'Software' | 'Other'
export type DeviceStatus = 'Active' | 'Archived'
export type AttachmentStatus = 'pending' | 'available'
export type TemplateStatus = 'Draft' | 'Published' | 'Retired'
export type TemplateFieldType =
  | 'short_text' | 'long_text' | 'number' | 'date' | 'boolean'
  | 'single_select' | 'multi_select' | 'url' | 'steps'
export type FlowStatus = 'Draft' | 'Published' | 'Retired'
export type FlowRunStatus = 'In Progress' | 'Completed' | 'Abandoned'
export type FlowStepType = 'question' | 'instruction' | 'knowledge' | 'outcome'

// One branch of a question step. `next_step_id: null` is an unfinished branch,
// which the builder may keep in a Draft but never publish.
export interface FlowAnswerOption {
  id: string
  label: string
  next_step_id: string | null
}

// A knowledge step points at ordinary documents; the executor reads them under
// their own authorization, so an unresolved reference is expected, not an error.
export interface FlowKnowledgeReference {
  document_id: string
}

export interface FlowStep {
  id: string
  type: FlowStepType
  title?: string | null
  text?: string | null
  outcome?: string | null
  // Question only: one answer by default, or any number of them.
  select?: 'single' | 'multi'
  options?: FlowAnswerOption[]
  references?: FlowKnowledgeReference[]
  next_step_id?: string | null
}

export interface FlowDefinition {
  start_step_id: string | null
  steps: FlowStep[]
}

// One executed step of a run. Step ids are stable, so replaying an old run
// still names the steps it actually visited.
export interface FlowPathEntry {
  step_id: string
  type: FlowStepType
  answer_ids: string[]
  label: string
}

// One answered field of a structured document. Select and step fields hold arrays.
export type StructuredValue = string | number | boolean | string[] | null
export type StructuredValues = Record<string, StructuredValue>

// Field definition copied into a version so history renders without reading
// the live template.
export interface TemplateFieldSnapshot {
  field_key: string
  label: string
  field_type: TemplateFieldType
  help_text: string | null
  required: boolean
  display_order: number
  options: string[]
}

// One stored file tied to one document or one version of it. `version_id: null`
// means the live document row, not "every version".
export interface DocumentAttachment {
  id: string
  document_id: string
  version_id: string | null
  storage_bucket: string
  storage_path: string
  uploaded_by: string
  file_name: string | null
  status: AttachmentStatus
  created_at: string
}

export interface Database {
  public: {
    Tables: {
      roles: {
        Row: {
          id: string
          name: UserRole
          description: string | null
          permissions: string[]
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: UserRole
          description?: string | null
          permissions?: string[]
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: UserRole
          description?: string | null
          permissions?: string[]
          created_at?: string
          updated_at?: string
        }
      }
      users: {
        Row: {
          id: string
          email: string
          username: string
          name: string
          password_hash: string
          role_id: string | null
          department: string
          status: UserStatus
          initials: string | null
          avatar_color: string | null
          last_active_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          email: string
          username: string
          name: string
          password_hash: string
          role_id?: string | null
          department?: string
          status?: UserStatus
          initials?: string | null
          avatar_color?: string | null
          last_active_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          username?: string
          name?: string
          password_hash?: string
          role_id?: string | null
          department?: string
          status?: UserStatus
          initials?: string | null
          avatar_color?: string | null
          last_active_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      documents: {
        Row: {
          id: string
          title: string
          code: string
          type: DocType
          version: string
          description: string | null
          content: string | null
          tags: string[]
          status: DocStatus
          owner_id: string | null
          template_id: string | null
          template_fields: TemplateFieldSnapshot[] | null
          structured_data: StructuredValues | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          code: string
          type: DocType
          version?: string
          description?: string | null
          content?: string | null
          tags?: string[]
          status?: DocStatus
          owner_id?: string | null
          template_id?: string | null
          template_fields?: TemplateFieldSnapshot[] | null
          structured_data?: StructuredValues | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          code?: string
          type?: DocType
          version?: string
          description?: string | null
          content?: string | null
          tags?: string[]
          status?: DocStatus
          owner_id?: string | null
          template_id?: string | null
          template_fields?: TemplateFieldSnapshot[] | null
          structured_data?: StructuredValues | null
          created_at?: string
          updated_at?: string
        }
      }
      document_versions: {
        Row: {
          id: string
          document_id: string
          version: string
          author_id: string | null
          notes: string | null
          created_at: string
          file_path: string | null
          file_name: string | null
          title: string | null
          description: string | null
          content: string | null
          type: string | null
          status: string | null
          tags: string[] | null
          template_id: string | null
          template_revision: number | null
          template_fields: TemplateFieldSnapshot[] | null
          structured_data: StructuredValues | null
        }
        Insert: {
          id?: string
          document_id: string
          version: string
          author_id?: string | null
          notes?: string | null
          created_at?: string
          file_path?: string | null
          file_name?: string | null
          title?: string | null
          description?: string | null
          content?: string | null
          type?: string | null
          status?: string | null
          tags?: string[] | null
          template_id?: string | null
          template_revision?: number | null
          template_fields?: TemplateFieldSnapshot[] | null
          structured_data?: StructuredValues | null
        }
        Update: {
          id?: string
          document_id?: string
          version?: string
          author_id?: string | null
          notes?: string | null
          created_at?: string
          file_path?: string | null
          file_name?: string | null
          title?: string | null
          description?: string | null
          content?: string | null
          type?: string | null
          status?: string | null
          tags?: string[] | null
          template_id?: string | null
          template_revision?: number | null
          template_fields?: TemplateFieldSnapshot[] | null
          structured_data?: StructuredValues | null
        }
      }
      approvals: {
        Row: {
          id: string
          document_id: string
          step: string
          approver_id: string | null
          status: ApprovalStatus
          date: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          document_id: string
          step: string
          approver_id?: string | null
          status?: ApprovalStatus
          date?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          document_id?: string
          step?: string
          approver_id?: string | null
          status?: ApprovalStatus
          date?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      activity_logs: {
        Row: {
          id: string
          user_id: string | null
          action: string
          target_type: string | null
          target_id: string | null
          target_title: string | null
          target_code: string | null
          details: string | null
          ip_address: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string | null
          action: string
          target_type?: string | null
          target_id?: string | null
          target_title?: string | null
          target_code?: string | null
          details?: string | null
          ip_address?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string | null
          action?: string
          target_type?: string | null
          target_id?: string | null
          target_title?: string | null
          target_code?: string | null
          details?: string | null
          ip_address?: string | null
          created_at?: string
        }
      }
      notifications: {
        Row: {
          id: string
          user_id: string
          type: string
          title: string
          message: string | null
          document_id: string | null
          is_read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          type: string
          title: string
          message?: string | null
          document_id?: string | null
          is_read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          type?: string
          title?: string
          message?: string | null
          document_id?: string | null
          is_read?: boolean
          created_at?: string
        }
      }
      devices: {
        Row: {
          id: string
          name: string
          manufacturer: string
          model_number: string
          category: DeviceCategory
          description: string | null
          specifications: string | null
          status: DeviceStatus
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          manufacturer: string
          model_number: string
          category?: DeviceCategory
          description?: string | null
          specifications?: string | null
          status?: DeviceStatus
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          manufacturer?: string
          model_number?: string
          category?: DeviceCategory
          description?: string | null
          specifications?: string | null
          status?: DeviceStatus
          created_at?: string
          updated_at?: string
        }
      }
      document_devices: {
        Row: {
          document_id: string
          device_id: string
          created_at: string
        }
        Insert: {
          document_id: string
          device_id: string
          created_at?: string
        }
        Update: {
          document_id?: string
          device_id?: string
          created_at?: string
        }
      }
      knowledge_templates: {
        Row: {
          id: string
          name: string
          knowledge_type: DocType
          description: string | null
          status: TemplateStatus
          revision: number
          published_fields: TemplateFieldSnapshot[] | null
          created_by: string | null
          created_at: string
          updated_at: string
          published_at: string | null
          retired_at: string | null
        }
        Insert: {
          id?: string
          name: string
          knowledge_type: DocType
          description?: string | null
          status?: TemplateStatus
          revision?: number
          published_fields?: TemplateFieldSnapshot[] | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          published_at?: string | null
          retired_at?: string | null
        }
        Update: {
          id?: string
          name?: string
          knowledge_type?: DocType
          description?: string | null
          status?: TemplateStatus
          revision?: number
          published_fields?: TemplateFieldSnapshot[] | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          published_at?: string | null
          retired_at?: string | null
        }
      }
      template_fields: {
        Row: {
          id: string
          template_id: string
          field_key: string
          label: string
          field_type: TemplateFieldType
          help_text: string | null
          required: boolean
          display_order: number
          options: string[]
          is_core: boolean
          retired_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          template_id: string
          field_key: string
          label: string
          field_type: TemplateFieldType
          help_text?: string | null
          required?: boolean
          display_order: number
          options?: string[]
          is_core?: boolean
          retired_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          template_id?: string
          field_key?: string
          label?: string
          field_type?: TemplateFieldType
          help_text?: string | null
          required?: boolean
          display_order?: number
          options?: string[]
          is_core?: boolean
          retired_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      document_attachments: {
        Row: {
          id: string
          document_id: string
          version_id: string | null
          storage_bucket: string
          storage_path: string
          uploaded_by: string
          file_name: string | null
          status: AttachmentStatus
          created_at: string
        }
        Insert: {
          id?: string
          document_id: string
          version_id?: string | null
          storage_bucket?: string
          storage_path: string
          uploaded_by: string
          file_name?: string | null
          status?: AttachmentStatus
          created_at?: string
        }
        Update: never
      }
      troubleshooting_flows: {
        Row: {
          id: string
          name: string
          description: string | null
          category: string
          device_id: string | null
          device_category: DeviceCategory | null
          objective: string | null
          status: FlowStatus
          revision: number
          current_version_id: string | null
          definition: FlowDefinition
          created_by: string
          updated_by: string | null
          created_at: string
          updated_at: string
          published_at: string | null
          retired_at: string | null
        }
        Insert: {
          id?: string
          name: string
          description?: string | null
          category?: string
          device_id?: string | null
          device_category?: DeviceCategory | null
          objective?: string | null
          status?: FlowStatus
          revision?: number
          current_version_id?: string | null
          definition?: FlowDefinition
          created_by: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          published_at?: string | null
          retired_at?: string | null
        }
        Update: {
          id?: string
          name?: string
          description?: string | null
          category?: string
          device_id?: string | null
          device_category?: DeviceCategory | null
          objective?: string | null
          status?: FlowStatus
          revision?: number
          current_version_id?: string | null
          definition?: FlowDefinition
          created_by?: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          published_at?: string | null
          retired_at?: string | null
        }
      }
      troubleshooting_flow_versions: {
        Row: {
          id: string
          flow_id: string
          version: number
          definition: FlowDefinition
          step_count: number
          published_by: string
          published_at: string
          notes: string | null
        }
        Insert: {
          id?: string
          flow_id: string
          version: number
          definition: FlowDefinition
          step_count: number
          published_by: string
          published_at?: string
          notes?: string | null
        }
        Update: never
      }
      troubleshooting_runs: {
        Row: {
          id: string
          flow_id: string
          flow_version_id: string
          run_by: string
          device_id: string | null
          status: FlowRunStatus
          started_at: string
          completed_at: string | null
          current_step_id: string | null
          path: FlowPathEntry[]
          outcome_step_id: string | null
          outcome: string | null
          result_summary: string | null
          notes: string | null
          case_document_id: string | null
        }
        Insert: {
          id?: string
          flow_id: string
          flow_version_id: string
          run_by: string
          device_id?: string | null
          status?: FlowRunStatus
          started_at?: string
          completed_at?: string | null
          current_step_id?: string | null
          path?: FlowPathEntry[]
          outcome_step_id?: string | null
          outcome?: string | null
          result_summary?: string | null
          notes?: string | null
          case_document_id?: string | null
        }
        Update: {
          id?: string
          flow_id?: string
          flow_version_id?: string
          run_by?: string
          device_id?: string | null
          status?: FlowRunStatus
          started_at?: string
          completed_at?: string | null
          current_step_id?: string | null
          path?: FlowPathEntry[]
          outcome_step_id?: string | null
          outcome?: string | null
          result_summary?: string | null
          notes?: string | null
          case_document_id?: string | null
        }
      }
    }
  }
}

// Helper interfaces for joined queries
export interface DocumentWithOwner {
  id: string
  title: string
  code: string
  type: DocType
  version: string
  description: string | null
  content: string | null
  tags: string[]
  status: DocStatus
  owner_id: string | null
  created_at: string
  updated_at: string
  template_id?: string | null
  template_fields?: TemplateFieldSnapshot[] | null
  structured_data?: StructuredValues | null
  users?: {
    name: string
    initials: string | null
    avatar_color: string | null
  }
}

export interface DocumentWithVersions extends DocumentWithOwner {
  versions: Database['public']['Tables']['document_versions']['Row'][]
}

export interface DocumentWithApprovals extends DocumentWithOwner {
  approvals: Database['public']['Tables']['approvals']['Row'][]
}

export interface UserWithRole {
  id: string
  email: string
  username: string
  name: string
  role_id: string | null
  department: string
  status: UserStatus
  initials: string | null
  avatar_color: string | null
  last_active_at: string | null
  created_at: string
  updated_at: string
  roles?: {
    name: UserRole
    permissions: string[]
  }
}

export interface Device {
  id: string
  name: string
  manufacturer: string
  model_number: string
  category: DeviceCategory
  description: string | null
  specifications: string | null
  status: DeviceStatus
  created_at: string
  updated_at: string
}

export interface DeviceWithDocuments extends Device {
  documents: DocumentWithOwner[]
}

export interface DocumentWithDevices extends DocumentWithOwner {
  devices: Device[]
}

export interface KnowledgeTemplate {
  id: string
  name: string
  knowledge_type: DocType
  description: string | null
  status: TemplateStatus
  created_by: string | null
  created_at: string
  updated_at: string
  retired_at: string | null
}

export interface TemplateField {
  id?: string
  template_id?: string
  field_key: string
  label: string
  field_type: TemplateFieldType
  help_text: string | null
  required: boolean
  display_order: number
  options: string[]
  // Core rows are system-owned and refused by the database guard.
  is_core?: boolean
  // Retiring keeps the row so historical snapshots still name the field.
  retired_at?: string | null
  // Editor-only: stops the label from overwriting a hand-typed key.
  labelTouched?: boolean
}

export interface TemplateWithFields extends KnowledgeTemplate {
  fields: TemplateField[]
}

export interface TroubleshootingFlow {
  id: string
  name: string
  description: string | null
  category: string
  device_id: string | null
  device_category: DeviceCategory | null
  objective: string | null
  status: FlowStatus
  revision: number
  current_version_id: string | null
  definition: FlowDefinition
  created_by: string
  updated_by: string | null
  created_at: string
  updated_at: string
  published_at: string | null
  retired_at: string | null
}

export interface TroubleshootingFlowVersion {
  id: string
  flow_id: string
  version: number
  definition: FlowDefinition
  step_count: number
  published_by: string
  published_at: string
  notes: string | null
}

export interface TroubleshootingRun {
  id: string
  flow_id: string
  flow_version_id: string
  run_by: string
  device_id: string | null
  status: FlowRunStatus
  started_at: string
  completed_at: string | null
  current_step_id: string | null
  path: FlowPathEntry[]
  outcome_step_id: string | null
  outcome: string | null
  result_summary: string | null
  notes: string | null
  case_document_id: string | null
}

export interface FlowWithDevices extends TroubleshootingFlow {
  devices: Pick<Device, 'id' | 'name' | 'manufacturer' | 'model_number'>[]
}

export interface FlowWithVersions extends TroubleshootingFlow {
  versions: TroubleshootingFlowVersion[]
}

// A run always renders with the exact version definition it started on.
export interface RunDetail extends TroubleshootingRun {
  definition: FlowDefinition
  flow_name: string
  flow_category: string
  version_number: number
}

// Run lists name the executor, which an oversight view cannot rebuild locally.
export interface RunWithAuthor extends TroubleshootingRun {
  users?: {
    name: string
    initials: string | null
    avatar_color: string | null
  } | null
}