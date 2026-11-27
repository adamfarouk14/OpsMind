import { useEffect, useMemo, useState } from 'react'
import { getDocuments } from '../services/documents'
import { docTypeLabel } from '../lib/templates'
import {
  FLOW_STEP_HINTS,
  FLOW_STEP_LABELS,
  FLOW_STEP_TYPES,
  STEP_TYPE_STYLES,
  createStep,
  newOptionId,
  newStepId,
  publicationIssues,
  structureIssues,
  withoutStep,
} from '../lib/flows'
import type { DocStatus, DocType, FlowDefinition, FlowStep, FlowStepType } from '../types/database'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CircleAlert,
  Flag,
  ListChecks,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'

interface FlowDefinitionEditorProps {
  definition: FlowDefinition
  onChange: (definition: FlowDefinition) => void
  readOnly?: boolean
}

interface ReferenceOption {
  id: string
  title: string
  type: DocType
  status: DocStatus
}

export function FlowDefinitionEditor({ definition, onChange, readOnly }: FlowDefinitionEditorProps) {
  const [selectedId, setSelectedId] = useState<string | null>(definition.steps[0]?.id ?? null)
  const [references, setReferences] = useState<ReferenceOption[]>([])
  const [referenceFailed, setReferenceFailed] = useState(false)

  useEffect(() => {
    if (selectedId && definition.steps.some(step => step.id === selectedId)) return
    setSelectedId(definition.steps[0]?.id ?? null)
  }, [definition, selectedId])

  const needsDocuments = definition.steps.some(step => step.type === 'knowledge')
  useEffect(() => {
    if (!needsDocuments || references.length > 0 || referenceFailed) return
    getDocuments()
      .then(rows => setReferences(rows.map(row => ({
        id: row.id,
        title: row.title,
        type: row.type,
        status: row.status,
      }))))
      .catch(err => {
        console.error('Failed to load documents for knowledge steps:', err)
        setReferenceFailed(true)
      })
  }, [needsDocuments, references.length, referenceFailed])

  const blocking = structureIssues(definition)
  const publishIssues = publicationIssues(definition)
  const selected = definition.steps.find(step => step.id === selectedId)

  const stepIssues = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const issue of publishIssues) {
      for (const step of definition.steps) {
        if (issue.includes(`"${step.id}"`)) map.set(step.id, [...(map.get(step.id) || []), issue])
      }
    }
    return map
  }, [definition, publishIssues])

  const replaceStep = (step: FlowStep) =>
    onChange({ ...definition, steps: definition.steps.map(s => (s.id === step.id ? step : s)) })

  const addStep = (type: FlowStepType) => {
    const step = createStepFor(type, definition)
    onChange({
      start_step_id: definition.start_step_id ?? step.id,
      steps: [...definition.steps, step],
    })
    setSelectedId(step.id)
  }

  const removeStep = (stepId: string) => {
    onChange(withoutStep(definition, stepId))
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
              Steps ({definition.steps.length})
            </span>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-50">
            {definition.steps.length === 0 ? (
              <p className="text-[12px] text-slate-400 text-center py-8 px-4">
                No steps yet. Add a question to open the path.
              </p>
            ) : (
              definition.steps.map(step => {
                const issues = stepIssues.get(step.id) || []
                const isActive = step.id === selectedId
                return (
                  <button
                    key={step.id}
                    onClick={() => setSelectedId(step.id)}
                    className={`w-full text-left px-4 py-2.5 transition-colors ${
                      isActive ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${STEP_TYPE_STYLES[step.type]}`}>
                        {FLOW_STEP_LABELS[step.type]}
                      </span>
                      {definition.start_step_id === step.id && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-blue-600 text-white">
                          START
                        </span>
                      )}
                      {issues.length > 0 && <CircleAlert className="w-3.5 h-3.5 text-amber-500 ml-auto" />}
                    </div>
                    <p className="text-[12px] font-medium text-slate-700 mt-1 truncate">{labelOf(step)}</p>
                    <p className="text-[10px] text-slate-400 font-mono">{step.id}</p>
                  </button>
                )
              })
            )}
          </div>

          {!readOnly && (
            <div className="border-t border-slate-100 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-2">Add step</p>
              <div className="grid grid-cols-2 gap-1.5">
                {FLOW_STEP_TYPES.map(type => (
                  <button
                    key={type}
                    onClick={() => addStep(type)}
                    title={FLOW_STEP_HINTS[type]}
                    className="flex items-center gap-1.5 px-2 py-1.5 text-[11px] font-medium border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-slate-700 transition-colors"
                  >
                    {iconFor(type)}
                    <span className="truncate">{FLOW_STEP_LABELS[type]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          {blocking.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4">
              <p className="text-[12px] font-semibold text-red-800 flex items-center gap-1.5">
                <CircleAlert className="w-3.5 h-3.5" />
                This definition cannot be saved
              </p>
              <ul className="mt-1.5 space-y-0.5">
                {blocking.map(issue => (
                  <li key={issue} className="text-[12px] text-red-700">{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {selected ? (
            <StepForm
              key={selected.id}
              step={selected}
              definition={definition}
              issues={stepIssues.get(selected.id) || []}
              references={references}
              referencesFailed={referenceFailed}
              readOnly={Boolean(readOnly)}
              onChangeStep={replaceStep}
              onSetStart={stepId => onChange({ ...definition, start_step_id: stepId })}
              onRemoveStep={removeStep}
            />
          ) : (
            <div className="bg-white border border-dashed border-slate-200 rounded-xl py-16 text-center">
              <ListChecks className="w-9 h-9 text-slate-200 mx-auto mb-2" />
              <p className="text-[13px] text-slate-400">Select or add a step to edit it.</p>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
          {publishIssues.length === 0
            ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            : <CircleAlert className="w-3.5 h-3.5 text-amber-500" />}
          Publication check
        </p>
        {publishIssues.length === 0 ? (
          <p className="text-[12px] text-slate-500">
            Every branch leads somewhere and every step has its text. This flow can be published.
          </p>
        ) : (
          <ul className="space-y-1">
            {publishIssues.map(issue => (
              <li key={issue} className="text-[12px] text-slate-600 flex items-start gap-1.5">
                <ArrowRight className="w-3 h-3 text-slate-300 mt-0.5 flex-shrink-0" />
                {issue}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

interface StepFormProps {
  step: FlowStep
  definition: FlowDefinition
  issues: string[]
  references: ReferenceOption[]
  referencesFailed: boolean
  readOnly: boolean
  onChangeStep: (step: FlowStep) => void
  onSetStart: (stepId: string) => void
  onRemoveStep: (stepId: string) => void
}

function StepForm({
  step,
  definition,
  issues,
  references,
  referencesFailed,
  readOnly,
  onChangeStep,
  onSetStart,
  onRemoveStep,
}: StepFormProps) {
  const [pickId, setPickId] = useState('')
  const selectable = references.filter(reference =>
    !step.references?.some(item => item.document_id === reference.id))

  const set = (patch: Partial<FlowStep>) => onChangeStep({ ...step, ...patch })

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className={`text-[10px] font-semibold px-2 py-1 rounded ${STEP_TYPE_STYLES[step.type]}`}>
            {FLOW_STEP_LABELS[step.type]}
          </span>
          <p className="text-[11px] text-slate-400 mt-1.5">{FLOW_STEP_HINTS[step.type]}</p>
        </div>
        <div className="flex items-center gap-1">
          {definition.start_step_id === step.id ? (
            <span className="text-[10px] font-semibold px-2 py-1 rounded bg-blue-600 text-white">Start step</span>
          ) : (
            !readOnly && (
              <button
                onClick={() => onSetStart(step.id)}
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-600 transition-colors"
              >
                <Play className="w-3 h-3" />
                Make start
              </button>
            )
          )}
          {!readOnly && (
            <button
              onClick={() => onRemoveStep(step.id)}
              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              title="Delete step"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {issues.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-0.5">
          {issues.map(issue => (
            <p key={issue} className="text-[11px] text-amber-800">{issue}</p>
          ))}
        </div>
      )}

      {step.type !== 'outcome' && (
        <Field label={step.type === 'question' ? 'Question' : 'Text'}>
          <textarea
            value={step.type === 'question' ? step.title || '' : step.text || ''}
            onChange={e =>
              onChangeStep(step.type === 'question' ? { ...step, title: e.target.value } : { ...step, text: e.target.value })}
            disabled={readOnly}
            rows={2}
            placeholder={step.type === 'question' ? 'Does the display power on?' : 'Reseat the power cable and wait for the logo.'}
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
          />
        </Field>
      )}

      {step.type === 'outcome' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Outcome">
            <input
              value={step.outcome || ''}
              onChange={e => set({ outcome: e.target.value })}
              disabled={readOnly}
              placeholder="Hardware Issue"
              className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white font-mono disabled:opacity-60"
            />
          </Field>
          <Field label="Closing note">
            <input
              value={step.title || ''}
              onChange={e => set({ title: e.target.value })}
              disabled={readOnly}
              placeholder="Escalate to hardware team"
              className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
            />
          </Field>
        </div>
      )}

      {step.type === 'question' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Answers</span>
            <div className="flex items-center gap-1.5">
              {(['single', 'multi'] as const).map(mode => (
                <button
                  key={mode}
                  onClick={() => set({ select: mode })}
                  disabled={readOnly}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    (step.select || 'single') === mode ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'single' ? 'One answer' : 'Multiple answers'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {(step.options || []).map(option => (
              <div key={option.id} className="flex items-center gap-2">
                <input
                  value={option.label}
                  onChange={e =>
                    onChangeStep({
                      ...step,
                      options: step.options!.map(o => (o.id === option.id ? { ...o, label: e.target.value } : o)),
                    })}
                  disabled={readOnly}
                  placeholder="Answer label"
                  className="flex-1 min-w-0 px-3 py-1.5 text-[12px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
                />
                <span className="text-slate-300"><ArrowRight className="w-3.5 h-3.5" /></span>
                <StepSelect
                  steps={definition.steps}
                  current={option.next_step_id}
                  disabled={readOnly}
                  onChange={target =>
                    onChangeStep({
                      ...step,
                      options: step.options!.map(o => (o.id === option.id ? { ...o, next_step_id: target } : o)),
                    })}
                />
                {!readOnly && (
                  <button
                    onClick={() => onChangeStep({ ...step, options: step.options!.filter(o => o.id !== option.id) })}
                    className="p-1.5 text-slate-300 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Remove answer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {!readOnly && (
            <button
              onClick={() => set({ options: [...(step.options || []), { id: newOptionId(step), label: '', next_step_id: null }] })}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-dashed border-slate-300 hover:border-slate-400 rounded-lg text-slate-500 transition-colors"
            >
              <Plus className="w-3 h-3" />
              Add answer
            </button>
          )}
        </div>
      )}

      {step.type === 'knowledge' && (
        <Field label="Linked records">
          <div className="space-y-2">
            {(step.references || []).length === 0 ? (
              <p className="text-[12px] text-slate-400">No record linked yet.</p>
            ) : (
              <ul className="space-y-1">
                {(step.references || []).map(reference => {
                  const doc = references.find(row => row.id === reference.document_id)
                  return (
                    <li
                      key={reference.document_id}
                      className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-purple-500 flex-shrink-0" />
                      <span className="flex-1 min-w-0 text-[12px] text-slate-700 truncate">
                        {doc ? doc.title : reference.document_id}
                      </span>
                      {doc && (
                        <span className="text-[10px] font-semibold text-slate-400">{docTypeLabel(doc.type)}</span>
                      )}
                      {!readOnly && (
                        <button
                          onClick={() =>
                            onChangeStep({
                              ...step,
                              references: step.references!.filter(r => r.document_id !== reference.document_id),
                            })}
                          className="p-1 text-slate-300 hover:text-red-600 transition-colors"
                          title="Unlink record"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            {!readOnly && (
              referencesFailed ? (
                <p className="text-[11px] text-amber-600">
                  Document catalogue is unavailable, so knowledge links are disabled.
                </p>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    value={pickId}
                    onChange={e => setPickId(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-[12px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700"
                  >
                    <option value="">
                      {selectable.length === 0 ? 'Nothing left to link' : 'Choose a document…'}
                    </option>
                    {selectable.map(doc => (
                      <option key={doc.id} value={doc.id}>
                        {`${doc.title} · ${docTypeLabel(doc.type)} · ${doc.status}`}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      const match = selectable.find(doc => doc.id === pickId)
                      if (!match) return
                      onChangeStep({
                        ...step,
                        references: [...(step.references || []), { document_id: match.id }],
                      })
                      setPickId('')
                    }}
                    disabled={!pickId}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" />
                    Link
                  </button>
                </div>
              )
            )}
            <p className="text-[11px] text-slate-400">
              Whoever runs the flow opens these with their own access, so a restricted record simply does not appear for them.
            </p>
          </div>
        </Field>
      )}

      {step.type !== 'outcome' && (
        <div className="flex items-center gap-2 pt-1">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Leads to</span>
          <StepSelect
            steps={definition.steps}
            current={step.next_step_id ?? null}
            disabled={readOnly}
            onChange={target => set({ next_step_id: target })}
          />
        </div>
      )}
    </div>
  )
}

interface StepSelectProps {
  steps: FlowStep[]
  current: string | null
  disabled: boolean
  onChange: (stepId: string | null) => void
}

// A step can lead back to itself: a retry loop is a legitimate diagnostic shape
// and the run engine bounds how far one can go.
function StepSelect({ steps, current, disabled, onChange }: StepSelectProps) {
  return (
    <select
      value={current || ''}
      onChange={e => onChange(e.target.value || null)}
      disabled={disabled}
      className="min-w-[170px] px-2.5 py-1.5 text-[12px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700 disabled:opacity-60"
    >
      <option value="">Not set</option>
      {steps.map(step => (
        <option key={step.id} value={step.id}>
          {step.type === 'outcome' ? `Outcome — ${step.outcome || labelOf(step)}` : labelOf(step)}
        </option>
      ))}
    </select>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">{label}</span>
      {children}
    </label>
  )
}

function iconFor(type: FlowStepType) {
  const cls = 'w-3.5 h-3.5 flex-shrink-0'
  if (type === 'question') return <ListChecks className={cls} />
  if (type === 'instruction') return <Send className={cls} />
  if (type === 'knowledge') return <Sparkles className={cls} />
  return <Flag className={cls} />
}

function labelOf(step: FlowStep): string {
  return step.title?.trim() || step.text?.trim() || step.outcome?.trim() || step.id
}

function createStepFor(type: FlowStepType, definition: FlowDefinition): FlowStep {
  return createStep(type, newStepId(definition, type === 'outcome' ? 'out' : 'step'))
}
