import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { getFlowCategories, getFlows } from '../services/flows'
import { startRun } from '../services/runs'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS } from '../lib/permissions'
import {
  FLOWS_UNAVAILABLE_MESSAGE,
  FLOW_STATUSES,
  FLOW_STATUS_STYLES,
  isFlowsSchemaMissing,
  stepCount,
} from '../lib/flows'
import { CATEGORY_STYLES, DEVICE_CATEGORIES } from '../lib/devices'
import type { DeviceCategory, FlowStatus, TroubleshootingFlow } from '../types/database'
import {
  BookOpen,
  Filter,
  History,
  Loader2,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react'

export function Flows() {
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const [flows, setFlows] = useState<TroubleshootingFlow[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState<string>('All')
  const [activeDeviceCategory, setActiveDeviceCategory] = useState<DeviceCategory | 'All'>('All')
  const [activeStatus, setActiveStatus] = useState<FlowStatus | 'All'>('All')
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      try {
        const rows = await getFlows()
        setFlows(rows)
        setCategories(await getFlowCategories())
      } catch (err) {
        console.error('Error loading troubleshooting flows:', err)
        if (isFlowsSchemaMissing(err)) setUnavailable(true)
        else setError('Failed to load flows: ' + (err as Error).message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const visible = flows.filter(flow => {
    const term = search.toLowerCase()
    const matchSearch =
      flow.name.toLowerCase().includes(term) ||
      (flow.description || '').toLowerCase().includes(term) ||
      flow.category.toLowerCase().includes(term)
    const matchCategory = activeCategory === 'All' || flow.category === activeCategory
    const matchDevice = activeDeviceCategory === 'All' || flow.device_category === activeDeviceCategory
    const matchStatus = activeStatus === 'All' || flow.status === activeStatus
    return matchSearch && matchCategory && matchDevice && matchStatus
  })

  const canRun = can(PERMISSIONS.RUN_TROUBLESHOOTING_FLOWS)

  const handleRun = async (flow: TroubleshootingFlow) => {
    try {
      setBusyId(flow.id)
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
      console.error('Failed to start run:', err)
      setError('Failed to start the run: ' + (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <span className="ml-3 text-sm text-slate-500">Loading troubleshooting flows...</span>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Guided Troubleshooting</h1>
          {!unavailable && (
            <p className="text-[13px] text-slate-500 mt-0.5">
              {flows.length} flow{flows.length === 1 ? '' : 's'} · branching diagnostics that end in a labelled outcome
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {can(PERMISSIONS.VIEW_TROUBLESHOOTING_RUNS) && (
            <button
              onClick={() => navigate('/troubleshooting/runs')}
              className="flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors"
            >
              <History className="w-3.5 h-3.5" />
              Run history
            </button>
          )}
          {can(PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS) && (
            <button
              onClick={() => navigate('/troubleshooting/new')}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-medium rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New flow
            </button>
          )}
        </div>
      </div>

      {unavailable ? (
        <div className="flex flex-col items-center justify-center bg-amber-50 border border-amber-200 rounded-xl py-14 px-6 text-center">
          <ShieldAlert className="w-10 h-10 text-amber-300 mb-3" />
          <p className="text-[13px] font-semibold text-amber-900">{FLOWS_UNAVAILABLE_MESSAGE}</p>
          <p className="text-[12px] text-amber-700 mt-1 max-w-md">
            Documents, devices and templates keep working normally until the setup is finished.
          </p>
        </div>
      ) : (
        <>
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
              <input
                type="text"
                placeholder="Search flows by name, description or category…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white placeholder:text-slate-400 transition-colors"
              />
            </div>

            <div className="w-px h-5 bg-slate-200 hidden sm:block" />

            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={activeCategory}
                onChange={e => setActiveCategory(e.target.value)}
                className="text-[12px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-600"
              >
                <option value="All">All Categories</option>
                {categories.map(category => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </div>

            <select
              value={activeDeviceCategory}
              onChange={e => setActiveDeviceCategory(e.target.value as DeviceCategory | 'All')}
              className="text-[12px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-600"
            >
              <option value="All">Any Device Category</option>
              {DEVICE_CATEGORIES.map(category => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              {(['All', ...FLOW_STATUSES] as const).map(status => (
                <button
                  key={status}
                  onClick={() => setActiveStatus(status as FlowStatus | 'All')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    activeStatus === status ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60">
                    <th className="text-left py-3 px-5 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Flow</th>
                    <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Category</th>
                    <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Device</th>
                    <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Steps</th>
                    <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Status</th>
                    <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide hidden lg:table-cell">Updated</th>
                    <th className="py-3 px-3 w-20" />
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-16 text-center">
                        <Wrench className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                        <p className="text-[13px] font-medium text-slate-400">No troubleshooting flows found</p>
                        <p className="text-[12px] text-slate-300 mt-1">
                          Try another filter{can(PERMISSIONS.MANAGE_TROUBLESHOOTING_FLOWS) ? ', or build a new flow' : ''}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    visible.map(flow => (
                      <tr
                        key={flow.id}
                        onClick={() => navigate(`/troubleshooting/${flow.id}`)}
                        className="border-b border-slate-50 hover:bg-slate-50/70 transition-colors group cursor-pointer"
                      >
                        <td className="py-3.5 px-5">
                          <p className="text-[13px] font-semibold text-slate-800 group-hover:text-blue-600 transition-colors leading-tight">
                            {flow.name}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-sm">
                            {flow.description || flow.objective || 'No description'}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 text-[12px] text-slate-600">{flow.category}</td>
                        <td className="py-3.5 px-3">
                          {flow.device_category ? (
                            <span className={`text-[10px] font-semibold px-2 py-1 rounded ${CATEGORY_STYLES[flow.device_category]}`}>
                              {flow.device_category}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-300">Any</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-[12px] text-slate-600">{stepCount(flow.definition)}</td>
                        <td className="py-3.5 px-3">
                          <span className={`text-[10px] font-semibold px-2 py-1 rounded ${FLOW_STATUS_STYLES[flow.status]}`}>
                            {flow.status}
                          </span>
                          {flow.revision > 0 && (
                            <span className="ml-1.5 text-[10px] text-slate-400">v{flow.revision}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-[12px] text-slate-400 hidden lg:table-cell">
                          {new Date(flow.updated_at).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-3">
                          {canRun && flow.status === 'Published' && (
                            <button
                              onClick={e => {
                                e.stopPropagation()
                                handleRun(flow)
                              }}
                              disabled={busyId === flow.id}
                              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors disabled:opacity-40 opacity-0 group-hover:opacity-100"
                              title="Start a run of the current published version"
                            >
                              {busyId === flow.id
                                ? <Loader2 className="w-3 h-3 animate-spin" />
                                : <Play className="w-3 h-3" />}
                              Run
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Showing {visible.length} of {flows.length} flows
              </span>
              <div className="flex items-center gap-4">
                <span className="text-[11px] text-slate-400">
                  {flows.filter(flow => flow.status === 'Published').length} Published
                </span>
                <span className="text-[11px] text-slate-400">
                  {flows.filter(flow => flow.status === 'Draft').length} Draft
                </span>
              </div>
            </div>
          </div>

          <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <BookOpen className="w-3.5 h-3.5" />
            Knowledge steps open documents with the access of whoever runs the flow, never with a privileged key.
          </p>
        </>
      )}
    </div>
  )
}
