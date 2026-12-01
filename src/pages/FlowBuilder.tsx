import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import {
  createFlow,
  deleteFlow,
  getFlowById,
  getFlowVersions,
  publishFlow,
  retireFlow,
  updateFlow,
} from '../services/flows'
import { getDevices, isDevicesSchemaMissing } from '../services/devices'
import { startRun } from '../services/runs'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS, canAuthorFlow } from '../lib/permissions'
import {
  FLOW_STATUS_STYLES,
  FLOWS_UNAVAILABLE_MESSAGE,
  emptyDefinition,
  isFlowsSchemaMissing,
  publicationIssues,
  structureIssues,
} from '../lib/flows'
import { DEVICE_CATEGORIES } from '../lib/devices'
import { FlowDefinitionEditor } from '../components/FlowDefinitionEditor'
import { FlowPreview } from '../components/FlowPreview'
import { ConfirmDialog } from '../components/ConfirmDialog'
import type { Device, DeviceCategory, FlowDefinition, TroubleshootingFlow, TroubleshootingFlowVersion } from '../types/database'
import {
  ArrowLeft,
  Archive,
  BookOpen,
  GitBranch,
  History,
  Loader2,
  Play,
  Rocket,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react'

type Tab = 'build' | 'preview' | 'history'

interface Metadata {
  name: string
  description: string
  category: string
  objective: string
  device_id: string
  device_category: DeviceCategory | ''
}

const BLANK: Metadata = {
  name: '',
  description: '',
  category: 'General',
  objective: '',
  device_id: '',
  device_category: '',
}

export function FlowBuilder() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, can } = useAuth()

  const [flow, setFlow] = useState<TroubleshootingFlow | null>(null)
  const [versions, setVersions] = useState<TroubleshootingFlowVersion[]>([])
  const [devices, setDevices] = useState<Device[]>([])
  const [meta, setMeta] = useState<Metadata>(BLANK)
  const [definition, setDefinition] = useState<FlowDefinition>(emptyDefinition())
  const [tab, setTab] = useState<Tab>('build')
  const [loading, setLoading] = useState(Boolean(id))
  const [saving, setSaving] = useState(false)
  const [pendingAction, setPendingAction] = useState<'publish' | 'retire' | 'delete' | null>(null)
  const [releaseNotes, setReleaseNotes] = useState('')
  const [dirty, setDirty] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const isNew = !id

  useEffect(() => {
    getDevices()
      .then(setDevices)
      .catch(err => {
        // A missing device catalogue only removes the device link, not the flow.
        if (!isDevicesSchemaMissing(err)) console.error('Failed to load devices:', err)
      })
  }, [])

  useEffect(() => {
    if (!id) return
    async function load() {
      try {
        const [row, history] = await Promise.all([getFlowById(id as string), getFlowVersions(id as string)])
        setFlow(row)
        setVersions(history)
        setMeta({
          name: row.name,
          description: row.description || '',
          category: row.category,
          objective: row.objective || '',
          device_id: row.device_id || '',
          device_category: row.device_category || '',
        })
        setDefinition(row.definition || emptyDefinition())
      } catch (err) {
        console.error('Failed to load troubleshooting flow:', err)
        if (isFlowsSchemaMissing(err)) setUnavailable(true)
        else setError((err as Error).message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id])

  const governing = useMemo(
    () => Boolean(user && flow && canAuthorFlow({ role: user.role, id: user.id }, flow.created_by)),
    [user, flow],
  )
  const retired = flow?.status === 'Retired'
  const canEdit = isNew || (governing && !retired)
  const blocking = structureIssues(definition)
  const publishProblems = publicationIssues(definition)

  const patch = (updates: Partial<Metadata>) => {
    setMeta(prev => ({ ...prev, ...updates }))
    setDirty(true)
  }

  const editedDefinition = (next: FlowDefinition) => {
    setDefinition(next)
    setDirty(true)
  }

  const metadataPayload = () => ({
    name: meta.name.trim(),
    description: meta.description.trim() || null,
    category: meta.category.trim() || 'General',
    objective: meta.objective.trim() || null,
    device_id: meta.device_id || null,
    device_category: meta.device_category || null,
  })

  async function handleSave(): Promise<string | null> {
    setError(null)
    setNotice(null)
    if (meta.name.trim().length < 3) {
      setError('Give the flow a name of at least 3 characters.')
      return null
    }
    if (blocking.length > 0) {
      setError(blocking[0])
      return null
    }

    try {
      setSaving(true)
      if (isNew) {
        const created = await createFlow({ ...metadataPayload(), definition })
        await logActivity({
          user_id: user?.id,
          action: 'create',
          target_type: 'troubleshooting_flow',
          target_id: created.id,
          target_title: created.name,
          details: `Created troubleshooting flow: ${created.name}`,
        })
        navigate(`/troubleshooting/${created.id}`, { replace: true })
        return created.id
      }

      const saved = await updateFlow(id as string, { ...metadataPayload(), definition })
      setFlow(saved)
      setDirty(false)
      setNotice('Draft saved.')
      return saved.id
    } catch (err) {
      console.error('Failed to save troubleshooting flow:', err)
      setError((err as Error).message)
      return null
    } finally {
      setSaving(false)
    }
  }

  async function handlePublish() {
    const problems = [...blocking, ...publishProblems]
    if (problems.length > 0) {
      setError(`This flow is not ready: ${problems[0]}`)
      return
    }

    const savedId = dirty ? await handleSave() : (id as string)
    if (!savedId) return

    setReleaseNotes('')
    setPendingAction('publish')
  }

  async function confirmPublish() {
    const savedId = id as string
    try {
      setSaving(true)
      const published = await publishFlow(savedId, releaseNotes)
      setFlow(published)
      setVersions(await getFlowVersions(savedId))
      setDirty(false)
      setNotice(`Published as version ${published.revision}.`)
      await logActivity({
        user_id: user?.id,
        action: 'publish',
        target_type: 'troubleshooting_flow',
        target_id: published.id,
        target_title: published.name,
        details: `Published troubleshooting flow ${published.name} as revision ${published.revision}`,
      })
    } catch (err) {
      console.error('Failed to publish troubleshooting flow:', err)
      setError((err as Error).message)
    } finally {
      setSaving(false)
      setPendingAction(null)
    }
  }

  async function handleRetire() {
    if (!flow) return
    try {
      setSaving(true)
      const retiredFlow = await retireFlow(flow.id)
      setFlow(retiredFlow)
      setNotice('Flow retired.')
      await logActivity({
        user_id: user?.id,
        action: 'edit',
        target_type: 'troubleshooting_flow',
        target_id: retiredFlow.id,
        target_title: retiredFlow.name,
        details: `Retired troubleshooting flow: ${retiredFlow.name}`,
      })
    } catch (err) {
      console.error('Failed to retire troubleshooting flow:', err)
      setError((err as Error).message)
    } finally {
      setSaving(false)
      setPendingAction(null)
    }
  }

  async function handleDelete() {
    if (!flow) return
    try {
      setSaving(true)
      await deleteFlow(flow.id)
      await logActivity({
        user_id: user?.id,
        action: 'delete',
        target_type: 'troubleshooting_flow',
        target_id: flow.id,
        target_title: flow.name,
        details: `Deleted troubleshooting flow: ${flow.name}`,
      })
      navigate('/troubleshooting')
    } catch (err) {
      console.error('Failed to delete troubleshooting flow:', err)
      setError((err as Error).message)
      setSaving(false)
      setPendingAction(null)
    }
  }

  async function handleRun() {
    if (!flow) return
    try {
      setSaving(true)
      setError(null)
      const run = await startRun(flow.id)
      await logActivity({
        user_id: user?.id,
        action: 'run',
        target_type: 'troubleshooting_flow',
        target_id: flow.id,
        target_title: flow.name,
        details: `Started troubleshooting run: ${flow.name}`,
      })
      navigate(`/troubleshooting/runs/${run.id}`)
    } catch (err) {
      console.error('Failed to start troubleshooting run:', err)
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <span className="ml-3 text-sm text-slate-500">Loading flow...</span>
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
            <h1 className="text-xl font-bold text-slate-900 truncate">
              {isNew ? 'New troubleshooting flow' : flow?.name || 'Flow'}
            </h1>
            {flow && (
              <span className={`text-[10px] font-semibold px-2 py-1 rounded ${FLOW_STATUS_STYLES[flow.status]}`}>
                {flow.status}
              </span>
            )}
            {flow && flow.revision > 0 && (
              <span className="text-[11px] text-slate-400">revision {flow.revision}</span>
            )}
          </div>
          {!canEdit && flow && (
            <p className="text-[12px] text-slate-500 mt-1">
              {retired
                ? 'A retired flow keeps its last definition. Create a new flow to replace it.'
                : 'This flow is governed by its author, so it is read-only for you.'}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {flow?.status === 'Published' && can(PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS) && (
            <button
              onClick={handleRun}
              className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              Run
            </button>
          )}
          {canEdit && (
            <button
              onClick={handleSave}
              disabled={saving || !dirty}
              className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              {isNew ? 'Create draft' : 'Save draft'}
            </button>
          )}
          {flow && canEdit && !retired && (
            <button
              onClick={handlePublish}
              disabled={saving || publishProblems.length > 0}
              title={publishProblems[0] || 'Publish this definition'}
              className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors disabled:opacity-40"
            >
              <Rocket className="w-3.5 h-3.5" />
              Publish
            </button>
          )}
          {flow && governing && flow.status === 'Published' && (
            <button
              onClick={() => setPendingAction('retire')}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors disabled:opacity-40"
            >
              <Archive className="w-3.5 h-3.5" />
              Retire
            </button>
          )}
          {flow && can(PERMISSIONS.DELETE_TROUBLESHOOTING_FLOWS) && flow.status === 'Draft' && (
            <button
              onClick={() => setPendingAction('delete')}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-red-200 hover:bg-red-50 text-red-600 rounded-lg transition-colors disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3">
          <p className="text-[13px] text-red-700">{error}</p>
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
          <p className="text-[13px] text-emerald-700">{notice}</p>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Name</span>
          <input
            value={meta.name}
            onChange={e => patch({ name: e.target.value })}
            disabled={!canEdit}
            placeholder="Interactive display will not turn on"
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
          />
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Category</span>
          <input
            value={meta.category}
            onChange={e => patch({ category: e.target.value })}
            disabled={!canEdit}
            placeholder="Display"
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Description</span>
          <input
            value={meta.description}
            onChange={e => patch({ description: e.target.value })}
            disabled={!canEdit}
            placeholder="What this flow walks a technician through"
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
          />
        </label>
        <label className="block sm:col-span-2">
          <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Objective</span>
          <input
            value={meta.objective}
            onChange={e => patch({ objective: e.target.value })}
            disabled={!canEdit}
            placeholder="Reach a diagnosable cause or a safe escalation"
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:opacity-60"
          />
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Device category</span>
          <select
            value={meta.device_category}
            onChange={e => patch({ device_category: e.target.value as DeviceCategory | '' })}
            disabled={!canEdit}
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700 disabled:opacity-60"
          >
            <option value="">Any category</option>
            {DEVICE_CATEGORIES.map(category => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">Typical device</span>
          <select
            value={meta.device_id}
            onChange={e => patch({ device_id: e.target.value })}
            disabled={!canEdit || devices.length === 0}
            className="w-full px-3 py-2 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-700 disabled:opacity-60"
          >
            <option value="">{devices.length === 0 ? 'No devices registered' : 'No specific device'}</option>
            {devices.map(device => (
              <option key={device.id} value={device.id}>
                {`${device.name} · ${device.manufacturer}`}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!isNew && (
        <div className="flex items-center gap-1 border-b border-slate-200">
          {([['build', GitBranch, 'Build'], ['preview', Play, 'Preview'], ['history', History, 'History']] as const).map(
            ([key, Icon, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex items-center gap-1.5 px-3 py-2 text-[12px] font-medium border-b-2 -mb-px transition-colors ${
                  tab === key
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
                {key === 'history' && versions.length > 0 && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                    {versions.length}
                  </span>
                )}
              </button>
            ),
          )}
        </div>
      )}

      {tab === 'preview' && !isNew ? (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
          <FlowPreview definition={definition} />
        </div>
      ) : tab === 'history' && !isNew ? (
        <VersionHistory versions={versions} currentVersionId={flow?.current_version_id || null} />
      ) : (
        <FlowDefinitionEditor definition={definition} onChange={editedDefinition} readOnly={!canEdit} />
      )}

      {flow && pendingAction === 'publish' && (
        <ConfirmDialog
          title="Publish flow"
          message="New runs will start from this version. Runs already in progress keep their own version."
          target={flow.name}
          tone="positive"
          icon={Rocket}
          confirmLabel="Publish"
          busy={saving}
          onConfirm={confirmPublish}
          onClose={() => setPendingAction(null)}
        >
          <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
            What changed in this version?
          </label>
          <textarea
            value={releaseNotes}
            onChange={e => setReleaseNotes(e.target.value)}
            rows={3}
            placeholder="Optional. Saved with the published version."
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 resize-none"
          />
        </ConfirmDialog>
      )}
      {flow && pendingAction === 'retire' && (
        <ConfirmDialog
          title="Retire flow"
          message="Technicians can no longer start this flow. Its versions and past runs stay."
          target={flow.name}
          tone="warning"
          icon={Archive}
          confirmLabel="Retire"
          busy={saving}
          onConfirm={handleRetire}
          onClose={() => setPendingAction(null)}
        />
      )}
      {flow && pendingAction === 'delete' && (
        <ConfirmDialog
          title="Delete flow"
          message="This draft will be removed for good. This cannot be undone."
          target={flow.name}
          icon={Trash2}
          confirmLabel="Delete"
          busy={saving}
          onConfirm={handleDelete}
          onClose={() => setPendingAction(null)}
        />
      )}
    </div>
  )
}

function VersionHistory({ versions, currentVersionId }: { versions: TroubleshootingFlowVersion[]; currentVersionId: string | null }) {
  if (versions.length === 0) {
    return (
      <div className="bg-white border border-dashed border-slate-200 rounded-xl py-14 text-center">
        <BookOpen className="w-9 h-9 text-slate-200 mx-auto mb-2" />
        <p className="text-[13px] text-slate-400">Nothing published yet.</p>
        <p className="text-[12px] text-slate-300 mt-1">
          Each publication freezes one version that its runs keep reading forever.
        </p>
      </div>
    )
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
      {versions.map(version => (
        <div key={version.id} className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold text-slate-800">Version {version.version}</span>
            {version.id === currentVersionId && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                current
              </span>
            )}
            <span className="text-[11px] text-slate-400">
              {version.step_count} steps · published {new Date(version.published_at).toLocaleString()}
            </span>
          </div>
          {version.notes && <p className="text-[12px] text-slate-500 mt-1">{version.notes}</p>}
          <p className="text-[11px] text-slate-400 mt-1 font-mono">{version.id}</p>
        </div>
      ))}
    </div>
  )
}
