import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type ConfirmTone = 'danger' | 'warning' | 'positive'

interface ConfirmDialogProps {
  title: string
  message: string
  target?: string
  detail?: string | null
  tone?: ConfirmTone
  icon: LucideIcon
  confirmLabel: string
  busy?: boolean
  error?: string | null
  // Extra input the action needs, such as release notes.
  children?: ReactNode
  onConfirm: () => void
  onClose: () => void
}

const TONE_STYLES: Record<ConfirmTone, { badge: string; button: string }> = {
  danger: { badge: 'bg-red-100 text-red-600', button: 'bg-red-600 hover:bg-red-700' },
  warning: { badge: 'bg-amber-100 text-amber-600', button: 'bg-amber-600 hover:bg-amber-700' },
  positive: { badge: 'bg-green-100 text-green-600', button: 'bg-green-600 hover:bg-green-700' },
}

export function ConfirmDialog({
  title,
  message,
  target,
  detail,
  tone = 'danger',
  icon: Icon,
  confirmLabel,
  busy,
  error,
  children,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const styles = TONE_STYLES[tone]

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
        onClick={() => !busy && onClose()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6"
      >
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${styles.badge}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-sm text-slate-500 mt-1">{message}</p>
          </div>
        </div>

        {target && (
          <div className="mt-4 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-[13px] font-semibold text-slate-800 truncate">{target}</p>
          </div>
        )}

        {detail && (
          <p className="mt-3 text-[12px] leading-relaxed text-slate-500">{detail}</p>
        )}

        {children && <div className="mt-4">{children}</div>}

        {error && (
          <div className="mt-3 flex items-start gap-2 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
            <p className="text-[12px] text-red-700">{error}</p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 mt-5">
          <button
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={busy || !!error}
            autoFocus
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${styles.button}`}
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                Processing...
              </>
            ) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
