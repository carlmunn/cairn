import roamTags from '@/data/roam-tags.json'
import type { KnownTags } from '@/lib/tags'

// Settings and tag usage, kept in chrome.storage.local
//

export interface Settings {
  aiEnabled: boolean
  includeDescription: boolean
  tagsFirst: boolean
  selectionTag: boolean
}

const DEFAULT_SETTINGS: Settings = {
  aiEnabled: true,
  includeDescription: true,
  tagsFirst: true,
  selectionTag: true,
}

export async function loadSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings')
  return { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) }
}

// One save at a time: two quick changes would otherwise both read the old settings,
// and the second save would undo the first
//
let saving: Promise<unknown> = Promise.resolve()

export function saveSettings(changes: Partial<Settings>): Promise<void> {
  const save = saving.then(async () => {
    const current = await loadSettings()
    await chrome.storage.local.set({ settings: { ...current, ...changes } })
  })
  saving = save.catch(() => undefined)
  return save
}

async function loadTagCounts(): Promise<KnownTags> {
  const { tagCounts } = await chrome.storage.local.get('tagCounts')
  return (tagCounts as KnownTags | undefined) ?? {}
}

// Tags from my Roam export (src/data/roam-tags.json) plus tags used in Cairn.
// Tags I add here (e.g. #ukraine) get picked up on later pages
//
export async function knownTags(): Promise<KnownTags> {
  const merged: KnownTags = { ...(roamTags as KnownTags) }
  const used = await loadTagCounts()
  for (const [tag, count] of Object.entries(used)) {
    const existing = Object.keys(merged).find((name) => name.toLowerCase() === tag.toLowerCase()) ?? tag
    merged[existing] = (merged[existing] ?? 0) + count
  }
  return merged
}

export function mostUsed(known: KnownTags): string[] {
  return Object.entries(known)
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag)
}

// Last tags I copied with, newest first, so going over a subject I can pick the same tag again
//
export const MAX_RECENT = 8

export function updateRecent(recent: string[], tags: string[]): string[] {
  const used = new Set(tags.map((tag) => tag.toLowerCase()))
  return [...tags, ...recent.filter((tag) => !used.has(tag.toLowerCase()))].slice(0, MAX_RECENT)
}

export async function loadRecentTags(): Promise<string[]> {
  const { recentTags } = await chrome.storage.local.get('recentTags')
  return (recentTags as string[] | undefined) ?? []
}

export async function recordTags(tags: string[]): Promise<void> {
  const [counts, recent] = await Promise.all([loadTagCounts(), loadRecentTags()])
  tags.forEach((tag) => {
    counts[tag] = (counts[tag] ?? 0) + 1
  })
  await chrome.storage.local.set({ tagCounts: counts, recentTags: updateRecent(recent, tags) })
}

// Links I've copied before, so Cairn can say "copied on 20 Nov" and I don't add it twice
//

const MAX_HISTORY = 2000

type CopyHistory = Record<string, string>

async function loadHistory(): Promise<CopyHistory> {
  const { copyHistory } = await chrome.storage.local.get('copyHistory')
  return (copyHistory as CopyHistory | undefined) ?? {}
}

// The same page with or without www., a trailing / or https counts as one link
//
export function historyKey(url: string): string {
  try {
    const { hostname, pathname, search, hash } = new URL(url)
    return `${hostname.replace(/^www\./, '')}${pathname.replace(/\/+$/, '')}${search}${hash}`
  } catch {
    return url
  }
}

export async function lastCopied(url: string): Promise<Date | undefined> {
  if (!url) return undefined

  const history = await loadHistory()
  const when = history[historyKey(url)] ?? history[url]
  return when ? new Date(when) : undefined
}

// Oldest dropped past 2000 links. Entries saved before historyKey() used the full URL
//
export async function recordCopy(url: string): Promise<void> {
  if (!url) return

  const history = await loadHistory()
  const key = historyKey(url)
  delete history[url]
  delete history[key]
  history[key] = new Date().toISOString()

  const entries = Object.entries(history)
  const trimmed = Object.fromEntries(entries.slice(Math.max(0, entries.length - MAX_HISTORY)))
  await chrome.storage.local.set({ copyHistory: trimmed })
}
