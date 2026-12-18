import { beforeEach, describe, expect, it } from 'vitest'
import { clearDraft, getDraft, saveDraft } from '@/lib/draft'

// chrome.storage.session, in memory
//
function fakeSession(): void {
  const data: Record<string, unknown> = {}
  const session = {
    get: async (key: string) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items: Record<string, unknown>) => void Object.assign(data, structuredClone(items)),
    remove: async (key: string) => void delete data[key],
  }
  ;(globalThis as { chrome?: unknown }).chrome = { storage: { session } }
}

describe('draft', () => {
  beforeEach(fakeSession)

  it('keeps my edits for the tab and page', async () => {
    await saveDraft(7, { url: 'https://e.com/a', tags: 'apple, mytag' })
    expect(await getDraft(7, 'https://e.com/a')).toEqual({ url: 'https://e.com/a', tags: 'apple, mytag' })
  })

  it('ignores a draft for the page the tab showed before', async () => {
    await saveDraft(7, { url: 'https://e.com/a', tags: 'mytag' })
    expect(await getDraft(7, 'https://e.com/b')).toBeUndefined()
  })

  it('keeps tabs apart and clears', async () => {
    await saveDraft(7, { url: 'https://e.com/a', title: 'Mine' })
    expect(await getDraft(8, 'https://e.com/a')).toBeUndefined()
    await clearDraft(7)
    expect(await getDraft(7, 'https://e.com/a')).toBeUndefined()
  })
})
