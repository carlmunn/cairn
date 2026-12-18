import { aiStatus } from '@/lib/ai'
import { chromeJobDeps, clearCopied, clearJob, runJob, setBadge, type AiJobRequest } from '@/lib/ai-jobs'
import { clearDraft } from '@/lib/draft'
import { forgetMarker, unmarkTab } from '@/lib/tab-marker'

// Background service worker: runs the AI for the popup so it isn't lost when the
// popup closes. The popup reads the result from chrome.storage.session.
//

function isAiRequest(message: unknown): message is AiJobRequest {
  return typeof message === 'object' && message !== null && (message as { type?: unknown }).type === 'cairn:ai'
}

// Popup asks whether the background can reach the Prompt API before handing work over
//
function isStatusRequest(message: unknown): message is { type: 'cairn:ai-status'; lang: string } {
  return typeof message === 'object' && message !== null && (message as { type?: unknown }).type === 'cairn:ai-status'
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (isStatusRequest(message)) {
    void aiStatus(message.lang).then(sendResponse)
    return true
  }
  if (!isAiRequest(message)) return false

  void runJob(message, chromeJobDeps).then(sendResponse)
  return true
})

// New page in the tab: the old result, my popup edits, the copied ✓ and the badge no
// longer apply. (The popup puts the ✓ back if I've copied the new page before)
//
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'loading') return

  void Promise.all([clearJob(tabId), clearDraft(tabId), clearCopied(tabId), forgetMarker(tabId)]).then(() =>
    setBadge(tabId, 'clear'),
  )
})

chrome.tabs.onRemoved.addListener(
  (tabId) => void Promise.all([clearJob(tabId), clearDraft(tabId), clearCopied(tabId), forgetMarker(tabId)]),
)

// Back on a tab with ✨ / ⚠️ in its title: I've seen it, the badge carries on from here
//
chrome.tabs.onActivated.addListener(({ tabId }) => void unmarkTab(tabId))

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return

  void chrome.tabs.query({ active: true, windowId }).then(([tab]) => {
    if (tab?.id !== undefined) void unmarkTab(tab.id)
  })
})
