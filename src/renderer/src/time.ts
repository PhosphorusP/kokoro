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

export function formatTime(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

export function daysUntil(iso: string): number {
  const diff = new Date(iso).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)))
}

const CN_DIGIT = '〇一二三四五六七八九'

/** 量词前的数量,如 2 → "两"、7 → "七" */
export function cnCount(n: number): string {
  return n === 2 ? '两' : cnNumber(n)
}

/** 1-99 的汉字数字,如 7 → "七"、21 → "二十一" */
export function cnNumber(n: number): string {
  if (n < 10) return CN_DIGIT[n]
  if (n === 10) return '十'
  if (n < 20) return `十${CN_DIGIT[n % 10]}`
  const ones = n % 10
  return `${CN_DIGIT[Math.floor(n / 10)]}十${ones ? CN_DIGIT[ones] : ''}`
}

/** 信件落款式的日期,如 "二〇二六年七月九日" */
export function formatLetterDate(iso: string): string {
  const date = new Date(iso)
  const year = String(date.getFullYear())
    .split('')
    .map((digit) => CN_DIGIT[Number(digit)])
    .join('')
  return `${year}年${cnNumber(date.getMonth() + 1)}月${cnNumber(date.getDate())}日`
}

/** 本地自然日的稳定分组键,不受 UTC 日期边界影响 */
export function localDateKey(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 寄出记录的日期标题,近期使用相对日期,更早的日期保留书信感 */
export function describeLetterDay(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (localDateKey(date) === localDateKey(now)) return '今天'

  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (localDateKey(date) === localDateKey(yesterday)) return '昨天'

  if (date.getFullYear() === now.getFullYear()) {
    return `${cnNumber(date.getMonth() + 1)}月${cnNumber(date.getDate())}日`
  }
  return formatLetterDate(iso)
}

/** 一天里的时段,如 "清晨"、"夜里" */
export function timeOfDayWord(iso: string): string {
  const hour = new Date(iso).getHours()
  if (hour < 5) return '深夜'
  if (hour < 8) return '清晨'
  if (hour < 11) return '上午'
  if (hour < 13) return '正午'
  if (hour < 17) return '午后'
  if (hour < 19) return '黄昏'
  if (hour < 23) return '夜里'
  return '深夜'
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
