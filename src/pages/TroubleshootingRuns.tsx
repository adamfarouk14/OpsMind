import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getMyRuns, getTeamRuns, type RunQuery } from '../services/runs'
import { getFlowById } from '../services/flows'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS } from '../lib/permissions'
import { RUN_STATUS_STYLES } from '../lib/flows'
import type { FlowRunStatus, TroubleshootingFlow, RunWithAuthor } from '../types/database'
import {
  CircleAlert,
  FileText,
  History,
  Loader2,
  Search,
} from 'lucide-react'

const STATUS_TABS: ('All' | FlowRunStatus)[] = ['All', 'In Progress', 'Completed', 'Abandoned']

export function TroubleshootingRuns() {
  const navigate = useNavigate()
  const { can } = useAuth()

  const [scope, setScope] = useState<'mine' | 'team'>('mine')
  const [status, setStatus] = useState<'All' | FlowRunStatus>('All')
  const [search, setSearch] = useState('')
  const [runs, setRuns] = useState<RunWithAuthor[]>([])
  const [flowNames, setFlowNames] = useState<Record<string, TroubleshootingFlow | undefined>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const canSeeTeam = can(PERMISSIONS.VIEW_ALL_TROUBLESHOOTING_RUNS)

  useEffect(() => {
    if (scope === 'team' && !canSeeTeam) setScope('mine')
  }, [scope, canSeeTeam])

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const query: RunQuery = status === 'All' ? {} : { status }
        const rows = scope === 'team' && canSeeTeam ? await getTeamRuns(query) : await getMyRuns(query)
        if (!active) return
        setRuns(rows)

        // Flow names are read per flow so RLS decides visibility instead of a bulk join.
        const uniqueIds = [...new Set(rows.map(row => row.flow_id))]
        const fetched = await Promise.all(
          uniqueIds.map(async flowId => {
            try {
              return [flowId, await getFlowById(flowId)] as const
            } catch {
              return [flowId, undefined] as const
            }
          }),
        )
        if (!active) return
        setFlowNames(Object.fromEntries(fetched))
      } catch (err) {
        console.error('Failed to load troubleshooting runs:', err)
        if (active) setError((err as Error).message)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [scope, status, canSeeTeam])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return runs
    return runs.filter(run => {
      const flow = flowNames[run.flow_id]
      return (
        (flow?.name || run.flow_id).toLowerCase().includes(term) ||
        (run.outcome || '').toLowerCase().includes(term) ||
        (run.users?.name || '').toLowerCase().includes(term)
      )
    })
  }, [runs, flowNames, search])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Run history</h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Every guided diagnostic ever started, with the outcome it reached
          </p>
        </div>
        <Link
          to="/troubleshooting"
          className="text-[12px] text-slate-500 hover:text-blue-600 transition-colors"
        >
          All flows
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 border-b border-slate-200">
          <button
            onClick={() => setScope('mine')}
            className={`px-3 py-2 text-[12px] font-medium border-b-2 -mb-px transition-colors ${
              scope === 'mine' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            My runs
          </button>
          {canSeeTeam && (
            <button
              onClick={() => setScope('team')}
              className={`px-3 py-2 text-[12px] font-medium border-b-2 -mb-px transition-colors ${
                scope === 'team' ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              Team runs
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search flow, outcome or technician"
            className="pl-8 pr-3 py-2 text-[13px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setStatus(tab)}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-lg border transition-colors ${
              status === tab
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-3">
          <p className="text-[13px] text-red-700">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span className="ml-3 text-sm text-slate-500">Loading runs...</span>
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-xl py-14 text-center">
          <History className="w-9 h-9 text-slate-200 mx-auto mb-2" />
          <p className="text-[13px] text-slate-400">
            {scope === 'team' ? 'No runs recorded in your view yet.' : 'You have not run a flow yet.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {visible.map(run => {
            const flow = flowNames[run.flow_id]
            const lastEntry = run.path[run.path.length - 1]
            return (
              <button
                key={run.id}
                onClick={() => navigate(`/troubleshooting/runs/${run.id}`)}
                className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-slate-800 truncate">
                    {flow?.name || 'Flow no longer readable'}
                  </span>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${RUN_STATUS_STYLES[run.status]}`}>
                    {run.status}
                  </span>
                  {run.outcome && (
                    <span className="text-[11px] text-slate-500">Outcome: {run.outcome}</span>
                  )}
                  {run.case_document_id && (
                    <span className="flex items-center gap-1 text-[11px] text-blue-600">
                      <FileText className="w-3 h-3" />
                      Case recorded
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(run.started_at).toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1 text-[12px] text-slate-500">
                  {scope === 'team' && (
                    <span className="text-slate-600">{run.users?.name || 'Unknown technician'}</span>
                  )}
                  <span>{run.path.length} step{run.path.length === 1 ? '' : 's'} travelled</span>
                  {lastEntry && run.status === 'In Progress' && (
                    <span className="flex items-center gap-1 text-amber-600">
                      <CircleAlert className="w-3 h-3" />
                      still open
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
