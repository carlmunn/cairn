// Picks the best title from the page metadata and strips a trailing site name,
// e.g. "Understanding RAID | Ars Technica" -> "Understanding RAID".
//

const SEPARATOR = /\s+[|\-–—·•:»]\s+/

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function looksLikeSiteName(segment: string, siteName: string, host: string): boolean {
  const n = norm(segment)
  if (!n) return false
  if (siteName && n === norm(siteName)) return true

  const hostCore = norm(host.replace(/^(www|m|en|blog|docs)\./, '').split('.')[0] ?? '')
  if (hostCore.length >= 3 && (n === hostCore || n.startsWith(hostCore))) return true

  return ['youtube', 'wikipedia', 'medium', 'github', 'reddit', 'stackoverflow', 'hackernews'].includes(n)
}

export function stripSiteSuffix(title: string, siteName: string, url: string): string {
  let host = ''
  try {
    host = new URL(url).hostname
  } catch {
    host = ''
  }

  let result = title.trim()
  for (;;) {
    const last = lastSeparator(result)
    if (!last) return result

    const segment = result.slice(last.end)
    if (!looksLikeSiteName(segment, siteName, host)) return result

    result = result.slice(0, last.start).trim()
  }
}

function lastSeparator(title: string): { start: number; end: number } | undefined {
  const matches = [...title.matchAll(new RegExp(SEPARATOR.source, 'g'))]
  const last = matches[matches.length - 1]
  if (!last || last.index === undefined || last.index === 0) return undefined

  return { start: last.index, end: last.index + last[0].length }
}

export function pickTitle(title: string, documentTitle: string, siteName: string, url: string): string {
  const chosen = (title || documentTitle || url).replace(/\s+/g, ' ').trim()
  return stripSiteSuffix(chosen, siteName, url)
}
