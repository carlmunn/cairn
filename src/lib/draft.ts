// What I've edited in the popup for a tab: typed or clicked tags, my own title or
// description. The popup is destroyed when it closes (and Cairn says "safe to close"
// while the AI works), so without this my edits were lost and the next popup started
// again from the suggested tags. Kept until I copy or the tab goes to another page
//

export interface Draft {
  url: string
  tags?: string
  title?: string
  description?: string
}

export const draftKey = (tabId: number): string => `draft:${tabId}`

// Only for the same page: a draft for the page the tab showed before is ignored
//
export async function getDraft(tabId: number, url: string): Promise<Draft | undefined> {
  const stored = await chrome.storage.session.get(draftKey(tabId))
  const draft = stored[draftKey(tabId)] as Draft | undefined
  return draft?.url === url ? draft : undefined
}

export async function saveDraft(tabId: number, draft: Draft): Promise<void> {
  await chrome.storage.session.set({ [draftKey(tabId)]: draft })
}

export async function clearDraft(tabId: number): Promise<void> {
  await chrome.storage.session.remove(draftKey(tabId))
}
