import { useState } from 'react'
import {
  FLOW_STEP_LABELS,
  MAX_RUN_STEPS,
  STEP_TYPE_STYLES,
  findStep,
  isMultiSelect,
  nextStepId,
  pathEntry,
  stepLabel,
} from '../lib/flows'
import type { FlowDefinition, FlowPathEntry } from '../types/database'
import { ArrowLeft, BookOpen, CircleAlert, Flag, RotateCcw } from 'lucide-react'

interface FlowPreviewProps {
  definition: FlowDefinition
}

// Walks the same branch rules the runner uses, so an author sees the path a
// technician would take before anything is published.
export function FlowPreview({ definition }: FlowPreviewProps) {
  const [path, setPath] = useState<FlowPathEntry[]>([])
  const [answers, setAnswers] = useState<string[]>([])

  const last = path[path.length - 1]
  const currentId = last
    ? nextStepId(findStep(definition, last.step_id), last.answer_ids)
    : definition.start_step_id
  const step = findStep(definition, currentId)

  const restart = () => {
    setPath([])
    setAnswers([])
  }

  const goBack = () => {
    setPath(prev => prev.slice(0, Math.max(prev.length - 1, 0)))
    setAnswers([])
  }

  const advance = () => {
    if (!step) return
    setPath(prev => [...prev, pathEntry(step, step.type === 'question' ? answers : [])])
    setAnswers([])
  }

  const trail = (
    <ol className="space-y-1">
      {path.map((entry, index) => (
        <li key={`${entry.step_id}-${index}`} className="flex items-center gap-2 text-[12px] text-slate-500">
          <span className="w-4 text-right text-slate-300">{index + 1}</span>
          <span className="font-medium text-slate-600">{stepLabel(findStep(definition, entry.step_id))}</span>
          {entry.answer_ids.length > 0 && <span className="text-slate-400">— {entry.label}</span>}
        </li>
      ))}
    </ol>
  )

  const controls = (
    <div className="flex items-center justify-between">
      <p className="text-[12px] text-slate-500">
        {path.length >= MAX_RUN_STEPS
          ? `This walk reached the ${MAX_RUN_STEPS}-step limit, so a run would stop here too.`
          : `Step ${path.length + 1} · nothing here is saved`}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          onClick={goBack}
          disabled={path.length === 0}
          className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-600 transition-colors disabled:opacity-40"
        >
          <ArrowLeft className="w-3 h-3" />
          Back
        </button>
        <button
          onClick={restart}
          disabled={path.length === 0}
          className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-600 transition-colors disabled:opacity-40"
        >
          <RotateCcw className="w-3 h-3" />
          Restart
        </button>
      </div>
    </div>
  )

  if (!step) {
    return (
      <div className="space-y-3">
        {controls}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center">
          {path.length > 0 ? (
            <p className="text-[13px] text-slate-600">
              {currentId
                ? `This branch points at "${currentId}", which is not a step in this flow.`
                : 'This branch ends without a diagnostic outcome.'}
            </p>
          ) : (
            <p className="text-[13px] text-slate-500 flex items-center justify-center gap-1.5">
              <CircleAlert className="w-4 h-4 text-amber-500" />
              This flow has no usable start step yet.
            </p>
          )}
        </div>
        {path.length > 0 && trail}
      </div>
    )
  }

  const isQuestion = step.type === 'question'
  const finished = step.type === 'outcome'
  const canAdvance = !isQuestion || answers.length > 0

  return (
    <div className="space-y-3">
      {controls}

      <div className="border border-slate-200 rounded-xl p-4 bg-white">
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-semibold px-2 py-1 rounded ${STEP_TYPE_STYLES[step.type]}`}>
            {FLOW_STEP_LABELS[step.type]}
          </span>
          <span className="text-[11px] text-slate-400 font-mono">{step.id}</span>
        </div>

        <p className="text-[14px] font-semibold text-slate-800 mt-2.5">
          {finished ? step.outcome || 'Outcome' : stepLabel(step)}
        </p>
        {!finished && step.text && <p className="text-[13px] text-slate-600 mt-1 whitespace-pre-line">{step.text}</p>}
        {finished && step.title && <p className="text-[13px] text-slate-600 mt-1">{step.title}</p>}

        {isQuestion && (
          <div className="mt-3 space-y-1.5">
            {(step.options || []).map(option => (
              <label
                key={option.id}
                className="flex items-center gap-2.5 px-3 py-2 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
              >
                <input
                  type={isMultiSelect(step) ? 'checkbox' : 'radio'}
                  name="preview-answer"
                  checked={answers.includes(option.id)}
                  onChange={() =>
                    setAnswers(prev =>
                      isMultiSelect(step)
                        ? prev.includes(option.id)
                          ? prev.filter(id => id !== option.id)
                          : [...prev, option.id]
                        : [option.id])}
                  className="w-3.5 h-3.5 accent-blue-600"
                />
                <span className="text-[13px] text-slate-700">{option.label || option.id}</span>
                {!option.next_step_id && (
                  <span className="ml-auto text-[10px] font-semibold text-amber-600">unfinished branch</span>
                )}
              </label>
            ))}
          </div>
        )}

        {step.type === 'knowledge' && (
          <p className="mt-3 flex items-start gap-1.5 text-[12px] text-slate-500">
            <BookOpen className="w-3.5 h-3.5 text-purple-500 mt-0.5 flex-shrink-0" />
            {(step.references || []).length > 0
              ? `Opens ${(step.references || []).length} linked record(s) with the access of whoever runs the flow.`
              : 'No record is linked to this step yet.'}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 mt-4 pt-3 border-t border-slate-100">
          {finished ? (
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-emerald-700">
              <Flag className="w-3.5 h-3.5" />
              A run ends on this outcome
            </span>
          ) : (
            <button
              onClick={advance}
              disabled={!canAdvance || path.length >= MAX_RUN_STEPS}
              className="px-3.5 py-1.5 text-[12px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-40"
            >
              {isQuestion ? 'Continue' : 'Next step'}
            </button>
          )}
        </div>
      </div>

      {path.length > 0 && trail}
    </div>
  )
}
