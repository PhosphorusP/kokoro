/** 极简 front matter:只处理本应用自己写出的格式 */
export function renderFrontMatter(fields: Record<string, string | string[]>): string {
  const lines = ['---']
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      lines.push(`${key}:`)
      for (const item of value) lines.push(`  - ${JSON.stringify(item)}`)
    } else {
      lines.push(`${key}: ${JSON.stringify(value)}`)
    }
  }
  lines.push('---', '')
  return lines.join('\n')
}

export function parseDocument(document: string): {
  fields: Record<string, string | string[]>
  body: string
} {
  if (!document.startsWith('---\n')) return { fields: {}, body: document }
  const end = document.indexOf('\n---\n', 4)
  if (end === -1) return { fields: {}, body: document }

  const raw = document.slice(4, end)
  const body = document.slice(end + 5)
  const fields: Record<string, string | string[]> = {}
  let currentList: string[] | null = null

  for (const line of raw.split(/\r?\n/)) {
    const listMatch = line.match(/^\s+-\s+(.*)$/)
    if (listMatch && currentList) {
      try {
        currentList.push(JSON.parse(listMatch[1]))
      } catch {
        currentList.push(listMatch[1])
      }
      continue
    }
    const sep = line.indexOf(':')
    if (sep <= 0) continue
    const key = line.slice(0, sep).trim()
    const value = line.slice(sep + 1).trim()
    if (!value) {
      currentList = []
      fields[key] = currentList
      continue
    }
    currentList = null
    try {
      fields[key] = JSON.parse(value)
    } catch {
      fields[key] = value
    }
  }

  return { fields, body }
}
