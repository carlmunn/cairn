import { beforeEach, describe, expect, it } from 'vitest'
import {
  MAX_RECENT,
  historyKey,
  lastCopied,
  loadRecentTags,
  loadSettings,
  recordCopy,
  recordTags,
  saveSettings,
  updateRecent,
} from '@/lib/storage'

// chrome.storage.local, in memory
//
function fakeChrome(): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  const local = {
    get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items: Record<string, unknown>) => {
      await new Promise((resolve) => setTimeout(resolve, 1))
      Object.assign(data, structuredClone(items))
    },
  }
  ;(globalThis as { chrome?: unknown }).chrome = { storage: { local } }
  return data
}

describe('copy history', () => {
  let data: Record<string, unknown>
  beforeEach(() => {
    data = fakeChrome()
  })

  it('treats www., a trailing / and http(s) as the same link', async () => {
    await recordCopy('https://www.example.com/post/')
    expect(await lastCopied('http://example.com/post')).toBeInstanceOf(Date)
    expect(await lastCopied('https://example.com/other')).toBeUndefined()
  })

  it('still finds links saved before, under the full URL', async () => {
    data.copyHistory = { 'https://www.example.com/old/': '2026-11-20T10:00:00.000Z' }
    expect((await lastCopied('https://www.example.com/old/'))?.toISOString()).toBe('2026-11-20T10:00:00.000Z')
  })

  it('ignores pages with no URL', async () => {
    await recordCopy('')
    expect(await lastCopied('')).toBeUndefined()
  })

  it('keeps query strings and fragments apart', () => {
    expect(historyKey('https://www.youtube.com/watch?v=1')).toBe('youtube.com/watch?v=1')
    expect(historyKey('https://example.com/a#part')).toBe('example.com/a#part')
  })
})

describe('settings', () => {
  beforeEach(() => {
    fakeChrome()
  })

  it('keeps both of two quick changes', async () => {
    await Promise.all([saveSettings({ tagsFirst: false }), saveSettings({ aiEnabled: false })])
    expect(await loadSettings()).toMatchObject({ tagsFirst: false, aiEnabled: false })
  })
})

describe('recent tags', () => {
  beforeEach(() => {
    fakeChrome()
  })

  it('keeps the last copy first and moves a reused tag to the front', async () => {
    await recordTags(['css', 'grid'])
    await recordTags(['ukraine', 'CSS'])
    expect(await loadRecentTags()).toEqual(['ukraine', 'CSS', 'grid'])
  })

  it(`keeps at most ${MAX_RECENT}`, () => {
    const many = Array.from({ length: 12 }, (_, i) => `t${i}`)
    expect(updateRecent([], many)).toHaveLength(MAX_RECENT)
  })
})
