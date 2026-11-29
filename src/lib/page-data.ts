export interface PageData {
  url: string
  canonical: string
  title: string
  documentTitle: string
  description: string
  siteName: string
  keywords: string[]
  headings: string[]
  codeLangs: string[]
  text: string
  lang: string
  selection: string
  // The <head> tags described another page and were ignored (see staleHead below)
  //
  staleHead?: boolean
}

// Runs inside the page through chrome.scripting.executeScript, so it must be
// self-contained: no imports, no references to anything outside the function.
//
export function getPageData(): PageData {
  const meta = (selector: string): string =>
    (document.querySelector<HTMLMetaElement>(selector)?.content ?? '').replace(/\s+/g, ' ').trim()
  const textOf = (el: Element): string => ((el as HTMLElement).innerText || el.textContent || '').replace(/\s+/g, ' ').trim()

  const codeLangs = new Set<string>()
  document.querySelectorAll('pre[class], code[class]').forEach((el) => {
    const match = el.className.match(/(?:^|\s)(?:language|lang)-([\w+#.-]+)/i)
    if (match?.[1]) codeLangs.add(match[1].toLowerCase())
  })

  // The page's main content. An <article> only when there's one: a news front page
  // has dozens, and the first is a single small card
  //
  const articles = document.querySelectorAll('article')
  const main =
    document.querySelector('main, [role="main"]') ?? (articles.length === 1 ? articles[0] : null) ?? document.body

  // Selected text, including inside a text box (not password fields)
  //
  const field = document.activeElement
  const fieldSelection =
    (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && /^(?:text|search|url|email)$/.test(field.type))) &&
    field.selectionStart !== null &&
    field.selectionEnd !== null
      ? field.value.slice(field.selectionStart, field.selectionEnd)
      : ''
  const selection = window.getSelection()?.toString() || fieldSelection

  // Sites that change page without reloading (YouTube) can leave the first page's
  // <head> behind: og:title, description and keywords from the video before.
  // Stale when the canonical link or og:url names another page on the same site:
  // a different path, or a query value that differs (watch?v=old vs v=new).
  // Another site's canonical (a syndicated article) is normal, so it's trusted
  //
  const otherPage = (href: string): boolean => {
    if (!href) return false
    try {
      const them = new URL(href, location.href)
      const host = (h: string): string => h.replace(/^(?:www|m)\./, '')
      if (host(them.hostname) !== host(location.hostname)) return false
      const path = (p: string): string => p.replace(/\/+$/, '')
      if (path(them.pathname) !== path(location.pathname)) return true
      const here = new URLSearchParams(location.search)
      return [...them.searchParams].some(([key, value]) => here.get(key) !== value)
    } catch {
      return false
    }
  }
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? ''
  const staleHead = otherPage(canonical) || otherPage(meta('meta[property="og:url"]'))
  const headMeta = (selector: string): string => (staleHead ? '' : meta(selector))

  return {
    url: location.href,
    canonical: staleHead ? '' : canonical,
    title: headMeta('meta[property="og:title"]') || headMeta('meta[name="twitter:title"]') || document.title.trim(),
    documentTitle: document.title.trim(),
    description:
      headMeta('meta[name="description"]') ||
      headMeta('meta[property="og:description"]') ||
      headMeta('meta[name="twitter:description"]'),
    siteName: meta('meta[property="og:site_name"]') || meta('meta[name="application-name"]'),
    keywords: headMeta('meta[name="keywords"]')
      .split(',')
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .slice(0, 20),
    headings: [...document.querySelectorAll('h1, h2, h3')].map(textOf).filter(Boolean).slice(0, 20),
    codeLangs: [...codeLangs],
    text: main ? textOf(main).slice(0, 4000) : '',
    lang: document.documentElement.lang || '',
    selection: selection.replace(/\s+/g, ' ').trim().slice(0, 200),
    staleHead,
  }
}

// Used when the page can't be scripted (chrome:// pages, the Web Store, PDFs)
//
export function pageDataFromTab(tab: chrome.tabs.Tab): PageData {
  const title = tab.title ?? ''
  return {
    url: tab.url ?? '',
    canonical: '',
    title,
    documentTitle: title,
    description: '',
    siteName: '',
    keywords: [],
    headings: [],
    codeLangs: [],
    text: '',
    lang: '',
    selection: '',
  }
}
