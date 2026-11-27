import { supabase } from '../lib/supabase'
import { canAuthorFlow, PERMISSIONS, type Permission } from '../lib/permissions'
import { requirePermission } from '../lib/session'
import { isFlowsSchemaMissing, publicationIssues } from '../lib/flows'
import type {
  DeviceCategory,
  DocStatus,
  DocType,
  FlowDefinition,
  TroubleshootingFlow,
  TroubleshootingFlowVersion,
  UserRole,
} from '../types/database'

const FLOW_COLUMNS = 'id, name, description, category, device_id, device_category, objective, status, revision, current_version_id, definition, created_by, updated_by, created_at, updated_at, published_at, retired_at'
const VERSION_COLUMNS = 'id, flow_id, version, definition, step_count, published_by, published_at, notes'
const REFERENCE_COLUMNS = 'id, title, type, status'

export interface FlowInput {
  name: string
  description?: string | null
  category?: string
  device_id?: string | null
  device_category?: DeviceCategory | null
  objective?: string | null
  definition?: FlowDefinition
}

export interface FlowQuery {
  search?: string
  category?: string
  deviceCategory?: DeviceCategory
}

// A knowledge step names documents. The executor may not be allowed to open
// them, so a reference either resolves to this minimum or stays hidden.
export interface ResolvedReference {
  id: string
  title: string
  type: DocType
  status: DocStatus
}

interface FlowActor {
  id: string
  role: UserRole
}

function requireFlowPermission(permission: Permission, message: string): Promise<FlowActor> {
  return requirePermission(permission, message)
}

async function loadFlow(id: string): Promise<TroubleshootingFlow> {
  const { data, error } = await supabase
    .from('troubleshooting_flows')
    .select(FLOW_COLUMNS)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('That troubleshooting flow does not exist or is not visible to you.')
  return data as TroubleshootingFlow
}

// The database enforces this again; failing here gives the user the sentence
// instead of a policy violation.
function assertMayAuthor(actor: FlowActor, flow: TroubleshootingFlow, action: string): void {
  if (!canAuthorFlow({ role: actor.role, id: actor.id }, flow.created_by)) {
    throw new Error(`You can ${action} only the troubleshooting flows you created.`)
  }
}

export async function getFlows(query: FlowQuery = {}): Promise<TroubleshootingFlow[]> {
  const actor = await requireFlowPermission(
    PERMISSIONS.VIEW_TROUBLESHOOTING_FLOWS,
    'Your role cannot read troubleshooting flows.',
  )

  let select: any = supabase.from('troubleshooting_flows').select(FLOW_COLUMNS)
  if (actor.role === 'Support Agent') {
    // Agents work from the live catalogue; drafts stay with their authors.
    select = select.eq('status', 'Published')
  }
  if (query.category?.trim()) select = select.eq('category', query.category.trim())
  if (query.deviceCategory) select = select.eq('device_category', query.deviceCategory)

  const { data, error } = await select.order('name', { ascending: true })
  if (error) throw error

  const term = query.search?.trim().toLowerCase()
  if (!term) return (data || []) as TroubleshootingFlow[]
  return ((data || []) as TroubleshootingFlow[]).filter(flow =>
    [flow.name, flow.description, flow.category].some(value => (value || '').toLowerCase().includes(term)),
  )
}

export async function getFlowById(id: string): Promise<TroubleshootingFlow> {
  await requireFlowPermission(PERMISSIONS.VIEW_TROUBLESHOOTING_FLOWS, 'Your role cannot read troubleshooting flows.')
  return loadFlow(id)
}

export async function getFlowVersions(flowId: string): Promise<TroubleshootingFlowVersion[]> {
  await requireFlowPermission(PERMISSIONS.VIEW_TROUBLESHOOTING_FLOWS, 'Your role cannot read troubleshooting flows.')

  const { data, error } = await supabase
    .from('troubleshooting_flow_versions')
    .select(VERSION_COLUMNS)
    .eq('flow_id', flowId)
    .order('version', { ascending: false })

  if (isFlowsSchemaMissing(error)) return []
  if (error) throw error
  return (data || []) as TroubleshootingFlowVersion[]
}

// Runs always read the version they started on, never the live draft.
export async function getPublishedVersion(
  flowId: string,
  versionId: string,
): Promise<TroubleshootingFlowVersion | null> {
  const { data, error } = await supabase
    .from('troubleshooting_flow_versions')
    .select(VERSION_COLUMNS)
    .eq('flow_id', flowId)
    .eq('id', versionId)
    .maybeSingle()

  if (isFlowsSchemaMissing(error)) return null
  if (error) throw error
  return (data as TroubleshootingFlowVersion) || null
}

export async function createFlow(input: FlowInput): Promise<TroubleshootingFlow> {
  const actor = await requireFlowPermission(
    PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS,
    'Your role cannot create troubleshooting flows.',
  )
  const name = input.name.trim()
  if (name.length < 3) throw new Error('Give the flow a name of at least 3 characters.')

  const { data, error } = await supabase
    .from('troubleshooting_flows')
    .insert({
      name,
      description: input.description?.trim() || null,
      category: (input.category || 'General').trim(),
      device_id: input.device_id || null,
      device_category: input.device_category || null,
      objective: input.objective?.trim() || null,
      definition: input.definition || { start_step_id: null, steps: [] },
      status: 'Draft',
      revision: 0,
      current_version_id: null,
      created_by: actor.id,
    })
    .select(FLOW_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingFlow
}

// Metadata and the editable definition. Status, revision and the version
// pointer belong to publish and retire, never to a save.
export async function updateFlow(id: string, updates: Partial<FlowInput>): Promise<TroubleshootingFlow> {
  const actor = await requireFlowPermission(
    PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS,
    'Your role cannot edit troubleshooting flows.',
  )
  const flow = await loadFlow(id)
  assertMayAuthor(actor, flow, 'edit')

  const payload: Record<string, unknown> = { updated_by: actor.id }
  if (updates.name !== undefined) {
    const name = updates.name.trim()
    if (name.length < 3) throw new Error('Give the flow a name of at least 3 characters.')
    payload.name = name
  }
  if (updates.description !== undefined) payload.description = updates.description?.trim() || null
  if (updates.category !== undefined) payload.category = (updates.category || 'General').trim()
  if (updates.device_id !== undefined) payload.device_id = updates.device_id || null
  if (updates.device_category !== undefined) payload.device_category = updates.device_category || null
  if (updates.objective !== undefined) payload.objective = updates.objective?.trim() || null
  if (updates.definition !== undefined) payload.definition = updates.definition

  const { data, error } = await supabase
    .from('troubleshooting_flows')
    .update(payload)
    .eq('id', id)
    .select(FLOW_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingFlow
}

// Publication is one database transaction: the frozen version and the pointer
// on the flow are written together.
export async function publishFlow(id: string, notes?: string): Promise<TroubleshootingFlow> {
  const actor = await requireFlowPermission(
    PERMISSIONS.PUBLISH_TROUBLESHOOTING_FLOWS,
    'Your role cannot publish troubleshooting flows.',
  )
  const flow = await loadFlow(id)
  assertMayAuthor(actor, flow, 'publish')

  const blocking = publicationIssues(flow.definition)
  if (blocking.length > 0) throw new Error(`This flow is not ready: ${blocking.join(' ')}`)

  const { data, error } = await supabase.rpc('publish_troubleshooting_flow', {
    p_flow_id: id,
    p_notes: notes?.trim() || null,
  })
  if (error) throw error
  return (Array.isArray(data) ? data[0] : data) as TroubleshootingFlow
}

export async function retireFlow(id: string): Promise<TroubleshootingFlow> {
  const actor = await requireFlowPermission(
    PERMISSIONS.RETIRE_TROUBLESHOOTING_FLOWS,
    'Your role cannot retire troubleshooting flows.',
  )
  const flow = await loadFlow(id)
  assertMayAuthor(actor, flow, 'retire')
  if (flow.status === 'Retired') throw new Error('That flow is already retired.')

  const { data, error } = await supabase
    .from('troubleshooting_flows')
    .update({ status: 'Retired', updated_by: actor.id })
    .eq('id', id)
    .select(FLOW_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingFlow
}

export async function deleteFlow(id: string): Promise<void> {
  await requireFlowPermission(
    PERMISSIONS.DELETE_TROUBLESHOOTING_FLOWS,
    'Only an Admin can delete a troubleshooting flow.',
  )
  const flow = await loadFlow(id)
  if (flow.status !== 'Draft') {
    throw new Error('A flow that was published keeps its history. Retire it instead of deleting it.')
  }

  const { error } = await supabase.from('troubleshooting_flows').delete().eq('id', id)
  if (error) throw error
}

export async function getFlowCategories(): Promise<string[]> {
  const { data, error } = await supabase.from('troubleshooting_flows').select('category')
  if (isFlowsSchemaMissing(error)) return []
  if (error) throw error
  return [...new Set((data || []).map(row => row.category as string))].sort()
}

// Resolved under the caller's own row security: nothing here reaches the
// database with a privileged key, and a document the user cannot open returns
// no title, no snippet and no identifier beyond the id the flow already names.
export async function resolveKnowledgeReferences(
  documentIds: string[],
): Promise<{ resolved: ResolvedReference[]; hiddenIds: string[] }> {
  const ids = [...new Set(documentIds.filter(Boolean))]
  if (ids.length === 0) return { resolved: [], hiddenIds: [] }

  const { data, error } = await supabase
    .from('documents')
    .select(REFERENCE_COLUMNS)
    .in('id', ids)

  if (error) throw error
  const resolved = (data || []) as ResolvedReference[]
  const visible = new Set(resolved.map(row => row.id))
  return { resolved, hiddenIds: ids.filter(id => !visible.has(id)) }
}
