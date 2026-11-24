import { suggestWithAi, type AiSuggestion } from '@/lib/ai'
import { describeError, logError, logInfo } from '@/lib/log'
import type { PageData } from '@/lib/page-data'

// AI runs in the background service worker so it carries on when the popup closes.
// One job per tab, kept in chrome.storage.session; the icon badge shows its state.
//

export interface AiJobRequest {
  type: 'cairn:ai'
  tabId: number
  url: string
  page: PageData
  title: string
  knownTags: string[]
}

export type AiJobStatus = 'running' | 'done' | 'error'

export interface AiJob {
  url: string
  status: AiJobStatus
  startedAt: number
  finishedAt?: number
  suggestion?: AiSuggestion
  error?: string
}

export const jobKey = (tabId: number): string => `aiJob:${tabId}`

// What the badge says for each state. Empty clears it
//
export const BADGE: Record<AiJobStatus | 'clear', { text: string; color: string }> = {
  running: { text: '…', color: '#6b7785' },
  done: { text: '✓', color: '#1f8a4c' },
  error: { text: '!', color: '#c0392b' },
  clear: { text: '', color: '#6b7785' },
}

// The Chrome APIs used, passed in so the job runner can be tested without Chrome
//
export interface JobDeps {
  getJob: (tabId: number) => Promise<AiJob | undefined>
  setJob: (tabId: number, job: AiJob) => Promise<void>
  setBadge: (tabId: number, state: AiJobStatus | 'clear') => Promise<void>
  suggest: (page: PageData, title: string, knownTags: string[]) => Promise<AiSuggestion>
  keepAlive: () => () => void
  now: () => number
}

// Same page already running or done: reuse it instead of asking the model again
//
export async function runJob(request: AiJobRequest, deps: JobDeps): Promise<AiJob> {
  const existing = await deps.getJob(request.tabId)
  if (existing && existing.url === request.url && existing.status !== 'error') return existing

  const job: AiJob = { url: request.url, status: 'running', startedAt: deps.now() }
  await deps.setJob(request.tabId, job)
  await deps.setBadge(request.tabId, 'running')
  logInfo(`AI job started for tab ${request.tabId}`)

  const stopKeepAlive = deps.keepAlive()
  try {
    const suggestion = await deps.suggest(request.page, request.title, request.knownTags)
    const done: AiJob = { ...job, status: 'done', suggestion, finishedAt: deps.now() }
    await deps.setJob(request.tabId, done)
    await deps.setBadge(request.tabId, 'done')
    logInfo(`AI job done in ${done.finishedAt! - job.startedAt}ms`)
    return done
  } catch (error) {
    const failed: AiJob = { ...job, status: 'error', error: describeError(error), finishedAt: deps.now() }
    await deps.setJob(request.tabId, failed)
    await deps.setBadge(request.tabId, 'error')
    logError('AI job failed:', error)
    return failed
  } finally {
    stopKeepAlive()
  }
}

// --- Chrome implementations ---------------------------------------------------
//

export async function getJob(tabId: number): Promise<AiJob | undefined> {
  const stored = await chrome.storage.session.get(jobKey(tabId))
  return stored[jobKey(tabId)] as AiJob | undefined
}

export async function setJob(tabId: number, job: AiJob): Promise<void> {
  await chrome.storage.session.set({ [jobKey(tabId)]: job })
}

export async function clearJob(tabId: number): Promise<void> {
  await chrome.storage.session.remove(jobKey(tabId))
}

export async function setBadge(tabId: number, state: AiJobStatus | 'clear'): Promise<void> {
  const { text, color } = BADGE[state]
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color })
    await chrome.action.setBadgeText({ tabId, text })
  } catch {
    // Tab closed while the AI was running
  }
}

// A service worker is stopped after ~30s without extension API calls. The model can
// take longer than that on CPU, so make a cheap API call every 20s while it works
//
export function keepAlive(): () => void {
  const timer = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000)
  return () => clearInterval(timer)
}

export const chromeJobDeps: JobDeps = {
  getJob,
  setJob,
  setBadge,
  suggest: suggestWithAi,
  keepAlive,
  now: () => Date.now(),
}
