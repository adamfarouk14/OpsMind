import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ConfirmTone } from '../components/ConfirmDialog'
import type { DeviceCategory, DeviceStatus } from '../types/database'

// Shown whenever the devices tables are missing because the P1 migration
// has not been applied yet.
export const DEVICES_UNAVAILABLE_MESSAGE =
  'Devices are not available yet. The Devices module setup has not been completed in the database.'

export const DEVICE_CATEGORIES: DeviceCategory[] = [
  'POS',
  'Interactive Display',
  'Printer',
  'Laptop',
  'Computer',
  'Monitor',
  'Barcode Scanner',
  'Mobile',
  'Server',
  'Network',
  'Software',
  'Other',
]

// Application-managed list: add a name here and both device forms pick it up.
export const DEVICE_MANUFACTURERS: string[] = [
  'Hikvision',
  'Riotouch',
  'Cisco',
  'HP',
  'Dell',
  'Lenovo',
  'ASUS',
  'Acer',
  'Samsung',
  'LG',
  'Epson',
  'Brother',
  'Canon',
  'Zebra',
  'Honeywell',
  'TSC',
  'Xprinter',
  'ViewSonic',
  'BenQ',
  'Newline',
  'SMART Technologies',
  'Promethean',
  'Logitech',
  'Yealink',
]

// Selecting this entry swaps the dropdown for a free text input.
export const NEW_MANUFACTURER = '__new__'

// Curated names plus whatever the saved devices already use, so a manufacturer
// typed once is selectable everywhere next time without touching the database.
export function getManufacturerOptions(known: string[] = []): string[] {
  const extras: string[] = []
  const add = (name?: string | null) => {
    const term = (name || '').trim()
    const taken = [...DEVICE_MANUFACTURERS, ...extras].some(item => item.toLowerCase() === term.toLowerCase())
    if (term && !taken) extras.push(term)
  }
  known.forEach(add)
  return [...DEVICE_MANUFACTURERS, ...extras.sort((a, b) => a.localeCompare(b))]
}

export function isManufacturerTaken(name: string, options: string[]): boolean {
  const term = name.trim().toLowerCase()
  return term !== '' && options.some(option => option.toLowerCase() === term)
}

export const DEVICE_STATUSES: DeviceStatus[] = ['Active', 'Archived']

export const CATEGORY_STYLES: Record<DeviceCategory, string> = {
  POS: 'bg-blue-100 text-blue-700',
  'Interactive Display': 'bg-indigo-100 text-indigo-700',
  Printer: 'bg-teal-100 text-teal-700',
  Laptop: 'bg-purple-100 text-purple-700',
  Computer: 'bg-cyan-100 text-cyan-700',
  Monitor: 'bg-sky-100 text-sky-700',
  'Barcode Scanner': 'bg-amber-100 text-amber-700',
  Mobile: 'bg-rose-100 text-rose-700',
  Server: 'bg-slate-100 text-slate-600',
  Network: 'bg-green-100 text-green-700',
  Software: 'bg-orange-100 text-orange-700',
  Other: 'bg-slate-100 text-slate-600',
}

export const DEVICE_STATUS_STYLES: Record<DeviceStatus, string> = {
  Active: 'bg-green-100 text-green-700',
  Archived: 'bg-slate-100 text-slate-500',
}

export type DeviceDialogKind = 'archive' | 'unarchive' | 'delete'

export interface DeviceDialogContent {
  title: string
  message: string
  target: string
  detail: string | null
  tone: ConfirmTone
  icon: LucideIcon
  confirmLabel: string
}

interface DialogDevice {
  name: string
  manufacturer: string
  model_number: string
}

// One wording for both device pages, so a retired printer reads the same
// whether it is opened from the table or from its own profile.
export function getDeviceDialogContent(
  kind: DeviceDialogKind,
  device: DialogDevice,
  linkedDocuments: number | null
): DeviceDialogContent {
  const target = `${device.name} · ${device.manufacturer} ${device.model_number}`

  if (kind === 'archive') {
    return {
      title: 'Archive device',
      message: 'It stays linked to its documents but cannot be linked to new ones. You can undo this later.',
      target,
      detail: null,
      tone: 'warning',
      icon: Archive,
      confirmLabel: 'Archive',
    }
  }

  if (kind === 'unarchive') {
    return {
      title: 'Unarchive device',
      message: 'It becomes Active again and can be linked to documents.',
      target,
      detail: null,
      tone: 'positive',
      icon: ArchiveRestore,
      confirmLabel: 'Unarchive',
    }
  }

  const detail = linkedDocuments === null
    ? 'Checking how many documents are linked to it…'
    : linkedDocuments === 0
      ? 'No documents are linked to it.'
      : `This will unlink it from ${linkedDocuments} document${linkedDocuments === 1 ? '' : 's'}. The documents themselves are not deleted.`

  return {
    title: 'Delete device',
    message: 'The device profile is removed for good. This cannot be undone.',
    target,
    detail,
    tone: 'danger',
    icon: Trash2,
    confirmLabel: 'Delete',
  }
}

export interface SpecRow {
  label: string
  value: string
}

export const SPEC_LABEL_SUGGESTIONS: string[] = [
  'Processor',
  'Memory',
  'Storage',
  'Display',
  'Graphics',
  'Ports',
  'Operating system',
  'Network',
  'Wireless',
  'Camera',
  'Battery',
  'Power',
  'Weight',
  'Dimensions',
  'Print speed',
  'Resolution',
  'Connectivity',
  'Warranty',
]

// Specifications live in the plain text `devices.specifications` column, so the
// rows travel as JSON there and no schema change is needed.
export function serializeSpecs(rows: SpecRow[]): string | null {
  const kept = compactSpecs(rows)
  return kept.length === 0 ? null : JSON.stringify(kept)
}

export function compactSpecs(rows: SpecRow[]): SpecRow[] {
  return rows
    .map(row => ({ label: row.label.trim(), value: row.value.trim() }))
    .filter(row => row.label !== '' || row.value !== '')
}

// A typed answer with no name would disappear from the table view.
export function hasUnnamedSpec(rows: SpecRow[]): boolean {
  return rows.some(row => row.label.trim() === '' && row.value.trim() !== '')
}

// Rows written by this editor come back as JSON; anything older is read line by
// line, and a `Key: value` line becomes a row so no saved text is lost.
export function parseSpecs(raw?: string | null): SpecRow[] {
  const text = (raw || '').trim()
  if (!text) return []

  if (text.startsWith('[')) {
    const saved = readSpecRows(text)
    if (saved) return saved
  }

  const rows: SpecRow[] = []
  const loose: string[] = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const separator = trimmed.indexOf(':')
    if (separator > 0) {
      rows.push({ label: trimmed.slice(0, separator).trim(), value: trimmed.slice(separator + 1).trim() })
    } else {
      loose.push(trimmed)
    }
  }
  if (loose.length > 0) rows.push({ label: 'Notes', value: loose.join('\n') })
  return rows
}

function readSpecRows(text: string): SpecRow[] | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (!Array.isArray(parsed)) return null
    return compactSpecs(
      parsed.map(item => ({
        label: typeof (item as SpecRow)?.label === 'string' ? (item as SpecRow).label : '',
        value: typeof (item as SpecRow)?.value === 'string' ? (item as SpecRow).value : '',
      }))
    )
  } catch {
    return null
  }
}
