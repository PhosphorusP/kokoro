/**
 * 送达时间点工具。纯函数,主进程与渲染层共用。
 * 时间点是本地时区的 "HH:mm";信写完后,会在下一个时间点送达。
 */

export const DEFAULT_DELIVERY_TIMES = ['08:00']

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidDeliveryTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_PATTERN.test(value)
}

/** 过滤非法值、去重、排序;结果为空时回退默认值 */
export function normalizeDeliveryTimes(value: unknown): string[] {
  const list = Array.isArray(value) ? value.filter(isValidDeliveryTime) : []
  const unique = [...new Set(list)].sort()
  return unique.length > 0 ? unique : [...DEFAULT_DELIVERY_TIMES]
}

function instantAt(base: Date, dayOffset: number, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number)
  const instant = new Date(base)
  instant.setDate(instant.getDate() + dayOffset)
  instant.setHours(hours, minutes, 0, 0)
  return instant
}

/** 最近一次已到达的送达时刻(<= now)。写于这个时刻之前的信都该送达了。 */
export function latestDeliveryInstant(times: string[], now: Date = new Date()): Date {
  let latest = new Date(0)
  for (const dayOffset of [-1, 0]) {
    for (const time of times) {
      const instant = instantAt(now, dayOffset, time)
      if (instant.getTime() <= now.getTime() && instant.getTime() > latest.getTime()) {
        latest = instant
      }
    }
  }
  return latest
}

/** 下一次送达时刻(> now) */
export function nextDeliveryInstant(times: string[], now: Date = new Date()): Date {
  let next: Date | null = null
  for (const dayOffset of [0, 1]) {
    for (const time of times) {
      const instant = instantAt(now, dayOffset, time)
      if (instant.getTime() > now.getTime() && (!next || instant.getTime() < next.getTime())) {
        next = instant
      }
    }
  }
  return next ?? instantAt(now, 1, times[0] ?? DEFAULT_DELIVERY_TIMES[0])
}
