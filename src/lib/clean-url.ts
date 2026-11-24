// Removes tracking parameters (UTMs, click ids, mailing list ids) from a URL.
// Leaves everything else alone, including parameter order, so the link still works.
//

const TRACKING_PARAMS = new Set([
  // Ad click ids
  //
  'fbclid', 'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid',
  'twclid', 'ttclid', 'li_fat_id', 'epik', 'rb_clickid', 'irclickid', 'irgwc',
  's_kwcid', 'ef_id', 'srsltid',
  // Social and share ids
  //
  'igshid', 'igsh', 'ref_src', 'ref_url', 'rcm', 'trk', 'trackingid',
  // Email and marketing tools
  //
  'mc_cid', 'mc_eid', 'mkt_tok', '_hsenc', '_hsmi', 'hsctatracking', '_kx',
  'ck_subscriber_id', 'wickedid', 'sc_cid', 'vgo_ee', '__s',
  // Analytics. at_* is Piano / AT Internet, on most BBC links (at_medium=RSS)
  //
  '_ga', '_gl', 'spm', 'scm', 'cmpid', 'ocid', 'cvid', 'at_medium', 'at_campaign', 'at_format', 'at_bbc_team',
])

const TRACKING_PREFIXES = ['utm_', 'oly_', 'vero_', 'pk_', 'mtm_', 'hsa_', '__hs', 'at_custom', 'at_link', 'at_ptr']

// Parameters that are only tracking on specific sites
//
const SITE_PARAMS: Array<{ hosts: string[]; params: string[] }> = [
  { hosts: ['youtube.com', 'youtu.be'], params: ['si', 'feature', 'pp', 'ab_channel'] },
  { hosts: ['spotify.com'], params: ['si', 'context'] },
  { hosts: ['twitter.com', 'x.com'], params: ['s', 't'] },
  { hosts: ['amazon.com', 'amazon.co.uk', 'amazon.com.au', 'amazon.de'], params: ['ref', 'ref_', 'pd_rd_w', 'pd_rd_wg', 'pd_rd_r', 'pf_rd_p', 'pf_rd_r', 'content-id', 'linkcode', 'tag'] },
]

export interface CleanUrlResult {
  url: string
  removed: string[]
}

function hostMatches(host: string, domains: string[]): boolean {
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

function isTrackingParam(name: string, host: string): boolean {
  const key = name.toLowerCase()
  if (TRACKING_PARAMS.has(key)) return true
  if (TRACKING_PREFIXES.some((prefix) => key.startsWith(prefix))) return true

  return SITE_PARAMS.some((rule) => hostMatches(host, rule.hosts) && rule.params.includes(key))
}

// Text fragments (#:~:text=...) are added when copying a link to highlighted text
//
function cleanHash(hash: string): string {
  const index = hash.indexOf(':~:')
  if (index === -1) return hash

  const kept = hash.slice(0, index)
  return kept === '#' ? '' : kept
}

// Amazon puts tracking in the path: /dp/B000/ref=sr_1_1
//
function cleanPath(pathname: string, host: string): string {
  if (!host.includes('amazon.')) return pathname

  return pathname.replace(/\/ref=[^/]*$/, '')
}

// Filters the raw query string so the parameters I keep stay exactly as they were.
// (URLSearchParams.delete re-encodes everything: "a%20b" -> "a+b", "1,2" -> "1%2C2")
//
function cleanQuery(search: string, host: string): { search: string; removed: string[] } {
  const removed: string[] = []
  const kept = search
    .replace(/^\?/, '')
    .split('&')
    .filter((pair) => {
      if (!pair) return false

      const name = decodeName(pair.split('=')[0] ?? '')
      if (!isTrackingParam(name, host)) return true
      if (!removed.includes(name)) removed.push(name)
      return false
    })

  return { search: kept.length ? `?${kept.join('&')}` : '', removed }
}

function decodeName(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '))
  } catch {
    return raw
  }
}

export function cleanUrl(input: string): CleanUrlResult {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return { url: input, removed: [] }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { url: input, removed: [] }

  const host = url.hostname.toLowerCase()
  const query = cleanQuery(url.search, host)
  const hash = cleanHash(url.hash)
  const pathname = cleanPath(url.pathname, host)
  const removed = [...query.removed]

  if (hash !== url.hash) removed.push('#:~:text')
  if (pathname !== url.pathname) removed.push('/ref=')
  if (removed.length === 0) return { url: input, removed }

  url.search = query.search
  url.hash = hash
  url.pathname = pathname
  return { url: url.toString(), removed }
}
