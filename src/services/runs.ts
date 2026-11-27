import { supabase } from '../lib/supabase'
import { PERMISSIONS, type Permission } from '../lib/permissions'
import { requirePermission, type Actor } from '../lib/session'
import {
  MAX_RUN_STEPS,
  describePath,
  findStep,
  isFlowsSchemaMissing,
  nextStepId,
  pathEntry,
  stepLabel,
} from '../lib/flows'
import { getFlowById, getPublishedVersion } from './flows'
import { createDocument, createDocumentVersion } from './documents'
import { isDevicesSchemaMissing, syncDocumentDevices } from './devices'
import {
  getSystemTemplateForType,
  isTemplatesSchemaMissing,
  prepareStructuredPayload,
  snapshotFields,
  validateStructuredValues,
} from './templates'
import { activeFields, coreFieldsAsFields } from '../lib/systemTemplates'
import type {
  FlowDefinition,
  FlowPathEntry,
  FlowRunStatus,
  RunDetail,
  RunWithAuthor,
  StructuredValues,
  TemplateField,
  TroubleshootingFlow,
  TroubleshootingFlowVersion,
  TroubleshootingRun,
} from '../types/database'

const RUN_COLUMNS = 'id, flow_id, flow_version_id, run_by, device_id, status, started_at, completed_at, current_step_id, path, outcome_step_id, outcome, result_summary, notes, case_document_id'
const RUN_WITH_AUTHOR = `${RUN_COLUMNS}, users:run_by ( name, initials, avatar_color )`

export interface RunQuery {
  status?: FlowRunStatus
  flowId?: string
}

export interface ProgressInput {
  path: FlowPathEntry[]
  current_step_id: string | null
  notes?: string | null
}

export interface CompletionInput {
  outcome_step_id: string
  result_summary?: string | null
  notes?: string | null
}

export interface CaseInput {
  title?: string | null
  problem?: string | null
  findings?: string | null
  // Folded into findings, no longer its own field.
  root_cause?: string | null
  actions_taken?: string[] | null
  result_verification?: string | null
  device_ids?: string[]
}

export interface CaseResult {
  documentId: string
  code: string
  warning: string | null
}

function requireRunPermission(permission: Permission, message: string): Promise<Actor> {
  return requirePermission(permission, message)
}

// The published version, not the live draft, is what a run reads and writes
// against: a flow edited after the run started must not move the path.
async function loadPinnedVersion(run: TroubleshootingRun): Promise<TroubleshootingFlowVersion> {
  const version = await getPublishedVersion(run.flow_id, run.flow_version_id)
  if (!version) throw new Error('The published version this run was built on is no longer readable.')
  return version
}

async function loadPinnedDefinition(run: TroubleshootingRun): Promise<FlowDefinition> {
  return (await loadPinnedVersion(run)).definition
}

async function loadRun(id: string): Promise<TroubleshootingRun> {
  const { data, error } = await supabase
    .from('troubleshooting_runs')
    .select(RUN_COLUMNS)
    .eq('id', id)
    .maybeSingle()

  if (isFlowsSchemaMissing(error)) throw new Error('Guided Troubleshooting is not set up yet.')
  if (error) throw error
  if (!data) throw new Error('That troubleshooting run does not exist or is not visible to you.')
  return data as TroubleshootingRun
}

async function isDeviceVisible(deviceId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('devices')
      .select('id')
      .eq('id', deviceId)
      .maybeSingle()
    if (error) throw error
    return Boolean(data)
  } catch (err) {
    if (isDevicesSchemaMissing(err)) return false
    throw err
  }
}

function assertExecutor(actor: Actor, run: TroubleshootingRun): void {
  if (run.run_by !== actor.id) throw new Error('Only the person who started a run can change it.')
  if (run.status !== 'In Progress') throw new Error('A finished run keeps its recorded path.')
}

// A stored path may only name steps of the pinned version and cannot grow past
// the loop bound, which is what keeps a cyclic flow walkable but finite.
function assertPath(definition: FlowDefinition, path: FlowPathEntry[]): void {
  const unknown = [...new Set(path.map(entry => entry.step_id).filter(id => !findStep(definition, id)))]
  if (unknown.length > 0) {
    throw new Error(`The path records steps that are not in this flow version: ${unknown.join(', ')}.`)
  }
  if (path.length > MAX_RUN_STEPS) {
    throw new Error(`A run cannot record more than ${MAX_RUN_STEPS} steps.`)
  }
}

export async function startRun(
  flowId: string,
  input: { deviceId?: string | null } = {},
): Promise<TroubleshootingRun> {
  const actor = await requireRunPermission(
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    'Your role cannot run troubleshooting flows.',
  )
  const flow = await getFlowById(flowId)
  if (flow.status !== 'Published') throw new Error('Only a published flow can be run.')
  if (!flow.current_version_id) throw new Error('That flow has no published version to run yet.')

  const version = await getPublishedVersion(flow.id, flow.current_version_id)
  if (!version) throw new Error('The published version of this flow is not readable.')
  const startStep = findStep(version.definition, version.definition.start_step_id)
  if (!startStep) throw new Error('The published version of this flow has no usable start step.')

  let deviceId: string | null = null
  if (input.deviceId) {
    if (!(await isDeviceVisible(input.deviceId))) {
      throw new Error('That device is not visible to you, so the run cannot be linked to it.')
    }
    deviceId = input.deviceId
  } else if (flow.device_id && (await isDeviceVisible(flow.device_id))) {
    // A flow can name a device this executor may not open; the run still starts,
    // only without that link.
    deviceId = flow.device_id
  }

  const { data, error } = await supabase
    .from('troubleshooting_runs')
    .insert({
      flow_id: flow.id,
      flow_version_id: version.id,
      // Ownership comes from the session, never from the request body.
      run_by: actor.id,
      device_id: deviceId,
      status: 'In Progress',
      current_step_id: startStep.id,
      path: [],
    })
    .select(RUN_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingRun
}

export async function getRun(id: string): Promise<TroubleshootingRun> {
  await requireRunPermission(PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS, 'Your role cannot read troubleshooting runs.')
  return loadRun(id)
}

export async function getRunDetail(id: string): Promise<RunDetail> {
  await requireRunPermission(PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS, 'Your role cannot read troubleshooting runs.')
  const run = await loadRun(id)
  const [version, flow] = await Promise.all([loadPinnedVersion(run), getFlowById(run.flow_id)])

  return {
    ...run,
    definition: version.definition,
    flow_name: flow.name,
    flow_category: flow.category,
    version_number: version.version,
  }
}

// Saving progress stores the answers, so a resumed run restarts exactly where it
// stopped with the same branch history.
export async function saveRunProgress(id: string, input: ProgressInput): Promise<TroubleshootingRun> {
  const actor = await requireRunPermission(
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    'Your role cannot run troubleshooting flows.',
  )
  const run = await loadRun(id)
  assertExecutor(actor, run)
  const definition = await loadPinnedDefinition(run)
  assertPath(definition, input.path)

  if (input.current_step_id && !findStep(definition, input.current_step_id)) {
    throw new Error('The current step is not part of this flow version.')
  }

  const { data, error } = await supabase
    .from('troubleshooting_runs')
    .update({
      path: input.path,
      current_step_id: input.current_step_id ?? null,
      notes: input.notes?.trim() || run.notes,
    })
    .eq('id', id)
    .select(RUN_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingRun
}

export async function completeRun(id: string, input: CompletionInput): Promise<TroubleshootingRun> {
  const actor = await requireRunPermission(
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    'Your role cannot run troubleshooting flows.',
  )
  const run = await loadRun(id)
  assertExecutor(actor, run)
  const definition = await loadPinnedDefinition(run)

  const outcomeStep = findStep(definition, input.outcome_step_id)
  if (!outcomeStep || outcomeStep.type !== 'outcome') {
    throw new Error('A run must finish on an outcome step of its flow version.')
  }

  const { data, error } = await supabase
    .from('troubleshooting_runs')
    .update({
      status: 'Completed',
      completed_at: new Date().toISOString(),
      outcome_step_id: outcomeStep.id,
      outcome: outcomeStep.outcome?.trim() || stepLabel(outcomeStep),
      result_summary: input.result_summary?.trim() || null,
      notes: input.notes?.trim() || run.notes,
      current_step_id: outcomeStep.id,
    })
    .eq('id', id)
    .select(RUN_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingRun
}

export async function abandonRun(
  id: string,
  input: { result_summary?: string | null; notes?: string | null } = {},
): Promise<TroubleshootingRun> {
  const actor = await requireRunPermission(
    PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS,
    'Your role cannot run troubleshooting flows.',
  )
  const run = await loadRun(id)
  assertExecutor(actor, run)

  const { data, error } = await supabase
    .from('troubleshooting_runs')
    .update({
      status: 'Abandoned',
      completed_at: new Date().toISOString(),
      result_summary: input.result_summary?.trim() || null,
      notes: input.notes?.trim() || run.notes,
    })
    .eq('id', id)
    .select(RUN_COLUMNS)
    .single()

  if (error) throw error
  return data as TroubleshootingRun
}

export async function getMyRuns(query: RunQuery = {}): Promise<RunWithAuthor[]> {
  const actor = await requireRunPermission(PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS, 'Your role cannot read troubleshooting runs.')
  return loadRuns(query, actor.id)
}

// Row security sets the reach: a Manager gets their department, an Admin gets
// everyone. Nothing here narrows or widens that.
export async function getTeamRuns(query: RunQuery = {}): Promise<RunWithAuthor[]> {
  await requireRunPermission(
    PERMISSIONS.VIEW_ALL_TROUBLESHOOTING_RUNS,
    'Your role cannot review the runs of other people.',
  )
  return loadRuns(query, null)
}

async function loadRuns(query: RunQuery, runBy: string | null): Promise<RunWithAuthor[]> {
  let select: any = supabase.from('troubleshooting_runs').select(RUN_WITH_AUTHOR)
  if (runBy) select = select.eq('run_by', runBy)
  if (query.status) select = select.eq('status', query.status)
  if (query.flowId) select = select.eq('flow_id', query.flowId)

  const { data, error } = await select.order('started_at', { ascending: false })
  if (isFlowsSchemaMissing(error)) return []
  if (error) throw error
  return (data || []) as RunWithAuthor[]
}

// Advancing is derived from the published flow, so a client cannot record a
// transition the definition does not offer.
export function stepForward(
  definition: FlowDefinition,
  stepId: string,
  path: FlowPathEntry[],
  answerIds: string[],
): { path: FlowPathEntry[]; next_step_id: string | null } {
  const step = findStep(definition, stepId)
  if (!step) throw new Error('The step you answered is not part of this flow version.')
  return { path: [...path, pathEntry(step, answerIds)], next_step_id: nextStepId(step, answerIds) }
}

export function stepBack(path: FlowPathEntry[]): { path: FlowPathEntry[]; step_id: string | null } {
  const trimmed = path.slice(0, Math.max(path.length - 1, 0))
  return { path: trimmed, step_id: trimmed.length > 0 ? trimmed[trimmed.length - 1].step_id : null }
}

export function runNarrative(definition: FlowDefinition, run: TroubleshootingRun): string[] {
  return describePath(definition, run.path)
}

async function caseTemplateFields(): Promise<{ templateId: string | null; fields: TemplateField[] }> {
  try {
    const template = await getSystemTemplateForType('Operational Case')
    if (!template) return { templateId: null, fields: coreFieldsAsFields('Operational Case') }
    return { templateId: template.id, fields: activeFields(template.fields) }
  } catch (err) {
    if (!isTemplatesSchemaMissing(err)) throw err
    // The seeded definition is the same question set, so a record saved before
    // the template tables exist stays readable instead of losing its answers.
    return { templateId: null, fields: coreFieldsAsFields('Operational Case') }
  }
}

function caseCode(): string {
  return `OC-${Math.floor(1000 + Math.random() * 9000)}`
}

// The run supplies what it recorded; the technician supplies what a diagnostic
// path cannot know, such as the root cause found afterwards.
export function caseDraftFromRun(
  flow: TroubleshootingFlow,
  definition: FlowDefinition,
  run: TroubleshootingRun,
  input: CaseInput,
): { values: StructuredValues; narrative: string } {
  const answers = run.path
    .filter(entry => entry.answer_ids.length > 0)
    .map(entry => {
      const step = findStep(definition, entry.step_id)
      return `${stepLabel(step)} — ${entry.label}`
    })
  const actions = run.path
    .map(entry => findStep(definition, entry.step_id))
    .filter(step => step?.type === 'instruction')
    .map(step => (step?.text || stepLabel(step)).trim())
    .filter(text => text !== '')

  const narrative = [
    `Flow: ${flow.name}`,
    `Started: ${new Date(run.started_at).toLocaleString()}`,
    `Outcome: ${run.outcome || '-'}`,
    `Result: ${run.result_summary || '-'}`,
    '',
    'Path taken:',
    ...describePath(definition, run.path).map(line => `- ${line}`),
  ].join('\n')

  // Findings keeps one part per line instead of merging the answers blind.
  const authored = input.findings?.trim()
  const findings = authored || [
    answers.join('\n'),
    run.outcome ? `Diagnosis: ${run.outcome}` : '',
  ].filter(part => part !== '').join('\n')

  // A root cause typed later still has to reach the case.
  const rootCause = input.root_cause?.trim()
  const keepsRootCause = rootCause
    ? findings.toLowerCase().includes(rootCause.toLowerCase())
    : true

  return {
    values: {
      problem: input.problem?.trim() || flow.objective?.trim() || flow.description?.trim() || '',
      findings: !keepsRootCause ? `${findings}\nRoot cause: ${rootCause}` : findings,
      actions_taken: input.actions_taken?.filter(line => line.trim() !== '').map(line => line.trim()) || actions,
      result_verification: input.result_verification?.trim() || run.result_summary || '',
    },
    narrative,
  }
}

// One completed run opens one case. The unique index on the run is the authority;
// the check here keeps a repeated click from creating a stray draft.
export async function createCaseFromRun(runId: string, input: CaseInput = {}): Promise<CaseResult> {
  const actor = await requirePermission(PERMISSIONS.CREATE_DOCUMENTS, 'Your role cannot create documents.')
  const run = await loadRun(runId)
  if (run.run_by !== actor.id) throw new Error('Only the person who ran the diagnostic can open a case from it.')
  if (run.status !== 'Completed') throw new Error('A case records a solved problem, so the run has to be completed first.')
  if (run.case_document_id) throw new Error('This run already has an Operational Case.')

  const [flow, definition] = await Promise.all([
    getFlowById(run.flow_id) as Promise<TroubleshootingFlow>,
    loadPinnedDefinition(run),
  ])
  const { templateId, fields } = await caseTemplateFields()
  const draft = caseDraftFromRun(flow, definition, run, input)

  const valueErrors = validateStructuredValues(fields, draft.values)
  const firstError = Object.values(valueErrors)[0]
  if (firstError) throw new Error(firstError)

  const snapshot = snapshotFields(fields)
  const payload = prepareStructuredPayload(fields, draft.values)
  const requestedDevices = input.device_ids ?? (run.device_id ? [run.device_id] : [])
  const visibleDevices = await filterVisibleDevices(requestedDevices)

  let document: Awaited<ReturnType<typeof createDocument>> | null = null
  let lastError: unknown = null
  // The document code is unique, so a collision is retried rather than reported.
  for (let attempt = 0; attempt < 5 && !document; attempt += 1) {
    try {
      document = await createDocument({
        title: input.title?.trim() || `${flow.name} — ${run.outcome || 'Case'}`,
        code: caseCode(),
        type: 'Operational Case',
        version: 'v1.0',
        description: `Opened from guided troubleshooting flow "${flow.name}" on ${new Date(run.started_at).toLocaleString()}.`,
        content: draft.narrative,
        tags: [`Category: ${flow.category}`, 'Source: Guided Troubleshooting'],
        status: 'Draft',
        owner_id: actor.id,
        template_id: templateId,
        template_fields: snapshot,
        structured_data: payload,
      })
    } catch (err) {
      const code = (err as { code?: string })?.code
      if (code !== '23505') throw err
      lastError = err
    }
  }
  if (!document) throw new Error(`No free case code could be allocated. Try again. (${(lastError as Error)?.message ?? ''})`)

  const created = document
  await createDocumentVersion(created.id, {
    version: 'v1.0',
    author_id: actor.id,
    notes: 'Opened from a guided troubleshooting run',
    title: created.title,
    description: created.description,
    content: created.content,
    type: 'Operational Case',
    status: 'Draft',
    tags: created.tags,
    template_id: templateId,
    template_fields: snapshot,
    structured_data: payload,
  })

  const warnings: string[] = []
  if (visibleDevices.length > 0) {
    try {
      await syncDocumentDevices(created.id, visibleDevices)
    } catch (err) {
      warnings.push(`The case was created, but its device links were not: ${(err as Error).message}`)
    }
  }
  if (visibleDevices.length < requestedDevices.length) {
    warnings.push('Some requested devices are not visible to you, so they were not linked.')
  }

  // The stamp is what makes the one-case rule hold, so a failure here is reported
  // instead of swallowed: the draft exists and must not be created twice. It goes
  // through a definer RPC because a finished run is closed to ordinary updates.
  const { error: linkError } = await supabase.rpc('link_run_case', {
    p_run_id: run.id,
    p_case_document_id: created.id,
  })
  if (linkError) {
    warnings.push(
      `The case exists but could not be linked to this run (${linkError.message}). Do not open another one from this run — delete or merge this draft instead.`,
    )
  }

  return {
    documentId: created.id,
    code: created.code,
    warning: warnings.length > 0 ? warnings.join(' ') : null,
  }
}

async function filterVisibleDevices(deviceIds: string[]): Promise<string[]> {
  const unique = [...new Set(deviceIds.filter(Boolean))]
  if (unique.length === 0) return []
  const checks = await Promise.all(unique.map(async id => ((await isDeviceVisible(id)) ? id : null)))
  return checks.filter((id): id is string => id !== null)
}
