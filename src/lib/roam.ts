import { normalizeTag } from '@/lib/tags'

// Builds the text that gets pasted into Roam Research.
//
// With a description:
//   - [Title](https://example.com) #bookmark #css
//       - Short description of the page
//
// Roam turns a pasted markdown list into nested blocks.
//

export interface RoamEntry {
  title: string
  url: string
  description: string
  tags: string[]
}

export interface RoamOptions {
  includeDescription: boolean
}

const MAX_DESCRIPTION = 300

// Single words become #tag, anything with spaces or odd characters becomes #[[tag]]
//
export function toRoamTag(tag: string): string {
  const clean = normalizeTag(tag)
  if (!clean) return ''

  return /^[\w-]+$/u.test(clean) ? `#${clean}` : `#[[${clean}]]`
}

// Square brackets in the link text would break [text](url)
//
export function escapeLinkText(text: string): string {
  return text.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim()
}

// Brackets and spaces in the URL would end the (url) part early
//
export function escapeLinkUrl(url: string): string {
  return url.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20')
}

export function shortenDescription(description: string): string {
  const clean = description.replace(/\s+/g, ' ').trim()
  if (clean.length <= MAX_DESCRIPTION) return clean

  const cut = clean.slice(0, MAX_DESCRIPTION)
  const lastSpace = cut.lastIndexOf(' ')
  return `${cut.slice(0, lastSpace > 200 ? lastSpace : MAX_DESCRIPTION)}…`
}

export function buildRoamString(entry: RoamEntry, options: RoamOptions): string {
  const tags = entry.tags.map(toRoamTag).filter(Boolean).join(' ')
  const link = `[${escapeLinkText(entry.title) || entry.url}](${escapeLinkUrl(entry.url)})`
  const block = [link, tags].filter(Boolean).join(' ')
  const description = shortenDescription(entry.description)

  if (!options.includeDescription || !description) return block

  return `- ${block}\n    - ${description}`
}
