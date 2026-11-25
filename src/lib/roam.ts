import { normalizeTag } from '@/lib/tags'

// Builds the text that gets pasted into Roam Research. Default matches how I write
// most entries, tags first:
//
//   - #security #ukraine [Ukraine businesses warned of sabotage](https://www.bbc.co.uk/news/...)
//       - An alert issued on Tuesday warns of an increased risk of sabotage attacks.
//
// Roam turns the pasted markdown list into nested blocks (checked in Roam, Nov 2026).
//

export interface RoamEntry {
  title: string
  url: string
  description: string
  tags: string[]
}

export interface RoamOptions {
  includeDescription: boolean
  tagsFirst: boolean
}

const MAX_DESCRIPTION = 300

// #tag, my camelCase (#aiSkills), or #[[tag]] for anything with odd characters (#[[c#]])
//
export function toRoamTag(tag: string): string {
  const clean = normalizeTag(tag)
  if (!clean) return ''

  return /^[\w-]+$/u.test(clean) ? `#${clean}` : `#[[${clean}]]`
}

// Roam syntax that would turn page text into links, refs or formatting: [[page]],
// ((block)), {{embed}}, attribute::, **bold**, ^^highlight^^, ~~strike~~
//
export function escapeRoamText(text: string): string {
  return text
    .replace(/\[\[/g, '[ [')
    .replace(/\]\]/g, '] ]')
    .replace(/\(\(/g, '( (')
    .replace(/\)\)/g, ') )')
    .replace(/\{\{/g, '{ {')
    .replace(/\}\}/g, '} }')
    .replace(/::/g, ': :')
    .replace(/\*\*|\^\^|~~/g, '')
}

// The description also gets #hashtags and __dunder__ words put in `code`, so pasting
// doesn't create Roam pages or italics: "Join #ukraine talks" -> "Join `#ukraine` talks"
//
export function escapeDescription(text: string): string {
  return escapeRoamText(text)
    .replace(/(^|\s)(#[\p{L}\p{N}_/-]+)/gu, '$1`$2`')
    .replace(/(^|\s)([^\s`]*__[^\s`]*)(?=\s|$)/g, '$1`$2`')
}

// Square brackets in the link text would break [text](url)
//
export function escapeLinkText(text: string): string {
  return escapeRoamText(text.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim())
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
  const block = (options.tagsFirst ? [tags, link] : [link, tags]).filter(Boolean).join(' ')
  const description = escapeDescription(shortenDescription(entry.description))

  if (!options.includeDescription || !description) return block

  return `- ${block}\n    - ${description}`
}
