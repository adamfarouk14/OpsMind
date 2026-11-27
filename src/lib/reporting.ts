// Shared by Reports and the activity log export so a downloaded file always
// escapes the same way.

export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map(line => line.map(csvCell).join(',')).join('\r\n')
}

// Real change against the equally long period immediately before the range.
export function trendOf(current: number, previous: number): { text: string; tone: string } {
  if (previous === 0 && current === 0) return { text: 'No change', tone: 'text-slate-400' }
  if (previous === 0) return { text: 'New this period', tone: 'text-green-600' }
  const pct = ((current - previous) / previous) * 100
  const rounded = Math.round(pct)
  if (rounded === 0) return { text: 'No change', tone: 'text-slate-400' }
  return {
    text: `${rounded > 0 ? '+' : ''}${rounded}%`,
    tone: rounded > 0 ? 'text-green-600' : 'text-red-600',
  }
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
