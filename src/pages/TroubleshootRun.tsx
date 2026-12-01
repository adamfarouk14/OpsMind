import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  abandonRun,
  caseDraftFromRun,
  completeRun,
  createCaseFromRun,
  getRunDetail,
  saveRunProgress,
  stepBack,
  stepForward,
} from '../services/runs'
import { getFlowById, resolveKnowledgeReferences } from '../services/flows'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS } from '../lib/permissions'
import {
  FLOWS_UNAVAILABLE_MESSAGE,
  MAX_RUN_STEPS,
  RUN_STATUS_STYLES,
  answeredStepIds,
  findStep,
  isFlowsSchemaMissing,
  isMultiSelect,
  stepLabel,
} from '../lib/flows'
import { DevicePicker } from '../components/DevicePicker'
import { ConfirmDialog } from '../components/ConfirmDialog'
import type { CaseInput } from '../services/runs'
import type { FlowPathEntry, RunDetail, TroubleshootingFlow, TroubleshootingRun } from '../types/database'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CircleAlert,
  ExternalLink,
  FilePlus2,
  Flag,
  Loader2,
  ShieldAlert,
  StopCircle,
  CheckCircle2,
} from 'lucide-react'

const EMPTY_CASE: CaseInput = {
  title: '',
  problem: '',
  findings: '',
  root_cause: '',
  actions_taken: [],
  result_verification: '',
  device_ids: [],
}

export function TroubleshootRun() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, can } = useAuth()

  const [detail, setDetail] = useState<RunDetail | null>(null)
  const [flow, setFlow] = useState<TroubleshootingFlow | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirmStop, setConfirmStop] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answers, setAnswers] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [summary, setSummary] = useState('')
  const [references, setReferences] = useState<{ resolved: number; hidden: number }>({ resolved: 0, hidden: 0 })
  const [referenceDocs, setReferenceDocs] = useState<{ id: string; title: string }[]>([])
  const [showCase, setShowCase] = useState(false)
  const [caseForm, setCaseForm] = useState<CaseInput>(EMPTY_CASE)

  useEffect(() => {
    if (!id) return
    async function load(runId: string) {
      try {
        const run = await getRunDetail(runId)
        setDetail(run)
        setNotes(run.notes || '')
        setSummary(run.result_summary || '')
        setFlow(await getFlowById(run.flow_id))
      } catch (err) {
        console.error('Failed to load troubleshooting run:', err)
        if (isFlowsSchemaMissing(err)) setUnavailable(true)
        else setError((err as Error).message)
      } finally {
        setLoading(false)
      }
    }
    load(id)
  }, [id])

  const definition = detail?.definition
  const step = definition ? findStep(definition, detail?.current_step_id) : undefined
  const path: FlowPathEntry[] = detail?.path || []
  const isExecutor = Boolean(user && detail && user.id === detail.run_by)
  const editable = Boolean(detail && isExecutor && detail.status === 'In Progress' && can(PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS))

  const referenceIds = useMemo(
    () => (step?.type === 'knowledge' ? [...new Set((step.references || []).map(r => r.document_id))] : []),
    [step],
  )

  useEffect(() => {
    if (referenceIds.length === 0) {
      setReferences({ resolved: 0, hidden: 0 })
      setReferenceDocs([])
      return
    }
    let active = true
    resolveKnowledgeReferences(referenceIds)
      .then(({ resolved, hiddenIds }) => {
        if (!active) return
        setReferences({ resolved: resolved.length, hidden: hiddenIds.length })
        setReferenceDocs(resolved.map(row => ({ id: row.id, title: row.title })))
      })
      .catch(err => console.error('Failed to resolve knowledge references:', err))
    return () => {
      active = false
    }
  }, [referenceIds.join(',')])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <span className="ml-3 text-sm text-slate-500">Loading run...</span>
      </div>
    )
  }

  if (unavailable) {
    return (
      <div className="flex flex-col items-center justify-center bg-amber-50 border border-amber-200 rounded-xl py-14 px-6 text-center">
        <ShieldAlert className="w-10 h-10 text-amber-300 mb-3" />
        <p className="text-[13px] font-semibold text-amber-900">{FLOWS_UNAVAILABLE_MESSAGE}</p>
      </div>
    )
  }

  if (!detail || !definition) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-4">
        <p className="text-sm text-red-700">{error || 'This run could not be opened.'}</p>
      </div>
    )
  }

  const isQuestion = step?.type === 'question'
  const isOutcome = step?.type === 'outcome'
  const finished = detail.status !== 'In Progress'
  const visited = answeredStepIds(path)
  const atLimit = path.length >= MAX_RUN_STEPS

  const applyRun = (run: TroubleshootingRun) =>
    setDetail(prev => (prev ? { ...prev, ...run } : prev))

  async function persist(nextPath: FlowPathEntry[], currentStepId: string | null) {
    try {
      setBusy(true)
      setError(null)
      const run = await saveRunProgress(detail!.id, {
        path: nextPath,
        current_step_id: currentStepId,
        notes: notes.trim() || null,
      })
      applyRun(run)
    } catch (err) {
      console.error('Failed to save run progress:', err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function handleAdvance() {
    if (!step || !definition) return
    const { path: nextPath, next_step_id } = stepForward(definition, step.id, path, isQuestion ? answers : [])
    await persist(nextPath, next_step_id ?? step.id)
    setAnswers([])
  }

  async function handleBack() {
    const { path: trimmed, step_id } = stepBack(path)
    const target = step_id || definition?.start_step_id || null
    await persist(trimmed, target)
    setAnswers([])
  }

  async function handleComplete() {
    if (!step) return
    try {
      setBusy(true)
      setError(null)
      const run = await completeRun(detail!.id, {
        outcome_step_id: step.id,
        result_summary: summary,
        notes,
      })
      applyRun(run)
      setDetail(prev => (prev ? { ...prev, status: 'Completed', outcome: step.outcome || null } : prev))
      await logActivity({
        user_id: user?.id,
        action: 'complete',
        target_type: 'troubleshooting_run',
        target_id: detail!.id,
        target_title: detail!.flow_name,
        details: `Completed troubleshooting run: ${detail!.flow_name} (${step.outcome || 'outcome'})`,
      })
      if (flow) {
        setCaseForm({
          ...EMPTY_CASE,
          title: `${detail!.flow_name} — ${step.outcome || 'Case'}`,
          device_ids: detail!.device_id ? [detail!.device_id] : [],
        })
        setShowCase(true)
      }
    } catch (err) {
      console.error('Failed to complete run:', err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function handleAbandon() {
    try {
      setBusy(true)
      const run = await abandonRun(detail!.id, { result_summary: summary, notes })
      applyRun(run)
      await logActivity({
        user_id: user?.id,
        action: 'edit',
        target_type: 'troubleshooting_run',
        target_id: detail!.id,
        target_title: detail!.flow_name,
        details: `Abandoned troubleshooting run: ${detail!.flow_name}`,
      })
    } catch (err) {
      console.error('Failed to abandon run:', err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
      setConfirmStop(false)
    }
  }

  async function openCasePanel() {
    if (!flow || !definition || !detail) return
    const draft = caseDraftFromRun(flow, definition, detail, {})
    setShowCase(true)
    setCaseForm({
      ...EMPTY_CASE,
      title: `${detail.flow_name} — ${detail.outcome || 'Case'}`,
      problem: String(draft.values.problem || ''),
      findings: String(draft.values.findings || ''),
      actions_taken: Array.isArray(draft.values.actions_taken) ? draft.values.actions_taken : [],
      result_verification: String(draft.values.result_verification || ''),
      device_ids: detail.device_id ? [detail.device_id] : [],
    })
  }

  async function handleCreateCase() {
    try {
      setBusy(true)
      setError(null)
      const created = await createCaseFromRun(detail!.id, caseForm)
      setDetail(prev => (prev ? { ...prev, case_document_id: created.documentId } : prev))
      setShowCase(false)
      await logActivity({
        user_id: user?.id,
        action: 'create',
        target_type: 'document',
        target_id: created.documentId,
        target_title: caseForm.title || detail!.flow_name,
        target_code: created.code,
        details: `Opened Operational Case from troubleshooting run of ${detail!.flow_name}`,
      })
      if (created.warning) setError(created.warning)
      else navigate(`/documents/${created.documentId}`)
    } catch (err) {
      console.error('Failed to open a case from this run:', err)
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/troubleshooting"
            className="inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-700 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All flows
          </Link>
          <div className="flex items-center gap-2 mt-1">
            <h1 className="text-xl font-bold text-slate-900 truncate">{detail.flow_name}</h1>
            <span className={`text-[10px] font-semibold px-2 py-1 rounded ${RUN_STATUS_STYLES[detail.status]}`}>
              {detail.status}
            </span>
          </div>
          <p className="text-[12px] text-slate-500 mt-1">
            {detail.flow_category} · version {detail.version_number} · started {new Date(detail.started_at).toLocaleString()}
            {detail.completed_at && ` · finished ${new Date(detail.completed_at).toLocaleString()}`}
          </p>
        </div>
        {flow?.device_id && (
          <Link
            to={`/troubleshooting/${flow.id}`}
            className="text-[12px] text-slate-500 hover:text-blue-600 transition-colors"
          >
            Open flow
          </Link>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3">
          <p className="text-[13px] text-red-700">{error}</p>
        </div>
      )}

      {!editable && !finished && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
          <p className="text-[12px] text-slate-600">
            {isExecutor
              ? 'This run is read-only for your role.'
              : 'Only the person who started a run can change it. You are reading their recorded path.'}
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          {step ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold px-2 py-1 rounded bg-blue-100 text-blue-700 uppercase tracking-wide">
                  {step.type}
                </span>
                <span className="text-[11px] text-slate-400">Step {path.length + 1}</span>
              </div>

              <p className="text-[16px] font-semibold text-slate-900 mt-3">
                {isOutcome ? step.outcome || 'Outcome' : stepLabel(step)}
              </p>
              {!isOutcome && step.text && (
                <p className="text-[14px] text-slate-600 mt-2 whitespace-pre-line">{step.text}</p>
              )}
              {isOutcome && step.title && <p className="text-[14px] text-slate-600 mt-2">{step.title}</p>}

              {isQuestion && step && (
                <div className="mt-4 space-y-2">
                  {(step.options || []).map(option => (
                    <label
                      key={option.id}
                      className={`flex items-center gap-3 px-3.5 py-2.5 border rounded-xl transition-colors ${
                        editable ? 'cursor-pointer hover:bg-slate-50' : 'opacity-70'
                      } ${answers.includes(option.id) ? 'border-blue-400 bg-blue-50/60' : 'border-slate-200'}`}
                    >
                      <input
                        type={isMultiSelect(step) ? 'checkbox' : 'radio'}
                        name="run-answer"
                        disabled={!editable || busy}
                        checked={answers.includes(option.id)}
                        onChange={() =>
                          setAnswers(prev =>
                            isMultiSelect(step)
                              ? prev.includes(option.id)
                                ? prev.filter(value => value !== option.id)
                                : [...prev, option.id]
                              : [option.id])}
                        className="w-4 h-4 accent-blue-600"
                      />
                      <span className="text-[13px] text-slate-700">{option.label}</span>
                    </label>
                  ))}
                </div>
              )}

              {step.type === 'knowledge' && (
                <div className="mt-4 space-y-1.5">
                  {referenceDocs.map(doc => (
                    <Link
                      key={doc.id}
                      to={`/documents/${doc.id}`}
                      className="flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-100 rounded-lg text-[13px] text-purple-800 hover:bg-purple-100 transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      {doc.title}
                      <ExternalLink className="w-3 h-3 ml-auto opacity-60" />
                    </Link>
                  ))}
                  {references.resolved === 0 && references.hidden === 0 && (
                    <p className="text-[12px] text-slate-400">This step links no records.</p>
                  )}
                  {references.hidden > 0 && (
                    <p className="text-[12px] text-slate-500">
                      {references.hidden} linked record{references.hidden === 1 ? ' is' : 's are'} not available to your
                      account, so this step continues without them.
                    </p>
                  )}
                </div>
              )}

              {editable && (
                <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-100">
                  <button
                    onClick={handleBack}
                    disabled={busy || path.length === 0}
                    className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-600 transition-colors disabled:opacity-40"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Previous step
                  </button>

                  {atLimit ? (
                    <p className="flex items-center gap-1.5 text-[12px] text-amber-700">
                      <CircleAlert className="w-3.5 h-3.5" />
                      This run reached the {MAX_RUN_STEPS}-step limit and stops here.
                    </p>
                  ) : isOutcome ? (
                    <button
                      onClick={handleComplete}
                      disabled={busy}
                      className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors disabled:opacity-40"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      Finish on this outcome
                    </button>
                  ) : (
                    <button
                      onClick={handleAdvance}
                      disabled={busy || (isQuestion && answers.length === 0)}
                      className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-40"
                    >
                      Continue
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {isOutcome && !editable && (
                <p className="flex items-center gap-1.5 text-[12px] text-emerald-700 mt-4">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  This is where the run ended.
                </p>
              )}
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
              <p className="text-[13px] font-semibold text-amber-900">This branch has no next step.</p>
              <p className="text-[12px] text-amber-700 mt-1">
                The version this run used ends here without a diagnostic outcome. Go back a step or stop the run.
              </p>
              {editable && (
                <div className="flex items-center gap-2 mt-3">
                  <button
                    onClick={handleBack}
                    disabled={busy || path.length === 0}
                    className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium border border-amber-300 hover:bg-amber-100 rounded-lg text-amber-800 transition-colors disabled:opacity-40"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Previous step
                  </button>
                  <button
                    onClick={() => setConfirmStop(true)}
                    disabled={busy}
                    className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors disabled:opacity-40"
                  >
                    <StopCircle className="w-3.5 h-3.5" />
                    Stop this run
                  </button>
                </div>
              )}
            </div>
          )}

          {finished ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14px] font-semibold text-slate-900">Result</h2>
                <span className={`text-[10px] font-semibold px-2 py-1 rounded ${RUN_STATUS_STYLES[detail.status]}`}>
                  {detail.status}
                </span>
                {detail.outcome && (
                  <span className="text-[12px] font-medium text-slate-700">Outcome: {detail.outcome}</span>
                )}
              </div>
              <p className="text-[13px] text-slate-600 whitespace-pre-line">
                {detail.result_summary || 'No result summary was recorded.'}
              </p>

              {detail.case_document_id ? (
                <Link
                  to={`/documents/${detail.case_document_id}`}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-blue-600 hover:text-blue-700 transition-colors"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  Open the Operational Case written from this run
                </Link>
              ) : (
                isExecutor &&
                detail.status === 'Completed' &&
                can(PERMISSIONS.CREATE_DOCUMENTS) && (
                  <div>
                    {showCase ? (
                      <CaseForm
                        form={caseForm}
                        onChange={setCaseForm}
                        busy={busy}
                        onCancel={() => setShowCase(false)}
                        onSubmit={handleCreateCase}
                      />
                    ) : (
                      <button
                        onClick={openCasePanel}
                        className="flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Write an Operational Case
                      </button>
                    )}
                    <p className="text-[11px] text-slate-400 mt-1.5">
                      One case per run, drafted from what this run recorded and waiting for approval like any other document.
                    </p>
                  </div>
                )
              )}
            </div>
          ) : (
            flow && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h2 className="text-[14px] font-semibold text-slate-900">Outcome</h2>
                {outcomeChoices(definition, path).length === 0 ? (
                  <p className="text-[12px] text-slate-500">
                    No outcome step has been reached yet. Reach one in the path to record a result.
                  </p>
                ) : (
                  <p className="text-[12px] text-slate-500">
                    The result summary is saved with the outcome step you finish on.
                  </p>
                )}
                <label className="block">
                  <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
                    Result summary
                  </span>
                  <textarea
                    value={summary}
                    onChange={e => setSummary(e.target.value)}
                    disabled={!editable || busy}
                    rows={2}
                    placeholder="What was found and what fixed it"
                    className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
                    Private notes
                  </span>
                  <textarea
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    disabled={!editable || busy}
                    rows={2}
                    placeholder="Anything worth remembering about this call"
                    className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
                  />
                </label>
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => persist(path, detail.current_step_id)}
                    disabled={busy}
                    className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-600 transition-colors disabled:opacity-40"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Save notes
                  </button>
                  <button
                    onClick={() => setConfirmStop(true)}
                    disabled={busy}
                    className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium border border-red-200 hover:bg-red-50 text-red-600 rounded-lg transition-colors disabled:opacity-40"
                  >
                    <StopCircle className="w-3.5 h-3.5" />
                    Stop this run
                  </button>
                </div>
              </div>
            )
          )}
        </div>

        <aside className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-2">Path so far</p>
            {path.length === 0 ? (
              <p className="text-[12px] text-slate-400">Nothing answered yet.</p>
            ) : (
              <ol className="space-y-1.5">
                {path.map((entry, index) => (
                  <li key={`${entry.step_id}-${index}`} className="text-[12px]">
                    <span className="text-slate-700 font-medium">{stepLabel(findStep(definition, entry.step_id))}</span>
                    {entry.answer_ids.length > 0 && (
                      <span className="block text-slate-400">{entry.label}</span>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {finished && detail.outcome_step_id && (
              <p className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-1.5 text-[12px] font-semibold text-emerald-700">
                <Flag className="w-3.5 h-3.5" />
                {stepLabel(findStep(definition, detail.outcome_step_id))}
              </p>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Run record</p>
            <Row label="Run id" value={detail.id} mono />
            <Row label="Flow" value={detail.flow_id} mono />
            <Row label="Version" value={detail.flow_version_id} mono />
            <Row label="Steps recorded" value={String(path.length)} />
            <Row label="Visited steps" value={String(visited.size)} />
          </div>
        </aside>
      </div>

      {confirmStop && (
        <ConfirmDialog
          title="Stop this run"
          message="The path travelled so far is kept, but the run cannot be resumed."
          target={detail.flow_name}
          tone="warning"
          icon={StopCircle}
          confirmLabel="Stop run"
          busy={busy}
          onConfirm={handleAbandon}
          onClose={() => setConfirmStop(false)}
        />
      )}
    </div>
  )
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-[11px] text-slate-400">{label}</span>
      <span className={`text-[11px] text-slate-600 break-all ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  )
}

interface CaseFormProps {
  form: CaseInput
  onChange: (form: CaseInput) => void
  busy: boolean
  onCancel: () => void
  onSubmit: () => void
}

function CaseForm({ form, onChange, busy, onCancel, onSubmit }: CaseFormProps) {
  const patch = (updates: Partial<CaseInput>) => onChange({ ...form, ...updates })

  return (
    <div className="mt-3 border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
      <p className="text-[12px] font-semibold text-slate-700">Operational Case draft</p>

      <FieldInput label="Title" value={form.title || ''} onChange={value => patch({ title: value })} />
      <FieldInput
        label="Problem"
        value={form.problem || ''}
        onChange={value => patch({ problem: value })}
        textarea
      />
      <FieldInput
        label="Findings"
        value={form.findings || ''}
        onChange={value => patch({ findings: value })}
        textarea
      />
      <FieldInput
        label="Root cause"
        value={form.root_cause || ''}
        onChange={value => patch({ root_cause: value })}
        textarea
      />
      <FieldInput
        label="Actions Taken (one step per line)"
        value={(form.actions_taken || []).join('\n')}
        onChange={value => patch({ actions_taken: value.split('\n').filter(line => line.trim() !== '') })}
        textarea
      />
      <FieldInput
        label="Result & Verification"
        value={form.result_verification || ''}
        onChange={value => patch({ result_verification: value })}
      />

      <div>
        <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Devices</span>
        <DevicePicker
          selectedIds={form.device_ids || []}
          onChange={deviceIds => patch({ device_ids: deviceIds })}
          disabled={busy}
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          onClick={onCancel}
          disabled={busy}
          className="px-3 py-2 text-[12px] font-medium border border-slate-200 hover:bg-white rounded-lg text-slate-600 transition-colors disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          onClick={onSubmit}
          disabled={busy}
          className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-40"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Create draft case
        </button>
      </div>
    </div>
  )
}

function FieldInput({
  label,
  value,
  onChange,
  textarea,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  textarea?: boolean
}) {
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
        {label}
      </span>
      {textarea ? (
        <textarea
          value={value}
          onChange={e => onChange(e.target.value)}
          rows={3}
          className="w-full px-3 py-2 text-[13px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      ) : (
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          className="w-full px-3 py-2 text-[13px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      )}
    </label>
  )
}

function outcomeChoices(definition: Parameters<typeof findStep>[0], path: FlowPathEntry[]): string[] {
  return definition.steps
    .filter(step => step.type === 'outcome' && path.some(entry => entry.step_id === step.id))
    .map(step => step.id)
}
