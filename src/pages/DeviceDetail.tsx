import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getDeviceById, countLinkedDocuments, archiveDevice, unarchiveDevice, deleteDevice, isDevicesSchemaMissing } from '../services/devices'
import { logActivity } from '../services/activityLogs'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS } from '../lib/permissions'
import { CATEGORY_STYLES, DEVICES_UNAVAILABLE_MESSAGE, DEVICE_STATUS_STYLES, getDeviceDialogContent, parseSpecs } from '../lib/devices'
import type { DeviceDialogKind } from '../lib/devices'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { docTypePluralLabel } from '../lib/templates'
import type { DeviceWithDocuments, DocStatus, DocType, DocumentWithOwner } from '../types/database'
import {
  ArrowLeft,
  Archive,
  ArchiveRestore,
  Trash2,
  Pencil,
  FileText,
  HardDrive,
  Loader2,
} from 'lucide-react'

const DOC_TYPE_ORDER: DocType[] = ['Technical Document', 'SOP', 'Operational Case', 'Org Info']

const DOC_STATUS_STYLES: Record<DocStatus, string> = {
  Approved: 'bg-green-100 text-green-700',
  'In Review': 'bg-amber-100 text-amber-700',
  Draft: 'bg-slate-100 text-slate-600',
  Rejected: 'bg-red-100 text-red-600',
}

export function DeviceDetail() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { user, can } = useAuth()
  const [device, setDevice] = useState<DeviceWithDocuments | null>(null)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dialogKind, setDialogKind] = useState<DeviceDialogKind | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [linkedCount, setLinkedCount] = useState<number | null>(null)

  const canManage = can(PERMISSIONS.MANAGE_DEVICES)
  const canDelete = can(PERMISSIONS.DELETE_DEVICES)

  useEffect(() => {
    if (!id) return
    async function load() {
      try {
        setDevice(await getDeviceById(id!))
      } catch (err) {
        console.error('Error loading device:', err)
        if (isDevicesSchemaMissing(err)) setUnavailable(true)
        else setError('Failed to load device: ' + (err as Error).message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <span className="ml-3 text-sm text-slate-500">Loading device...</span>
      </div>
    )
  }

  if (unavailable) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('/devices')} className="flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4" />
          Back to Devices
        </button>
        <div className="flex flex-col items-center justify-center bg-amber-50 border border-amber-200 rounded-xl py-14 px-6 text-center">
          <HardDrive className="w-10 h-10 text-amber-300 mb-3" />
          <p className="text-[13px] font-semibold text-amber-900">{DEVICES_UNAVAILABLE_MESSAGE}</p>
        </div>
      </div>
    )
  }

  if (error || !device) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('/devices')} className="flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4" />
          Back to Devices
        </button>
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-sm text-red-700">{error || 'Device not found.'}</p>
        </div>
      </div>
    )
  }

  const grouped = DOC_TYPE_ORDER.map(type => ({
    type,
    rows: (device.documents as DocumentWithOwner[]).filter(doc => doc.type === type),
  })).filter(group => group.rows.length > 0)

  const specs = parseSpecs(device.specifications)

  // The delete warning needs the real link count, so it is read when the dialog opens.
  const openDialog = async (kind: DeviceDialogKind) => {
    setDialogKind(kind)
    setDialogError(null)
    setLinkedCount(null)
    if (kind !== 'delete') return
    try {
      setLinkedCount(await countLinkedDocuments(device.id))
    } catch (err) {
      console.error('Failed to count linked documents:', err)
      setDialogError('The linked documents could not be checked, so the device was not deleted: ' + (err as Error).message)
    }
  }

  const runDialog = async () => {
    if (!dialogKind) return
    const archiving = dialogKind === 'archive'
    try {
      setBusy(true)
      if (dialogKind === 'delete') {
        await deleteDevice(device.id)
        await logActivity({
          user_id: user?.id,
          action: 'delete',
          target_type: 'device',
          target_id: device.id,
          target_title: device.name,
          details: `Deleted device: ${device.name} (${linkedCount || 0} document link(s) removed)`,
        })
        navigate('/devices')
      } else {
        const updated = archiving ? await archiveDevice(device.id) : await unarchiveDevice(device.id)
        await logActivity({
          user_id: user?.id,
          action: 'edit',
          target_type: 'device',
          target_id: device.id,
          target_title: device.name,
          details: `${archiving ? 'Archived' : 'Reactivated'} device: ${device.name}`,
        })
        setDevice({ ...device, status: updated.status })
      }
      setDialogKind(null)
    } catch (err) {
      console.error('Device action failed:', err)
      setDialogError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const closeDialog = () => setDialogKind(null)

  return (
    <div className="space-y-5">
      <button onClick={() => navigate('/devices')} className="flex items-center gap-1.5 text-[13px] text-slate-500 hover:text-slate-700 transition-colors">
        <ArrowLeft className="w-4 h-4" />
        Back to Devices
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
            <HardDrive className="w-5 h-5 text-slate-500" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{device.name}</h1>
            <p className="text-[13px] text-slate-500 mt-0.5">
              {device.manufacturer} · {device.model_number}
            </p>
            <div className="flex items-center gap-2 mt-2">
              <span className={`text-[10px] font-semibold px-2 py-1 rounded ${CATEGORY_STYLES[device.category]}`}>
                {device.category}
              </span>
              <span className={`text-[10px] font-semibold px-2 py-1 rounded ${DEVICE_STATUS_STYLES[device.status]}`}>
                {device.status}
              </span>
            </div>
          </div>
        </div>

        {(canManage || canDelete) && (
          <div className="flex items-center gap-2">
            {canManage && (
              <>
                <button
                  onClick={() => navigate(`/devices/${device.id}/edit`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-[12px] font-medium rounded-lg transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  onClick={() => openDialog(device.status === 'Active' ? 'archive' : 'unarchive')}
                  disabled={busy}
                  className={`flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-[12px] font-medium rounded-lg transition-colors disabled:opacity-40 ${
                    device.status === 'Active'
                      ? 'hover:bg-amber-50 text-amber-600'
                      : 'hover:bg-green-50 text-green-600'
                  }`}
                >
                  {device.status === 'Active'
                    ? <Archive className="w-3.5 h-3.5" />
                    : <ArchiveRestore className="w-3.5 h-3.5" />}
                  {device.status === 'Active' ? 'Archive' : 'Unarchive'}
                </button>
              </>
            )}
            {canDelete && (
              <button
                onClick={() => openDialog('delete')}
                disabled={busy}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-red-50 text-red-600 text-[12px] font-medium rounded-lg transition-colors disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">Device Profile</h2>
            <dl className="grid sm:grid-cols-2 gap-4">
              <div>
                <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Manufacturer</dt>
                <dd className="text-[13px] text-slate-700 mt-1">{device.manufacturer}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Model Number</dt>
                <dd className="text-[13px] text-slate-700 mt-1">{device.model_number}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Category</dt>
                <dd className="text-[13px] text-slate-700 mt-1">{device.category}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Status</dt>
                <dd className="text-[13px] text-slate-700 mt-1">{device.status}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Created</dt>
                <dd className="text-[13px] text-slate-700 mt-1">{new Date(device.created_at).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Last Updated</dt>
                <dd className="text-[13px] text-slate-700 mt-1">{new Date(device.updated_at).toLocaleString()}</dd>
              </div>
            </dl>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Description</h2>
            <p className="text-[13px] text-slate-600 leading-relaxed">
              {device.description || 'No description yet.'}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Specifications</h2>
            {specs.length === 0 ? (
              <p className="text-[13px] text-slate-400">No specifications yet.</p>
            ) : (
              <dl className="divide-y divide-slate-100">
                {specs.map(row => (
                  <div key={`${row.label}-${row.value}`} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-3 py-2">
                    <dt className="text-[12px] font-semibold text-slate-500">{row.label}</dt>
                    <dd className="text-[13px] text-slate-700 whitespace-pre-wrap break-words">{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">
              Related Knowledge
              <span className="ml-1.5 text-[11px] font-semibold text-slate-400">({device.documents.length})</span>
            </h2>

            {grouped.length === 0 ? (
              <div className="text-center py-8">
                <FileText className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                <p className="text-[12px] text-slate-400">No documents linked to this device yet</p>
              </div>
            ) : (
              <div className="space-y-5">
                {grouped.map(group => (
                  <div key={group.type}>
                    <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide mb-2">
                      {docTypePluralLabel(group.type)}
                    </p>
                    <div className="space-y-1.5">
                      {group.rows.map(doc => (
                        <button
                          key={doc.id}
                          onClick={() => navigate(`/documents/${doc.id}`)}
                          className="w-full text-left px-3 py-2 rounded-lg border border-slate-100 hover:bg-slate-50 hover:border-slate-200 transition-colors"
                        >
                          <p className="text-[12px] font-medium text-slate-700 leading-snug">{doc.title}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] text-slate-400">{doc.code}</span>
                            <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${DOC_STATUS_STYLES[doc.status]}`}>
                              {doc.status}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {dialogKind && (
        <ConfirmDialog
          {...getDeviceDialogContent(dialogKind, device, linkedCount)}
          busy={busy}
          error={dialogError}
          onConfirm={runDialog}
          onClose={closeDialog}
        />
      )}
    </div>
  )
}
