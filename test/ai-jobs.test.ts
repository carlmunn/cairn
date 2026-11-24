import { describe, expect, it } from 'vitest'
import { runJob, type AiJob, type AiJobRequest, type JobDeps } from '@/lib/ai-jobs'
import type { PageData } from '@/lib/page-data'

const page = { title: 'T', description: '', headings: [], text: '', lang: 'en' } as unknown as PageData
const request: AiJobRequest = { type: 'cairn:ai', tabId: 7, url: 'https://e.com/a', page, title: 'T', knownTags: [] }
const suggestion = { title: 'Short', description: 'D.', tags: ['css'] }

function fakeDeps(overrides: Partial<JobDeps> = {}) {
  const jobs = new Map<number, AiJob>()
  const badges: string[] = []
  let alive = 0
  let clock = 1000
  const deps: JobDeps = {
    getJob: async (tabId) => jobs.get(tabId),
    setJob: async (tabId, job) => void jobs.set(tabId, job),
    setBadge: async (_tabId, state) => void badges.push(state),
    suggest: async () => suggestion,
    keepAlive: () => {
      alive += 1
      return () => (alive -= 1)
    },
    now: () => (clock += 500),
    ...overrides,
  }
  return { deps, jobs, badges, isAlive: () => alive > 0 }
}

describe('runJob', () => {
  it('runs the AI, stores the result for the tab and shows ✓ on the icon', async () => {
    const { deps, jobs, badges, isAlive } = fakeDeps()
    const job = await runJob(request, deps)

    expect(job).toMatchObject({ url: request.url, status: 'done', suggestion })
    expect(jobs.get(7)?.status).toBe('done')
    expect(badges).toEqual(['running', 'done'])
    expect(isAlive()).toBe(false)
  })

  it('stores the error and shows ! when the AI fails', async () => {
    const { deps, jobs, badges, isAlive } = fakeDeps({
      suggest: async () => {
        throw new DOMException('signal timed out', 'TimeoutError')
      },
    })
    const job = await runJob(request, deps)

    expect(job).toMatchObject({ status: 'error', error: 'TimeoutError: signal timed out' })
    expect(jobs.get(7)?.status).toBe('error')
    expect(badges).toEqual(['running', 'error'])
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
})
