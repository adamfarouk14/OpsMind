import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDocuments } from '../services/documents'
import { getActivityLogs } from '../services/activityLogs'
import { docTypeLabel } from '../lib/templates'
import {
  RANGE_CONFIG,
  RANGE_LABELS,
  TIME_RANGES,
  buildTimeBuckets,
  previousRangeStart,
  rangeStart,
  type TimeRange,
} from '../lib/timeRange'
import { buildCsv, downloadCsv, trendOf } from '../lib/reporting'
import type { DocType } from '../types/database'
import {
  FileText,
  TrendingUp,
  Clock,
  CheckCircle,
  AlertCircle,
  Calendar,
  Download,
  BarChart3,
  PieChart,
  Loader2,
} from 'lucide-react'

export function Reports() {
  const navigate = useNavigate()
  const [dateRange, setDateRange] = useState<TimeRange>('30D')
  const [documents, setDocuments] = useState<any[]>([])
  const [activityLogs, setActivityLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadData() {
      try {
        const [docs, logs] = await Promise.all([
          getDocuments(),
          getActivityLogs(1000, rangeStart(dateRange).toISOString()),
        ])
        setDocuments(docs)
        setActivityLogs(logs)
      } catch (err) {
        setError('Failed to load reports: ' + (err as Error).message)
        console.error('Error loading reports:', err)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [dateRange])

  const periodStart = rangeStart(dateRange)
  const priorStart = previousRangeStart(dateRange)
  const now = new Date()

  const inPeriod = (d: any) => new Date(d.created_at) >= periodStart && new Date(d.created_at) <= now
  const inPriorPeriod = (d: any) => new Date(d.created_at) >= priorStart && new Date(d.created_at) < periodStart

  const filteredDocuments = documents.filter(inPeriod)
  const priorDocuments = documents.filter(inPriorPeriod)

  const countBy = (docs: any[], status: string) => docs.filter(d => d.status === status).length

  const stats = {
    totalDocs: filteredDocuments.length,
    approvedDocs: countBy(filteredDocuments, 'Approved'),
    inReviewDocs: countBy(filteredDocuments, 'In Review'),
    draftDocs: countBy(filteredDocuments, 'Draft'),
    rejectedDocs: countBy(filteredDocuments, 'Rejected'),
  }

  const priorStats = {
    totalDocs: priorDocuments.length,
    approvedDocs: countBy(priorDocuments, 'Approved'),
    inReviewDocs: countBy(priorDocuments, 'In Review'),
  }

  const share = (count: number) =>
    stats.totalDocs > 0 ? ((count / stats.totalDocs) * 100).toFixed(1) : '0.0'

  const docsByType = (documents.length ? Array.from(new Set(documents.map(d => d.type))) : [])
    .map((type: string) => ({
      type,
      count: filteredDocuments.filter(d => d.type === type).length,
      color:
        type === 'SOP' ? 'bg-blue-500' :
        type === 'Technical Document' ? 'bg-teal-500' :
        type === 'Operational Case' ? 'bg-orange-500' : 'bg-slate-400',
    }))
    .sort((a, b) => b.count - a.count)

  // The chart uses the same period as the cards above it.
  const activitySeries = buildTimeBuckets(dateRange).map(bucket => {
    const inBucket = activityLogs.filter(l => {
      const d = new Date(l.created_at)
      return d >= bucket.start && d <= bucket.end
    })
    return {
      label: bucket.label,
      created: inBucket.filter(l => l.action === 'create').length,
      updated: inBucket.filter(l => l.action === 'edit').length,
    }
  })

  const maxActivityValue = Math.max(...activitySeries.flatMap(d => [d.created, d.updated]), 1)

  const recentDocuments = [...filteredDocuments]
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 5)

  const exportCsv = () => {
    const headers = ['Code', 'Title', 'Type', 'Status', 'Version', 'Owner', 'Created', 'Updated']
    const rows = filteredDocuments.map(d => [
      d.code,
      d.title,
      docTypeLabel(d.type as DocType),
      d.status,
      d.version,
      d.users?.name ?? '',
      new Date(d.created_at).toLocaleString(),
      new Date(d.updated_at).toLocaleString(),
    ])
    const csv = buildCsv(headers, rows)
    downloadCsv(`opsmind-report-${dateRange}.csv`, csv)
  }

  return (
    <div className="space-y-5">
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span className="ml-3 text-sm text-slate-500">Loading reports...</span>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {!loading && !error && (
        <>
      {/* header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Reports & Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {RANGE_LABELS[dateRange]} · {documents.length} documents your account can access
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={filteredDocuments.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-slate-200 bg-white hover:bg-slate-50 rounded-lg font-medium text-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            Export {RANGE_LABELS[dateRange]} CSV
          </button>
        </div>
      </div>

      {/* date range selector */}
      <div className="flex items-center gap-1.5">
        {TIME_RANGES.map(range => (
          <button
            key={range}
            onClick={() => setDateRange(range)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              dateRange === range
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {range}
          </button>
        ))}
        <span className="text-xs text-slate-400 ml-2">Every figure below covers the selected period.</span>
      </div>

      {/* overview cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <FileText className="w-5 h-5 text-blue-600" />
            </div>
            <span className={`text-xs font-medium ${trendOf(stats.totalDocs, priorStats.totalDocs).tone}`}>
              {trendOf(stats.totalDocs, priorStats.totalDocs).text}
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{stats.totalDocs}</p>
          <p className="text-xs text-slate-500 mt-1">Documents Created</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center">
              <CheckCircle className="w-5 h-5 text-green-600" />
            </div>
            <span className={`text-xs font-medium ${trendOf(stats.approvedDocs, priorStats.approvedDocs).tone}`}>
              {trendOf(stats.approvedDocs, priorStats.approvedDocs).text}
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{stats.approvedDocs}</p>
          <p className="text-xs text-slate-500 mt-1">Approved Documents</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <span className={`text-xs font-medium ${trendOf(stats.inReviewDocs, priorStats.inReviewDocs).tone}`}>
              {trendOf(stats.inReviewDocs, priorStats.inReviewDocs).text}
            </span>
          </div>
          <p className="text-2xl font-bold text-slate-900">{stats.inReviewDocs}</p>
          <p className="text-xs text-slate-500 mt-1">Pending Review</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-lg bg-slate-50 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-slate-600" />
            </div>
            <span className="text-xs font-medium text-slate-400">of {stats.totalDocs} created</span>
          </div>
          <p className="text-2xl font-bold text-slate-900">
            {stats.totalDocs > 0 ? ((stats.approvedDocs / stats.totalDocs) * 100).toFixed(1) : '0.0'}%
          </p>
          <p className="text-xs text-slate-500 mt-1">Approval Rate</p>
        </div>
      </div>

      {/* charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* documents by type */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <PieChart className="w-4 h-4" />
              Documents Created by Type
            </h2>
          </div>

          {docsByType.length === 0 ? (
            <p className="text-xs text-slate-400">No documents were created in this period.</p>
          ) : (
            <div className="space-y-3">
              {docsByType.map(item => (
                <div key={item.type} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0">
                    <div className={`w-3 h-3 rounded-full ${item.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-slate-900">{docTypeLabel(item.type)}</span>
                      <span className="text-xs text-slate-500">{item.count}</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-1.5">
                      <div
                        className={`${item.color} h-1.5 rounded-full transition-all`}
                        style={{ width: `${(item.count / stats.totalDocs) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* activity chart */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4" />
              Document Activity
            </h2>
            <span className="text-[10px] text-slate-400">{RANGE_CONFIG[dateRange].caption}</span>
          </div>

          <div className="flex items-end gap-2 h-32 px-1">
            {activitySeries.map((d, i) => {
              const createdH = Math.round((d.created / maxActivityValue) * 100)
              const updatedH = Math.round((d.updated / maxActivityValue) * 100)
              const isCurrent = i === activitySeries.length - 1

              return (
                <div key={`${d.label}-${i}`} className="flex-1 flex flex-col items-center gap-1">
                  <div className="flex items-end gap-0.5 w-full justify-center">
                    <div
                      className={`w-[42%] rounded-t-sm transition-all ${isCurrent ? 'bg-blue-600' : 'bg-blue-300'}`}
                      style={{ height: `${createdH}%` }}
                    />
                    <div
                      className={`w-[42%] rounded-t-sm transition-all ${isCurrent ? 'bg-blue-400' : 'bg-blue-200'}`}
                      style={{ height: `${updatedH}%` }}
                    />
                  </div>
                  <span className={`text-[8px] text-center leading-tight ${isCurrent ? 'text-blue-600 font-semibold' : 'text-slate-400'}`}>
                    {d.label}
                  </span>
                </div>
              )
            })}
          </div>

          <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-2 rounded-sm bg-blue-500" />
              <span className="text-[10px] text-slate-500">Created</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-2 rounded-sm bg-blue-200" />
              <span className="text-[10px] text-slate-500">Updated</span>
            </div>
            <span className="ml-auto text-[10px] text-slate-400">
              {activityLogs.length} logged actions in period
            </span>
          </div>
        </div>
      </div>

      {/* status breakdown */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <FileText className="w-4 h-4" />
          Status Of Documents Created In {RANGE_LABELS[dateRange]}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-green-50 rounded-lg border border-green-100">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="w-4 h-4 text-green-600" />
              <span className="text-xs font-semibold text-green-700">Approved</span>
            </div>
            <p className="text-2xl font-bold text-green-900">{stats.approvedDocs}</p>
            <p className="text-xs text-green-600 mt-1">{share(stats.approvedDocs)}% of total</p>
          </div>

          <div className="p-4 bg-amber-50 rounded-lg border border-amber-100">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-semibold text-amber-700">In Review</span>
            </div>
            <p className="text-2xl font-bold text-amber-900">{stats.inReviewDocs}</p>
            <p className="text-xs text-amber-600 mt-1">{share(stats.inReviewDocs)}% of total</p>
          </div>

          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="w-4 h-4 text-slate-600" />
              <span className="text-xs font-semibold text-slate-700">Draft</span>
            </div>
            <p className="text-2xl font-bold text-slate-900">{stats.draftDocs}</p>
            <p className="text-xs text-slate-600 mt-1">{share(stats.draftDocs)}% of total</p>
          </div>

          <div className="p-4 bg-red-50 rounded-lg border border-red-100">
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span className="text-xs font-semibold text-red-700">Rejected</span>
            </div>
            <p className="text-2xl font-bold text-red-900">{stats.rejectedDocs}</p>
            <p className="text-xs text-red-600 mt-1">{share(stats.rejectedDocs)}% of total</p>
          </div>
        </div>
      </div>

      {/* recent documents table */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4" />
            Recently Updated Documents
          </h2>
          <button
            onClick={() => navigate('/documents')}
            className="text-xs text-blue-600 hover:underline font-medium"
          >
            View All
          </button>
        </div>

        {recentDocuments.length === 0 ? (
          <p className="text-xs text-slate-400">No documents were created in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="text-left py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Document</th>
                  <th className="text-left py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Type</th>
                  <th className="text-left py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Status</th>
                  <th className="text-left py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Updated</th>
                </tr>
              </thead>
              <tbody>
                {recentDocuments.map(doc => (
                  <tr
                    key={doc.id}
                    onClick={() => navigate(`/documents/${doc.id}`)}
                    className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 px-3">
                      <p className="text-xs font-medium text-slate-900">{doc.title}</p>
                      <p className="text-[10px] text-slate-400">{doc.code}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="text-[10px] text-slate-600">{docTypeLabel(doc.type)}</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        doc.status === 'Approved' ? 'bg-green-100 text-green-700' :
                        doc.status === 'In Review' ? 'bg-amber-100 text-amber-700' :
                        doc.status === 'Draft' ? 'bg-slate-100 text-slate-600' :
                        'bg-red-100 text-red-600'
                      }`}>
                        {doc.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-500">{new Date(doc.updated_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  )
}
