import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { approveDocument, rejectDocument } from '../services/approvals'
import { approveRevision, getPendingRevisions, rejectRevision, type RevisionCandidate } from '../services/revisions'
import { getDocuments } from '../services/documents'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS, canReviewRecord, pendingReviewCount } from '../lib/permissions'
import { docTypeLabel } from '../lib/templates'
import type { DocStatus } from '../types/database'
import {
  CheckCircle,
  XCircle,
  Clock,
  FileText,
  ChevronDown,
  Eye,
  MoreHorizontal,
  Calendar,
  User,
  Loader2,
  GitBranch,
} from 'lucide-react'

const STATUS_STYLES: Record<DocStatus, string> = {
  Approved: 'bg-green-100 text-green-700',
  'In Review': 'bg-amber-100 text-amber-700',
  Draft: 'bg-slate-100 text-slate-600',
  Rejected: 'bg-red-100 text-red-600',
}

const STATUS_ICONS: Record<DocStatus, React.ElementType> = {
  Approved: CheckCircle,
  'In Review': Clock,
  Draft: FileText,
  Rejected: XCircle,
}

export function Approvals() {
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const [activeStatus, setActiveStatus] = useState<'All' | 'In Review' | 'Approved' | 'Rejected'>('In Review')
  const [selectedDoc, setSelectedDoc] = useState<string | null>(null)
  const [remarks, setRemarks] = useState('')
  const [showActionModal, setShowActionModal] = useState<'approve' | 'reject' | null>(null)
  const [documents, setDocuments] = useState<any[]>([])
  const [revisions, setRevisions] = useState<RevisionCandidate[]>([])
  const [selectedRevision, setSelectedRevision] = useState<RevisionCandidate | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  const canReview = (record: { owner_id?: string | null; author_id?: string | null }) =>
    can(PERMISSIONS.REVIEW_DOCUMENTS) && canReviewRecord({ role: user?.role, id: user?.id }, record)

  useEffect(() => {
    async function loadDocuments() {
      try {
        const data = await getDocuments()
        setDocuments(data)
        const pendingRevisions = await getPendingRevisions()
        setRevisions(pendingRevisions)
      } catch (err) {
        setError('Failed to load documents: ' + (err as Error).message)
        console.error('Error loading documents:', err)
      } finally {
        setLoading(false)
      }
    }
    loadDocuments()
  }, [])

  const refresh = async () => {
    const [updatedDocs, updatedRevisions] = await Promise.all([getDocuments(), getPendingRevisions()])
    setDocuments(updatedDocs)
    setRevisions(updatedRevisions)
  }

  const pendingDocs = documents.filter(doc => doc.status === 'In Review')
  const approvedDocs = documents.filter(doc => doc.status === 'Approved')
  const rejectedDocs = documents.filter(doc => doc.status === 'Rejected')

  // Same rule as the sidebar badge and the dashboard card: only submissions
  // this account may actually decide.
  const reviewQueueCount = pendingReviewCount({ role: user?.role, id: user?.id }, documents, revisions)

  const filteredDocs = activeStatus === 'All'
    ? documents
    : documents.filter(doc => doc.status === activeStatus)

  const handleApprove = async () => {
    if (!selectedDoc || !user) return
    const doc = documents.find(d => d.id === selectedDoc)
    try {
      setActionLoading(true)
      const result = await approveDocument(selectedDoc, user.id, remarks)
      if (result.notificationWarning) {
        console.warn('[Approvals]', result.notificationWarning)
      }
      await logActivity({
        user_id: user?.id,
        action: 'approve',
        target_type: 'document',
        target_id: selectedDoc,
        target_title: doc?.title,
        target_code: doc?.code,
        details: remarks ? `Approved with remarks: ${remarks}` : 'Approved document',
      })
      await refresh()
      setShowActionModal(null)
      setRemarks('')
      setSelectedDoc(null)
    } catch (err) {
      setError('Failed to approve document: ' + (err as Error).message)
    } finally {
      setActionLoading(false)
    }
  }

  const handleReject = async () => {
    if (!selectedDoc || !user) return
    const doc = documents.find(d => d.id === selectedDoc)
    try {
      setActionLoading(true)
      const result = await rejectDocument(selectedDoc, user.id, remarks)
      if (result.notificationWarning) {
        console.warn('[Approvals]', result.notificationWarning)
      }
      await logActivity({
        user_id: user?.id,
        action: 'reject',
        target_type: 'document',
        target_id: selectedDoc,
        target_title: doc?.title,
        target_code: doc?.code,
        details: remarks ? `Rejected with remarks: ${remarks}` : 'Rejected document',
      })
      await refresh()
      setShowActionModal(null)
      setRemarks('')
      setSelectedDoc(null)
    } catch (err) {
      setError('Failed to reject document: ' + (err as Error).message)
    } finally {
      setActionLoading(false)
    }
  }

  const handleApproveRevision = async () => {
    if (!selectedRevision || !user) return
    try {
      setActionLoading(true)
      const result = await approveRevision(selectedRevision.id, remarks)
      if (result.notificationWarning) console.warn('[Approvals]', result.notificationWarning)
      await logActivity({
        user_id: user.id,
        action: 'approve',
        target_type: 'document',
        target_id: selectedRevision.document_id,
        target_title: selectedRevision.document?.title ?? undefined,
        target_code: selectedRevision.document?.code,
        details: `Published revision ${selectedRevision.version}${remarks ? `: ${remarks}` : ''}`,
      })
      await refresh()
      closeRevisionModal()
    } catch (err) {
      setError('Failed to approve revision: ' + (err as Error).message)
    } finally {
      setActionLoading(false)
    }
  }

  const handleRejectRevision = async () => {
    if (!selectedRevision || !user) return
    try {
      setActionLoading(true)
      const result = await rejectRevision(selectedRevision.id, remarks)
      if (result.notificationWarning) console.warn('[Approvals]', result.notificationWarning)
      await logActivity({
        user_id: user.id,
        action: 'reject',
        target_type: 'document',
        target_id: selectedRevision.document_id,
        target_title: selectedRevision.document?.title ?? undefined,
        target_code: selectedRevision.document?.code,
        details: `Rejected revision ${selectedRevision.version}${remarks ? `: ${remarks}` : ''}`,
      })
      await refresh()
      closeRevisionModal()
    } catch (err) {
      setError('Failed to reject revision: ' + (err as Error).message)
    } finally {
      setActionLoading(false)
    }
  }

  const closeRevisionModal = () => {
    setShowActionModal(null)
    setSelectedRevision(null)
    setRemarks('')
  }

  return (
    <div className="space-y-5">
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span className="ml-3 text-sm text-slate-500">Loading approvals...</span>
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
              <h1 className="text-xl font-bold text-slate-900">Document Approvals</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Review and approve or reject pending documents
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg">
                <Clock className="w-4 h-4 text-amber-600" />
                <span className="text-sm font-semibold text-amber-700">{reviewQueueCount} Ready for You</span>
              </div>
            </div>
          </div>

          {/* revisions awaiting approval */}
          {revisions.length > 0 && (
            <div className="bg-white rounded-xl border border-amber-200 p-5">
              <div className="flex items-center gap-2 mb-1">
                <GitBranch className="w-4 h-4 text-amber-600" />
                <h2 className="text-sm font-semibold text-slate-900">Revisions awaiting approval</h2>
                <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700">
                  {revisions.length}
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                New versions stay private until published. Support Agents keep seeing the current approved version.
              </p>

              <div className="space-y-3">
                {revisions.map(rev => (
                  <div key={rev.id} className="border border-slate-200 rounded-lg p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {rev.document?.title ?? 'Document'} · {rev.version}
                          </h3>
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">
                            Revision
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mb-1">
                          {rev.document?.code} · live version {rev.document?.version} · proposed title “{rev.title ?? '—'}”
                        </p>
                        <p className="text-xs text-slate-600 line-clamp-2">{rev.notes || 'No version notes'}</p>
                        <div className="flex items-center gap-4 mt-2">
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-xs text-slate-500">{rev.users?.name || 'Unknown'}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-xs text-slate-500">{new Date(rev.created_at).toLocaleDateString()}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {canReview({ owner_id: rev.document?.owner_id, author_id: rev.author_id }) ? (
                          <>
                            <button
                              onClick={() => {
                                setSelectedRevision(rev)
                                setShowActionModal('approve')
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-lg transition-colors"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              onClick={() => {
                                setSelectedRevision(rev)
                                setShowActionModal('reject')
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-lg transition-colors"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {rev.author_id === user?.id || rev.document?.owner_id === user?.id
                              ? 'Your own submission'
                              : 'Another reviewer must decide'}
                          </span>
                        )}
                        <button
                          onClick={() => navigate(`/documents/${rev.document_id}/versions/${rev.id}`)}
                          className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* status filter tabs */}
          <div className="flex items-center gap-1.5">
            {(['All', 'In Review', 'Approved', 'Rejected'] as const).map(status => {
              const count = status === 'All'
                ? documents.length
                : status === 'In Review'
                ? pendingDocs.length
                : status === 'Approved'
                ? approvedDocs.length
                : rejectedDocs.length

              return (
                <button
                  key={status}
                  onClick={() => setActiveStatus(status)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    activeStatus === status
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {status}
                  <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${
                    activeStatus === status ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* documents list */}
          <div className="space-y-3">
            {filteredDocs.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <FileText className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-400">No documents found</p>
                <p className="text-xs text-slate-300 mt-1">Try adjusting the status filter</p>
              </div>
            ) : (
              filteredDocs.map(doc => {
                const statusKey = doc.status as DocStatus
                const StatusIcon = STATUS_ICONS[statusKey]
                return (
                  <div key={doc.id} className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-sm transition-shadow">
                    <div className="flex items-start justify-between gap-4">
                      {/* document info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="text-sm font-semibold text-slate-900">{doc.title}</h3>
                          <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded ${STATUS_STYLES[statusKey]}`}>
                            <StatusIcon className="w-3 h-3" />
                            {doc.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mb-2">{doc.code} · {docTypeLabel(doc.type)}</p>
                        <p className="text-xs text-slate-600 line-clamp-2">{doc.description}</p>

                        {/* metadata */}
                        <div className="flex items-center gap-4 mt-3">
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-xs text-slate-500">{doc.users?.name || 'Unknown'}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-xs text-slate-500">{new Date(doc.updated_at).toLocaleDateString()}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-xs text-slate-500">{doc.version}</span>
                          </div>
                        </div>
                      </div>

                      {/* actions */}
                      {doc.status === 'In Review' && (
                        <div className="flex items-center gap-2">
                          {canReview({ owner_id: doc.owner_id }) ? (
                            <>
                              <button
                                onClick={() => {
                                  setSelectedDoc(doc.id)
                                  setShowActionModal('approve')
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-lg transition-colors"
                              >
                                <CheckCircle className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedDoc(doc.id)
                                  setShowActionModal('reject')
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-lg transition-colors"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {doc.owner_id === user?.id ? 'Your own submission' : 'Another reviewer must decide'}
                            </span>
                          )}
                          <button onClick={() => navigate(`/documents/${doc.id}`)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {doc.status !== 'In Review' && (
                        <div className="flex items-center gap-2">
                          <button onClick={() => navigate(`/documents/${doc.id}`)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* approval chain preview */}
                    {doc.approvals && doc.approvals.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-400 uppercase">Approval Chain</span>
                          <div className="flex-1 flex items-center gap-1">
                            {doc.approvals.map((step: any, i: number) => {
                              const isApproved = step.status === 'Approved'
                              const isPending = step.status === 'Pending'
                              const isRejected = step.status === 'Rejected'

                              return (
                                <div key={step.id} className="flex items-center gap-1">
                                  <div
                                    className={`w-2 h-2 rounded-full ${
                                      isApproved ? 'bg-green-500' : isPending ? 'bg-amber-500' : isRejected ? 'bg-red-500' : 'bg-slate-300'
                                    }`}
                                  />
                                  <span className="text-xs text-slate-500 truncate max-w-24">{step.step}</span>
                                  {i < doc.approvals.length - 1 && (
                                    <ChevronDown className="w-3 h-3 text-slate-300" />
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>

          {/* action modal */}
          {(showActionModal && (selectedDoc || selectedRevision)) && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setShowActionModal(null); setSelectedRevision(null) }} />
              <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
                <div className="flex items-start gap-3 mb-4">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                    showActionModal === 'approve' ? 'bg-green-100' : 'bg-red-100'
                  }`}>
                    {showActionModal === 'approve' ? (
                      <CheckCircle className="w-5 h-5 text-green-600" />
                    ) : (
                      <XCircle className="w-5 h-5 text-red-600" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {selectedRevision
                        ? (showActionModal === 'approve' ? 'Publish Revision' : 'Reject Revision')
                        : (showActionModal === 'approve' ? 'Approve Document' : 'Reject Document')}
                    </h3>
                    <p className="text-sm text-slate-500 mt-1">
                      {selectedRevision
                        ? (showActionModal === 'approve'
                            ? `Version ${selectedRevision.version} will replace the live document content and become visible to users.`
                            : `Version ${selectedRevision.version} will be discarded from publishing. The live document stays unchanged.`)
                        : (showActionModal === 'approve'
                            ? 'This document will be marked as approved and available for use.'
                            : 'This document will be rejected and returned to the author for revisions.')}
                    </p>
                  </div>
                </div>

                <div className="mb-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Remarks (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={remarks}
                    onChange={e => setRemarks(e.target.value)}
                    placeholder="Add any comments or feedback..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => { setShowActionModal(null); setSelectedRevision(null) }}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={
                      selectedRevision
                        ? (showActionModal === 'approve' ? handleApproveRevision : handleRejectRevision)
                        : (showActionModal === 'approve' ? handleApprove : handleReject)
                    }
                    disabled={actionLoading}
                    className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      showActionModal === 'approve'
                        ? 'bg-green-600 hover:bg-green-700'
                        : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {actionLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                        Processing...
                      </>
                    ) : (
                      showActionModal === 'approve' ? 'Approve' : 'Reject'
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
