export type GroupLabel = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Older'

export const GROUP_ORDER: GroupLabel[] = [
  'Today',
  'Yesterday',
  'Previous 7 days',
  'Older',
]

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function groupLabel(timestamp: number, now = Date.now()): GroupLabel {
  const days = Math.round((startOfDay(now) - startOfDay(timestamp)) / 86_400_000)

  if (days <= 0) {
    return 'Today'
  }

  if (days === 1) {
    return 'Yesterday'
  }

  return days <= 7 ? 'Previous 7 days' : 'Older'
}
