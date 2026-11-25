import { suggestWithAi, type AiSuggestion } from '@/lib/ai'
import { describeError, logError, logInfo, logMark, logSince, type LogLine } from '@/lib/log'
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
  // What the worker logged during the job, so the popup's "Copy log" has it too
  //
  log?: LogLine[]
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

// A job still "running" after this was lost: the worker was stopped mid-job.
// Longer than the AI timeout (60s) plus starting the session
//
export const STALE_MS = 90_000

// A finished job, or one still running and not lost, for this page
//
export function reusableJob(job: AiJob | undefined, url: string, now: number): AiJob | undefined {
  if (!job || job.url !== url) return undefined
  if (job.status === 'done') return job
  if (job.status === 'running' && now - job.startedAt < STALE_MS) return job
  return undefined
}

const sameJob = (a: AiJob | undefined, b: AiJob): boolean => a?.url === b.url && a.startedAt === b.startedAt

// Same page already running or done: reuse it instead of asking the model again
//
export async function runJob(request: AiJobRequest, deps: JobDeps): Promise<AiJob> {
  const existing = reusableJob(await deps.getJob(request.tabId), request.url, deps.now())
  if (existing) return existing

  const mark = logMark()
  const job: AiJob = { url: request.url, status: 'running', startedAt: deps.now() }
  await deps.setJob(request.tabId, job)
  await deps.setBadge(request.tabId, 'running')
  logInfo(`AI job started for tab ${request.tabId}`)

  // Only store the result if the tab still wants it: not if it moved to another page
  // or closed while the model worked (that would put ✓ on the wrong page)
  //
  const finish = async (result: AiJob): Promise<AiJob> => {
    const final = { ...result, log: logSince(mark) }
    if (!sameJob(await deps.getJob(request.tabId), job)) {
      logInfo(`AI job for tab ${request.tabId} dropped: the tab moved on or closed`)
      return final
    }
    await deps.setJob(request.tabId, final)
    await deps.setBadge(request.tabId, final.status)
    return final
  }

  const stopKeepAlive = deps.keepAlive()
  try {
    const suggestion = await deps.suggest(request.page, request.title, request.knownTags)
    logInfo(`AI job done in ${deps.now() - job.startedAt}ms`)
    return await finish({ ...job, status: 'done', suggestion, finishedAt: deps.now() })
  } catch (error) {
    logError('AI job failed:', error)
    return await finish({ ...job, status: 'error', error: describeError(error), finishedAt: deps.now() })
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
