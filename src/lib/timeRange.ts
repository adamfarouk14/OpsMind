export const TIME_RANGES = ['30D', '90D', '1Y'] as const
export type TimeRange = (typeof TIME_RANGES)[number]

interface RangeConfig {
  days: number
  buckets: number
  bucket: 'week' | 'month'
  caption: string
}

export const RANGE_CONFIG: Record<TimeRange, RangeConfig> = {
  '30D': { days: 30, buckets: 5, bucket: 'week', caption: 'weekly activity over the past 30 days' },
  '90D': { days: 90, buckets: 13, bucket: 'week', caption: 'weekly activity over the past 90 days' },
  '1Y': { days: 365, buckets: 12, bucket: 'month', caption: 'monthly activity over the past 12 months' },
}

export interface TimeBucket {
  label: string
  start: Date
  end: Date
}

// Inclusive lower bound of the selected period.
export function rangeStart(range: TimeRange, now: Date = new Date()): Date {
  const start = new Date(now)
  start.setDate(start.getDate() - RANGE_CONFIG[range].days)
  start.setHours(0, 0, 0, 0)
  return start
}

// Lower bound of the equally long period immediately before, used for real
// trend comparisons.
export function previousRangeStart(range: TimeRange, now: Date = new Date()): Date {
  const start = new Date(rangeStart(range, now))
  start.setDate(start.getDate() - RANGE_CONFIG[range].days)
  return start
}

export function buildTimeBuckets(range: TimeRange, now: Date = new Date()): TimeBucket[] {
  const cfg = RANGE_CONFIG[range]
  const buckets: TimeBucket[] = []
  for (let i = cfg.buckets - 1; i >= 0; i--) {
    if (cfg.bucket === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999)
      buckets.push({ label: start.toLocaleDateString(undefined, { month: 'short' }), start, end })
    } else {
      const end = new Date(now)
      end.setDate(now.getDate() - i * 7)
      end.setHours(23, 59, 59, 999)
      const start = new Date(end)
      start.setDate(end.getDate() - 6)
      start.setHours(0, 0, 0, 0)
      buckets.push({ label: start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), start, end })
    }
  }
  return buckets
}

export const RANGE_LABELS: Record<TimeRange, string> = {
  '30D': 'Last 30 days',
  '90D': 'Last 90 days',
  '1Y': 'Last 12 months',
}
