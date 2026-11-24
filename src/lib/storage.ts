// Settings and tag usage, kept in chrome.storage.local
//

export interface Settings {
  aiEnabled: boolean
  includeDescription: boolean
}

const DEFAULT_SETTINGS: Settings = {
  aiEnabled: true,
  includeDescription: true,
}

type TagCounts = Record<string, number>

export async function loadSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings')
  return { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) }
}

export async function saveSettings(changes: Partial<Settings>): Promise<void> {
  const current = await loadSettings()
  await chrome.storage.local.set({ settings: { ...current, ...changes } })
}

async function loadTagCounts(): Promise<TagCounts> {
  const { tagCounts } = await chrome.storage.local.get('tagCounts')
  return (tagCounts as TagCounts | undefined) ?? {}
}

// Most used first. Fed to the AI prompt so it reuses my tags
//
export async function knownTags(): Promise<string[]> {
  const counts = await loadTagCounts()
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag)
}

export async function recordTags(tags: string[]): Promise<void> {
  const counts = await loadTagCounts()
  tags.forEach((tag) => {
    counts[tag] = (counts[tag] ?? 0) + 1
  })
  await chrome.storage.local.set({ tagCounts: counts })
}
