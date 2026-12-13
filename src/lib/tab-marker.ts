// ✨ / ⚠️ at the start of the page title when the AI finishes in a tab I'm not looking at,
// so I can see it in the tab strip. The icon badge only shows for the tab I'm on.
// Runs under activeTab: opening the popup on a tab lets Cairn script it until it navigates
//

export type MarkerState = 'done' | 'error'

export const MARKERS: Record<MarkerState, string> = {
  done: '✨',
  error: '⚠️',
}

const markedKey = (tabId: number): string => `marked:${tabId}`

// --- Run in the page (chrome.scripting serialises these, so no outside references) ---
//

// Keeps the marker on while the site rewrites its own title (unread counts, players).
// Takes itself off when the site changes page without reloading
//
export function addTitleMarker(marker: string): void {
  type Marked = Window & { cairnMarker?: { observer: MutationObserver; strip: () => void } }
  const win = window as Marked
  win.cairnMarker?.strip()

  const prefix = `${marker} `
  const href = location.href
  const apply = (): void => {
    if (location.href !== href) return strip()
    if (!document.title.startsWith(prefix)) document.title = prefix + document.title
  }
  const strip = (): void => {
    observer.disconnect()
    if (document.title.startsWith(prefix)) document.title = document.title.slice(prefix.length)
    delete win.cairnMarker
  }
  const observer = new MutationObserver(apply)

  apply()
  observer.observe(document.head ?? document.documentElement, { subtree: true, childList: true, characterData: true })
  win.cairnMarker = { observer, strip }
}

export function removeTitleMarker(): void {
  ;(window as Window & { cairnMarker?: { strip: () => void } }).cairnMarker?.strip()
}

// --- Chrome side ---------------------------------------------------------------
//

// The tab I'm looking at: active in the focused window. Its badge is visible already
//
async function isVisible(tabId: number): Promise<boolean> {
  const tab = await chrome.tabs.get(tabId)
  if (!tab.active) return false

  const window = await chrome.windows.get(tab.windowId)
  return window.focused
}

export async function markTab(tabId: number, state: MarkerState): Promise<void> {
  try {
    if (await isVisible(tabId)) return

    await chrome.storage.session.set({ [markedKey(tabId)]: true })
    await chrome.scripting.executeScript({ target: { tabId }, func: addTitleMarker, args: [MARKERS[state]] })
    // Switched to the tab while the marker went on: onActivated missed it
    //
    if (await isVisible(tabId)) await unmarkTab(tabId)
  } catch {
    // Tab closed, or Cairn can't script it (chrome:// pages, access gone)
    //
  }
}

export async function unmarkTab(tabId: number): Promise<void> {
  const key = markedKey(tabId)
  const stored = await chrome.storage.session.get(key)
  if (!stored[key]) return

  await chrome.storage.session.remove(key)
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: removeTitleMarker })
  } catch {
    // Tab closed or navigated: the marker went with the page
    //
  }
}

export async function forgetMarker(tabId: number): Promise<void> {
  await chrome.storage.session.remove(markedKey(tabId))
}
