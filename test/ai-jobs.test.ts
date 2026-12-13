import { describe, expect, it } from 'vitest'
import { STALE_MS, badgeToShow, reusableJob, runJob, type AiJob, type AiJobRequest, type JobDeps } from '@/lib/ai-jobs'
import { logInfo } from '@/lib/log'
import type { PageData } from '@/lib/page-data'

const page = { title: 'T', description: '', headings: [], text: '', lang: 'en' } as unknown as PageData
const request: AiJobRequest = { type: 'cairn:ai', tabId: 7, url: 'https://e.com/a', page, title: 'T', knownTags: [] }
const suggestion = { title: 'Short', description: 'D.', tags: ['css'] }

function fakeDeps(overrides: Partial<JobDeps> = {}) {
  const jobs = new Map<number, AiJob>()
  const badges: string[] = []
  const markers: string[] = []
  let alive = 0
  let clock = 1000
  const deps: JobDeps = {
    getJob: async (tabId) => jobs.get(tabId),
    setJob: async (tabId, job) => void jobs.set(tabId, job),
    setBadge: async (_tabId, state) => void badges.push(state),
    markTab: async (_tabId, state) => void markers.push(state),
    suggest: async () => suggestion,
    keepAlive: () => {
      alive += 1
      return () => (alive -= 1)
    },
    now: () => (clock += 500),
    ...overrides,
  }
  return { deps, jobs, badges, markers, isAlive: () => alive > 0 }
}

describe('runJob', () => {
  it('runs the AI, stores the result for the tab, shows it on the icon and marks the tab', async () => {
    const { deps, jobs, badges, markers, isAlive } = fakeDeps()
    const job = await runJob(request, deps)

    expect(job).toMatchObject({ url: request.url, status: 'done', suggestion })
    expect(jobs.get(7)?.status).toBe('done')
    expect(badges).toEqual(['running', 'done'])
    expect(markers).toEqual(['done'])
    expect(isAlive()).toBe(false)
  })

  it('stores the error and shows ! when the AI fails', async () => {
    const { deps, jobs, badges, markers, isAlive } = fakeDeps({
      suggest: async () => {
        throw new DOMException('signal timed out', 'TimeoutError')
      },
    })
    const job = await runJob(request, deps)

    expect(job).toMatchObject({ status: 'error', error: 'TimeoutError: signal timed out' })
    expect(jobs.get(7)?.status).toBe('error')
    expect(badges).toEqual(['running', 'error'])
    expect(markers).toEqual(['error'])
    expect(isAlive()).toBe(false)
  })

  it('reuses a finished job for the same page instead of asking again', async () => {
    let calls = 0
    const { deps } = fakeDeps({ suggest: async () => (calls++, suggestion) })
    await runJob(request, deps)
    await runJob(request, deps)
    expect(calls).toBe(1)
  })

  it('runs again for a new page, or after a failure', async () => {
    let calls = 0
    const { deps, jobs } = fakeDeps({ suggest: async () => (calls++, suggestion) })
    await runJob(request, deps)
    await runJob({ ...request, url: 'https://e.com/b' }, deps)
    jobs.set(7, { url: 'https://e.com/b', status: 'error', startedAt: 0, error: 'x' })
    await runJob({ ...request, url: 'https://e.com/b' }, deps)
    expect(calls).toBe(3)
  })

  it('keeps the worker alive only while the model is working', async () => {
    let aliveDuringSuggest = false
    const holder: { isAlive?: () => boolean } = {}
    const { deps, isAlive } = fakeDeps({
      suggest: async () => {
        aliveDuringSuggest = holder.isAlive?.() ?? false
        return suggestion
      },
    })
    holder.isAlive = isAlive
    await runJob(request, deps)
    expect(aliveDuringSuggest).toBe(true)
    expect(isAlive()).toBe(false)
  })

  it('starts again when a "running" job was lost (worker stopped mid-job)', async () => {
    let calls = 0
    const { deps, jobs } = fakeDeps({ suggest: async () => (calls++, suggestion), now: () => 200_000 })
    jobs.set(7, { url: request.url, status: 'running', startedAt: 200_000 - STALE_MS - 1 })
    const job = await runJob(request, deps)
    expect(calls).toBe(1)
    expect(job.status).toBe('done')
  })

  it('drops the result if the tab moved to another page while the model worked', async () => {
    const holder: { jobs?: Map<number, AiJob> } = {}
    const { deps, jobs, badges, markers } = fakeDeps({
      suggest: async () => {
        holder.jobs?.delete(7) // tabs.onUpdated cleared it
        holder.jobs?.set(7, { url: 'https://e.com/next', status: 'running', startedAt: 99 })
        return suggestion
      },
    })
    holder.jobs = jobs
    const job = await runJob(request, deps)
    expect(job.status).toBe('done')
    expect(jobs.get(7)?.url).toBe('https://e.com/next')
    expect(badges).toEqual(['running'])
    expect(markers).toEqual([])
  })

  it("doesn't store anything if the tab closed while the model worked", async () => {
    const holder: { jobs?: Map<number, AiJob> } = {}
    const { deps, jobs, badges } = fakeDeps({
      suggest: async () => {
        holder.jobs?.delete(7)
        return suggestion
      },
    })
    holder.jobs = jobs
    await runJob(request, deps)
    expect(jobs.has(7)).toBe(false)
    expect(badges).toEqual(['running'])
  })

  it('keeps what was logged during the job, for the popup', async () => {
    logInfo('before the job')
    const { deps } = fakeDeps({
      suggest: async () => {
        logInfo('AI replied in 1234ms')
        return suggestion
      },
    })
    const job = await runJob(request, deps)
    const messages = job.log?.map((line) => line.message) ?? []
    expect(messages.some((m) => m.includes('AI replied in 1234ms'))).toBe(true)
    expect(messages.some((m) => m.includes('before the job'))).toBe(false)
  })
})

describe('reusableJob', () => {
  const url = 'https://e.com/a'
  it('reuses done jobs and fresh running ones for the same page only', () => {
    expect(reusableJob({ url, status: 'done', startedAt: 0 }, url, 1e9)?.status).toBe('done')
    expect(reusableJob({ url, status: 'running', startedAt: 1000 }, url, 2000)?.status).toBe('running')
    expect(reusableJob({ url, status: 'running', startedAt: 1000 }, url, 1000 + STALE_MS)).toBeUndefined()
    expect(reusableJob({ url, status: 'error', startedAt: 1000 }, url, 2000)).toBeUndefined()
    expect(reusableJob({ url, status: 'done', startedAt: 0 }, 'https://e.com/b', 1)).toBeUndefined()
  })
})

describe('badgeToShow', () => {
  it('keeps the copied ✓ when the AI starts, finishes or fails later', () => {
    expect(badgeToShow('done', true)).toBeUndefined()
    expect(badgeToShow('running', true)).toBeUndefined()
    expect(badgeToShow('error', true)).toBeUndefined()
  })

  it('shows AI states on pages not copied, and copied/clear always', () => {
    expect(badgeToShow('done', false)).toBe('done')
    expect(badgeToShow('copied', false)).toBe('copied')
    expect(badgeToShow('clear', true)).toBe('clear')
  })
})
