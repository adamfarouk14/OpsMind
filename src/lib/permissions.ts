import type { UserRole } from '../types/database'

// Single source of truth for OpsMind authorization, mirroring
// OPSMIND_ROLE_PERMISSIONS.md. Nothing here replaces a database check: RLS
// and the Edge Functions enforce the same rules independently.

export const ROLE_NAMES = ['Admin', 'Manager', 'Support Agent'] as const

export function isValidRole(role: unknown): role is UserRole {
  return typeof role === 'string' && (ROLE_NAMES as readonly string[]).includes(role)
}

export const PERMISSIONS = {
  // User management - Admin only
  MANAGE_USERS: 'manage_users',
  ASSIGN_ROLES: 'assign_roles',
  ACTIVATE_USERS: 'activate_users',
  DEACTIVATE_USERS: 'deactivate_users',

  // System governance - Admin only
  MANAGE_SYSTEM_SETTINGS: 'manage_system_settings',
  VIEW_AUDIT_LOGS: 'view_audit_logs',
  VIEW_SYSTEM_REPORTS: 'view_system_reports',

  // Documents
  CREATE_DOCUMENTS: 'create_documents',
  EDIT_OWN_DOCUMENTS: 'edit_own_documents',
  EDIT_SUPERVISED_DOCUMENTS: 'edit_supervised_documents',
  HARD_DELETE_DOCUMENTS: 'hard_delete_documents',
  VIEW_DOCUMENTS: 'view_documents',
  UPLOAD_DOCUMENTS: 'upload_documents',
  VIEW_VERSION_HISTORY: 'view_version_history',
  CREATE_VERSION: 'create_version',

  // Workflow and approvals
  SUBMIT_FOR_APPROVAL: 'submit_for_approval',
  REVIEW_DOCUMENTS: 'review_documents',
  APPROVE_DOCUMENTS: 'approve_documents',
  REJECT_DOCUMENTS: 'reject_documents',
  MANAGE_WORKFLOWS: 'manage_workflows',

  // Knowledge
  VIEW_SOPS: 'view_sops',
  MANAGE_SOPS: 'manage_sops',
  SEARCH_KNOWLEDGE: 'search_knowledge',
  USE_AI_ASSISTANT: 'use_ai_assistant',

  // Templates: governing the catalogue is Admin only, using a published
  // template belongs to every authoring role.
  VIEW_TEMPLATES: 'view_templates',
  MANAGE_TEMPLATES: 'manage_templates',

  // Operational cases
  CREATE_CASES: 'create_cases',
  EDIT_OWN_CASES: 'edit_own_cases',
  VIEW_ALL_CASES: 'view_all_cases',
  MANAGE_CASES: 'manage_cases',

  // Devices
  VIEW_DEVICES: 'view_devices',
  MANAGE_DEVICES: 'manage_devices',
  DELETE_DEVICES: 'delete_devices',
  LINK_DEVICES: 'link_devices',

  // Notifications and reports
  VIEW_OWN_NOTIFICATIONS: 'view_own_notifications',
  VIEW_TEAM_REPORTS: 'view_team_reports',

  // Guided troubleshooting. Authoring, publishing and retiring are elevated;
  // running a published flow and reading one's own runs belong to everyone.
  VIEW_TROUBLESHOOTING_FLOWS: 'view_troubleshooting_flows',
  MANAGE_TROUBLESHOOTING_FLOWS: 'manage_troubleshooting_flows',
  PUBLISH_TROUBLESHOOTING_FLOWS: 'publish_troubleshooting_flows',
  RETIRE_TROUBLESHOOTING_FLOWS: 'retire_troubleshooting_flows',
  DELETE_TROUBLESHOOTING_FLOWS: 'delete_troubleshooting_flows',
  RUN_TROUBLESHOOTING_FLOWS: 'run_troubleshooting_flows',
  VIEW_TROUBLESHOOTING_RUNS: 'view_troubleshooting_runs',
  VIEW_ALL_TROUBLESHOOTING_RUNS: 'view_all_troubleshooting_runs',
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  Admin: [
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.ASSIGN_ROLES,
    PERMISSIONS.ACTIVATE_USERS,
    PERMISSIONS.DEACTIVATE_USERS,

    PERMISSIONS.MANAGE_SYSTEM_SETTINGS,
    PERMISSIONS.VIEW_AUDIT_LOGS,
    PERMISSIONS.VIEW_SYSTEM_REPORTS,
    PERMISSIONS.VIEW_TEAM_REPORTS,
    PERMISSIONS.MANAGE_WORKFLOWS,

    // Admin also contributes knowledge, so it holds the ordinary authoring
    // permissions. Governance powers above are the ones no other role gets.
    PERMISSIONS.CREATE_DOCUMENTS,
    PERMISSIONS.EDIT_OWN_DOCUMENTS,
    PERMISSIONS.EDIT_SUPERVISED_DOCUMENTS,
    PERMISSIONS.HARD_DELETE_DOCUMENTS,
    PERMISSIONS.VIEW_DOCUMENTS,
    PERMISSIONS.UPLOAD_DOCUMENTS,
    PERMISSIONS.VIEW_VERSION_HISTORY,
    PERMISSIONS.CREATE_VERSION,

    PERMISSIONS.SUBMIT_FOR_APPROVAL,
    PERMISSIONS.REVIEW_DOCUMENTS,
    PERMISSIONS.APPROVE_DOCUMENTS,
    PERMISSIONS.REJECT_DOCUMENTS,

    PERMISSIONS.VIEW_SOPS,
    PERMISSIONS.MANAGE_SOPS,
    PERMISSIONS.SEARCH_KNOWLEDGE,
    PERMISSIONS.USE_AI_ASSISTANT,

    PERMISSIONS.VIEW_TEMPLATES,
    PERMISSIONS.MANAGE_TEMPLATES,

    PERMISSIONS.CREATE_CASES,
    PERMISSIONS.EDIT_OWN_CASES,
    PERMISSIONS.VIEW_ALL_CASES,
    PERMISSIONS.MANAGE_CASES,

    PERMISSIONS.VIEW_DEVICES,
    PERMISSIONS.MANAGE_DEVICES,
    PERMISSIONS.DELETE_DEVICES,
    PERMISSIONS.LINK_DEVICES,

    PERMISSIONS.VIEW_OWN_NOTIFICATIONS,

    PERMISSIONS.VIEW_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.PUBLISH_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.RETIRE_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.DELETE_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS,
    PERMISSIONS.VIEW_ALL_TROUBLESHOOTING_RUNS,
  ],

  Manager: [    PERMISSIONS.CREATE_DOCUMENTS,
    PERMISSIONS.EDIT_OWN_DOCUMENTS,
    PERMISSIONS.EDIT_SUPERVISED_DOCUMENTS,
    PERMISSIONS.VIEW_DOCUMENTS,
    PERMISSIONS.UPLOAD_DOCUMENTS,
    PERMISSIONS.VIEW_VERSION_HISTORY,
    PERMISSIONS.CREATE_VERSION,

    PERMISSIONS.SUBMIT_FOR_APPROVAL,
    PERMISSIONS.REVIEW_DOCUMENTS,
    PERMISSIONS.APPROVE_DOCUMENTS,
    PERMISSIONS.REJECT_DOCUMENTS,

    PERMISSIONS.VIEW_SOPS,
    PERMISSIONS.SEARCH_KNOWLEDGE,
    PERMISSIONS.USE_AI_ASSISTANT,

    PERMISSIONS.VIEW_TEMPLATES,

    PERMISSIONS.CREATE_CASES,
    PERMISSIONS.EDIT_OWN_CASES,
    PERMISSIONS.VIEW_ALL_CASES,
    PERMISSIONS.MANAGE_CASES,

    PERMISSIONS.VIEW_DEVICES,
    PERMISSIONS.MANAGE_DEVICES,
    PERMISSIONS.LINK_DEVICES,

    PERMISSIONS.VIEW_OWN_NOTIFICATIONS,
    PERMISSIONS.VIEW_TEAM_REPORTS,

    // Managers author and retire their own flows and oversee the runs of their
    // department; deleting a definition stays with Admin.
    PERMISSIONS.VIEW_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.PUBLISH_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.RETIRE_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS,
    PERMISSIONS.VIEW_ALL_TROUBLESHOOTING_RUNS,
  ],

  'Support Agent': [
    PERMISSIONS.CREATE_DOCUMENTS,
    PERMISSIONS.EDIT_OWN_DOCUMENTS,
    PERMISSIONS.VIEW_DOCUMENTS,
    PERMISSIONS.UPLOAD_DOCUMENTS,
    PERMISSIONS.VIEW_VERSION_HISTORY,
    PERMISSIONS.CREATE_VERSION,

    PERMISSIONS.SUBMIT_FOR_APPROVAL,

    PERMISSIONS.VIEW_SOPS,
    PERMISSIONS.SEARCH_KNOWLEDGE,
    PERMISSIONS.USE_AI_ASSISTANT,

    PERMISSIONS.VIEW_TEMPLATES,

    PERMISSIONS.CREATE_CASES,
    PERMISSIONS.EDIT_OWN_CASES,

    // Agents read the catalogue and link their own work; the database
    // restricts which documents that actually covers.
    PERMISSIONS.VIEW_DEVICES,
    PERMISSIONS.LINK_DEVICES,

    PERMISSIONS.VIEW_OWN_NOTIFICATIONS,

    // Agents run flows and read back their own history; authoring and
    // publication never reach them.
    PERMISSIONS.VIEW_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS,
  ],
}

export function getRolePermissions(role: UserRole | null | undefined): Permission[] {
  if (!role) return []
  return ROLE_PERMISSIONS[role] ?? []
}

export function roleHasPermission(role: UserRole | null | undefined, permission: Permission): boolean {
  return getRolePermissions(role).includes(permission)
}

export function roleHasAny(role: UserRole | null | undefined, permissions: Permission[]): boolean {
  return permissions.some(permission => roleHasPermission(role, permission))
}

export function roleHasAll(role: UserRole | null | undefined, permissions: Permission[]): boolean {
  return permissions.every(permission => roleHasPermission(role, permission))
}

export interface PermissionSubject {
  role: UserRole | null | undefined
  id?: string
}

// Ownership-aware checks. A role alone is never enough to touch someone
// else's record.
export function canEditRecord(subject: PermissionSubject, ownerId: string | null | undefined): boolean {
  if (roleHasPermission(subject.role, PERMISSIONS.EDIT_OWN_DOCUMENTS) && subject.id && subject.id === ownerId) return true
  return roleHasPermission(subject.role, PERMISSIONS.EDIT_SUPERVISED_DOCUMENTS)
}

export function canViewRecord(subject: PermissionSubject, ownerId: string | null | undefined, status: string): boolean {
  if (subject.role === 'Admin' || subject.role === 'Manager') return true
  if (subject.id && subject.id === ownerId) return true
  return status === 'Approved'
}

// Admin decides any submission, including one they authored. A Manager still
// may not review content that came from their own account.
export function canReviewRecord(
  subject: PermissionSubject,
  record: { owner_id?: string | null; author_id?: string | null },
): boolean {
  if (!roleHasAny(subject.role, [PERMISSIONS.APPROVE_DOCUMENTS])) return false
  if (subject.role === 'Admin') return true
  if (subject.id && (subject.id === record.owner_id || subject.id === record.author_id)) return false
  return true
}

export function canHardDelete(subject: PermissionSubject): boolean {
  return roleHasPermission(subject.role, PERMISSIONS.HARD_DELETE_DOCUMENTS)
}

// Documents the signed-in user may actually act on as a reviewer. Shared by
// the Approvals page, the dashboard card and the sidebar badge so the numbers
// never disagree.
export function reviewableDocuments<T extends { status?: string; owner_id?: string | null }>(
  subject: PermissionSubject,
  documents: T[],
): T[] {
  return documents.filter(
    doc => doc.status === 'In Review' && canReviewRecord(subject, doc),
  )
}

export type ReviewableRevision = {
  author_id?: string | null
  document?: { owner_id?: string | null } | null
}

// A proposed new version is reviewed under the same rule; the author of the
// revision is the person whose submission it is.
export function reviewableRevisions<T extends ReviewableRevision>(
  subject: PermissionSubject,
  revisions: T[],
): T[] {
  return revisions.filter(rev =>
    canReviewRecord(subject, { owner_id: rev.document?.owner_id, author_id: rev.author_id }),
  )
}

// The complete review queue quoted by the sidebar badge, the dashboard cards
// and the approvals page, so all three show one number for one dataset.
export function pendingReviewCount(
  subject: PermissionSubject,
  documents: Array<{ status?: string; owner_id?: string | null }>,
  revisions: ReviewableRevision[],
): number {
  return reviewableDocuments(subject, documents).length + reviewableRevisions(subject, revisions).length
}

// Mirrors public.can_author_flow(): a Manager governs the flows their own
// account created, Admin governs every flow, and nobody else governs any.
export function canAuthorFlow(subject: PermissionSubject, createdBy: string | null | undefined): boolean {
  if (!roleHasPermission(subject.role, PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS)) return false
  if (subject.role === 'Admin') return true
  return Boolean(subject.id && subject.id === createdBy)
}
