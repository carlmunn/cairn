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

// My Roam link text is short (median 7 characters), so cap titles
//
export const MAX_TITLE = 50
const MIN_PART = 15

// Small words that shouldn't be left dangling at the end after a cut
//
const DANGLING = /\s+(?:to|of|the|a|an|and|or|but|for|in|on|with|at|by|from|as|is|are|was|how|why|what|vs\.?|[-–—:,;|])$/i

// Punctuation left at the end after a cut: "Britain, France," -> "Britain, France"
//
const TRAILING_PUNCTUATION = /[\s,;:|–—-]+$/

// Prefers a natural break ("Main title: subtitle" -> "Main title"), otherwise cuts at a word
//
export function shortenTitle(title: string, max = MAX_TITLE): string {
  const clean = title.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean

  const breaks = [...clean.matchAll(/:\s|\s[-–—|]\s|[?!]\s/g)]
    .map((match) => (match.index ?? 0) + (/^[?!]/.test(match[0]) ? 1 : 0))
    .filter((end) => end >= MIN_PART && end <= max)
  const lastBreak = breaks[breaks.length - 1]
  if (lastBreak !== undefined) return clean.slice(0, lastBreak).trim()

  // One long word (or a long first word): cut it and show that it was cut
  //
  const space = clean.slice(0, max + 1).lastIndexOf(' ')
  if (space < MIN_PART) return `${clean.slice(0, max - 1)}…`

  let cut = clean.slice(0, space).trim()
  for (;;) {
    const next = cut.replace(DANGLING, '').replace(TRAILING_PUNCTUATION, '').trim()
    if (next === cut) return cut
    cut = next
  }
}

// Pages with no title at all: "example.com/docs/setup" reads better than the full URL
//
export function titleFromUrl(url: string): string {
  try {
    const { hostname, pathname } = new URL(url)
    return `${hostname.replace(/^www\./, '')}${pathname}`.replace(/\/$/, '')
  } catch {
    return url
  }
}

// The whole title, site name removed. Shown as "Full:" when the title gets cut
//
export function fullTitle(title: string, documentTitle: string, siteName: string, url: string): string {
  const chosen = (title || documentTitle).replace(/\s+/g, ' ').trim()
  return chosen ? stripSiteSuffix(chosen, siteName, url) : titleFromUrl(url)
}

export function pickTitle(title: string, documentTitle: string, siteName: string, url: string): string {
  return shortenTitle(fullTitle(title, documentTitle, siteName, url))
}
