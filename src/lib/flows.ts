// Pure Guided Troubleshooting engine: step model, validation and branch
// resolution. The same rules run again inside the database triggers, so this
// file guides the builder and never acts as the authority.

import type {
  FlowAnswerOption,
  FlowDefinition,
  FlowPathEntry,
  FlowRunStatus,
  FlowStatus,
  FlowStep,
  FlowStepType,
} from '../types/database'

export const FLOW_STEP_TYPES: FlowStepType[] = ['question', 'instruction', 'knowledge', 'outcome']

export const FLOW_STATUSES: FlowStatus[] = ['Draft', 'Published', 'Retired']

export const RUN_STATUSES: FlowRunStatus[] = ['In Progress', 'Completed', 'Abandoned']

export const FLOW_STATUS_STYLES: Record<FlowStatus, string> = {
  Draft: 'bg-slate-100 text-slate-600',
  Published: 'bg-emerald-100 text-emerald-700',
  Retired: 'bg-amber-100 text-amber-700',
}

export const RUN_STATUS_STYLES: Record<FlowRunStatus, string> = {
  'In Progress': 'bg-blue-100 text-blue-700',
  Completed: 'bg-emerald-100 text-emerald-700',
  Abandoned: 'bg-red-100 text-red-700',
}

export const STEP_TYPE_STYLES: Record<FlowStepType, string> = {
  question: 'bg-blue-100 text-blue-700',
  instruction: 'bg-slate-100 text-slate-700',
  knowledge: 'bg-purple-100 text-purple-700',
  outcome: 'bg-emerald-100 text-emerald-700',
}

export const FLOW_STEP_LABELS: Record<FlowStepType, string> = {
  question: 'Question',
  instruction: 'Instruction',
  knowledge: 'Knowledge reference',
  outcome: 'Diagnostic outcome',
}

export const FLOW_STEP_HINTS: Record<FlowStepType, string> = {
  question: 'Splits the path. Every answer has to lead somewhere.',
  instruction: 'One action the technician performs, then moves on.',
  knowledge: 'Opens existing documents using the access of whoever runs the flow.',
  outcome: 'Ends the run with a labelled result.',
}

export const FLOWS_UNAVAILABLE_MESSAGE =
  'Guided Troubleshooting is not available yet. An Admin needs to apply the P4 migration first.'

// A looping diagnostic path is legitimate, so the loop is bounded while running
// rather than rejected while publishing.
export const MAX_RUN_STEPS = 200

export function emptyDefinition(): FlowDefinition {
  return { start_step_id: null, steps: [] }
}

export function isFlowsSchemaMissing(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null
  const message = (err?.message || '').toLowerCase()
  return (
    err?.code === '42P01' ||
    message.includes('schema cache') ||
    (message.includes('troubleshooting') && message.includes('does not exist'))
  )
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value && value.trim() !== '')
}

export function findStep(definition: FlowDefinition, stepId: string | null | undefined): FlowStep | undefined {
  if (!stepId) return undefined
  return definition.steps.find(step => step.id === stepId)
}

export function stepLabel(step: FlowStep | undefined): string {
  if (!step) return 'Unknown step'
  return step.title?.trim() || step.text?.trim() || step.outcome?.trim() || step.id
}

// Ids survive reordering and deletion, so run history keeps naming what it saw.
export function newStepId(definition: FlowDefinition, prefix = 'step'): string {
  let n = definition.steps.length + 1
  while (definition.steps.some(step => step.id === `${prefix}-${n}`)) n += 1
  return `${prefix}-${n}`
}

export function newOptionId(step: FlowStep): string {
  const options = step.options || []
  let n = options.length + 1
  while (options.some(option => option.id === `answer-${n}`)) n += 1
  return `answer-${n}`
}

export function createStep(type: FlowStepType, stepId: string): FlowStep {
  const step: FlowStep = { id: stepId, type }
  if (type === 'question') {
    step.options = [
      { id: 'answer-1', label: 'Yes', next_step_id: null },
      { id: 'answer-2', label: 'No', next_step_id: null },
    ]
  }
  if (type === 'knowledge') step.references = []
  if (type !== 'outcome') step.next_step_id = null
  return step
}

export function isMultiSelect(step: FlowStep): boolean {
  return step.type === 'question' && step.select === 'multi'
}

// Deleting a step leaves its branches unfinished rather than dangling, which is
// what keeps the remaining flow savable as a Draft.
export function withoutStep(definition: FlowDefinition, stepId: string): FlowDefinition {
  const steps = definition.steps
    .filter(step => step.id !== stepId)
    .map(step => ({
      ...step,
      next_step_id: step.next_step_id === stepId ? null : step.next_step_id ?? null,
      options: step.options?.map(option => ({
        ...option,
        next_step_id: option.next_step_id === stepId ? null : option.next_step_id,
      })),
    }))

  return {
    start_step_id: definition.start_step_id === stepId ? null : definition.start_step_id,
    steps,
  }
}

export function branchTargets(step: FlowStep): string[] {
  if (step.type === 'outcome') return []
  if (step.type === 'question') {
    return (step.options || []).map(option => option.next_step_id).filter((id): id is string => Boolean(id))
  }
  return step.next_step_id ? [step.next_step_id] : []
}

export function collectReferenceIds(definition: FlowDefinition): string[] {
  const ids = new Set<string>()
  for (const step of definition.steps) {
    for (const reference of step.references || []) {
      if (reference.document_id) ids.add(reference.document_id)
    }
  }
  return [...ids]
}

// Follows the answer. A multiple-choice step takes the target of the first
// selected option in declared order, which keeps a run reproducible.
export function nextStepId(step: FlowStep | undefined, answerIds: string[]): string | null {
  if (!step || step.type === 'outcome') return null
  if (step.type !== 'question') return step.next_step_id ?? null

  const chosen = new Set(answerIds)
  const options = step.options || []
  const selected = options.filter(option => chosen.has(option.id))
  const target = selected.find(option => option.next_step_id)?.next_step_id
  return target ?? null
}

export function answerLabel(step: FlowStep | undefined, answerIds: string[]): string {
  if (!step) return ''
  const chosen = new Set(answerIds)
  return (step.options || [])
    .filter(option => chosen.has(option.id))
    .map(option => option.label.trim() || option.id)
    .join(', ')
}

export function pathEntry(step: FlowStep, answerIds: string[]): FlowPathEntry {
  return {
    step_id: step.id,
    type: step.type,
    answer_ids: answerIds,
    label: answerLabel(step, answerIds) || stepLabel(step),
  }
}

export function answeredStepIds(path: FlowPathEntry[]): Set<string> {
  return new Set(path.map(entry => entry.step_id))
}

export function reachedStepLimit(path: FlowPathEntry[]): boolean {
  return path.length >= MAX_RUN_STEPS
}

// Every step reachable from the start, so the builder can show what a run can
// never arrive at.
export function reachableStepIds(definition: FlowDefinition): Set<string> {
  const ids = new Set<string>()
  const queue: string[] = definition.start_step_id ? [definition.start_step_id] : []
  while (queue.length > 0) {
    const id = queue.shift() as string
    if (ids.has(id)) continue
    const step = findStep(definition, id)
    if (!step) continue
    ids.add(id)
    for (const target of branchTargets(step)) {
      if (!ids.has(target)) queue.push(target)
    }
  }
  return ids
}

// Mirrors public.flow_definition_structure_issues(): the rules a Draft can
// never recover from.
export function structureIssues(definition: FlowDefinition | null | undefined): string[] {
  if (!definition || typeof definition !== 'object') return ['A flow definition must be an object.']
  if (!Array.isArray(definition.steps)) return ['A flow definition needs a steps list.']

  const issues: string[] = []
  const ids: string[] = []
  const targets: string[] = []

  for (const step of definition.steps) {
    const id = step?.id?.trim()
    if (!id) {
      issues.push('Every step needs an id.')
      continue
    }
    if (ids.includes(id)) issues.push(`Step id "${id}" is used more than once.`)
    ids.push(id)

    if (!FLOW_STEP_TYPES.includes(step.type)) {
      issues.push(`Step "${id}" has an unsupported type.`)
      continue
    }
    if (step.type === 'question' && !Array.isArray(step.options)) {
      issues.push(`Question step "${id}" needs an answers list.`)
      continue
    }
    targets.push(...branchTargets(step))
  }

  const dangling = [...new Set(targets)].filter(target => !ids.includes(target))
  for (const target of dangling) {
    issues.push(`A branch points at "${target}", which is not a step in this flow.`)
  }
  return issues
}

// Mirrors public.flow_definition_issues(): what a flow must satisfy before a
// technician can be sent down it.
export function publicationIssues(definition: FlowDefinition | null | undefined): string[] {
  if (!definition || typeof definition !== 'object') return ['A flow definition must be an object.']
  if (!Array.isArray(definition.steps)) return ['A flow definition needs a steps list.']

  const issues = structureIssues(definition)
  if (issues.some(issue => issue.startsWith('A flow definition needs'))) return issues

  const start = definition.start_step_id?.trim()
  if (!start) return ['A flow needs a start step.']

  let outcomes = 0
  for (const step of definition.steps) {
    const id = step?.id?.trim()
    if (!id || !FLOW_STEP_TYPES.includes(step.type)) continue

    if (!hasText(step.title) && !hasText(step.text)) {
      issues.push(`Step "${id}" has no question or instruction text.`)
    }

    if (step.type === 'outcome') {
      outcomes += 1
      if (!hasText(step.outcome)) issues.push(`Outcome step "${id}" has no outcome label.`)
      continue
    }

    if (step.type === 'question') {
      const options = step.options || []
      if (options.length < 2) {
        issues.push(`Question step "${id}" needs at least two answers.`)
        continue
      }
      for (const option of options) {
        if (!hasText(option.label)) issues.push(`Question step "${id}" has an answer with no label.`)
        if (!option.next_step_id) issues.push(`Answer on step "${id}" does not lead anywhere.`)
      }
    } else if (!step.next_step_id) {
      issues.push(`Step "${id}" does not lead anywhere.`)
    }

    if (step.type === 'knowledge') {
      const references = step.references || []
      if (references.length === 0) issues.push(`Knowledge step "${id}" links no record.`)
      for (const reference of references) {
        if (!reference.document_id) issues.push(`Knowledge step "${id}" has a reference with no document.`)
      }
    }
  }

  if (!definition.steps.some(step => step.id === start)) {
    issues.push('The start step does not exist in this flow.')
  }

  const reachable = reachableStepIds(definition)
  const unreachable = definition.steps.map(step => step.id).filter(id => !reachable.has(id))
  if (unreachable.length > 0) {
    issues.push(`Steps unreachable from the start step: ${unreachable.join(', ')}.`)
  }

  if (outcomes === 0) issues.push('A flow needs at least one diagnostic outcome.')
  return [...new Set(issues)]
}

export function isPublishable(definition: FlowDefinition | null | undefined): boolean {
  return publicationIssues(definition).length === 0
}

export function stepCount(definition: FlowDefinition | null | undefined): number {
  return definition && Array.isArray(definition.steps) ? definition.steps.length : 0
}

export function outcomeSteps(definition: FlowDefinition): FlowStep[] {
  return definition.steps.filter(step => step.type === 'outcome')
}

export function optionList(step: FlowStep): FlowAnswerOption[] {
  return step.options || []
}

// The readable trail a run shows: every recorded answer with its step text.
export function describePath(definition: FlowDefinition, path: FlowPathEntry[]): string[] {
  return path.map(entry => {
    const step = findStep(definition, entry.step_id)
    const label = stepLabel(step)
    return entry.answer_ids.length > 0 ? `${label} — ${entry.label}` : label
  })
}
