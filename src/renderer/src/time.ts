export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function formatDate(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
}

export function daysUntil(iso: string): number {
  const diff = new Date(iso).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)))
}

/** 把一个未来时刻说成"今天 21:00 / 明天 08:00"这样的话 */
export function describeInstant(instant: Date): string {
  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  const time = `${pad(instant.getHours())}:${pad(instant.getMinutes())}`
  const dayDiff =
    (new Date(instant).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) /
    (24 * 60 * 60 * 1000)
  if (dayDiff === 0) return `今天 ${time}`
  if (dayDiff === 1) return `明天 ${time}`
  return `${instant.getMonth() + 1} 月 ${instant.getDate()} 日 ${time}`
}
