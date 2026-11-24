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

  const main = document.querySelector('article, main, [role="main"]') ?? document.body

  return {
    url: location.href,
    canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? '',
    title: meta('meta[property="og:title"]') || meta('meta[name="twitter:title"]') || document.title.trim(),
    documentTitle: document.title.trim(),
    description:
      meta('meta[name="description"]') || meta('meta[property="og:description"]') || meta('meta[name="twitter:description"]'),
    siteName: meta('meta[property="og:site_name"]') || meta('meta[name="application-name"]'),
    keywords: meta('meta[name="keywords"]')
      .split(',')
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .slice(0, 20),
    headings: [...document.querySelectorAll('h1, h2, h3')].map(textOf).filter(Boolean).slice(0, 20),
    codeLangs: [...codeLangs],
    text: main ? textOf(main).slice(0, 4000) : '',
    lang: document.documentElement.lang || '',
    selection: (window.getSelection()?.toString() ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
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
