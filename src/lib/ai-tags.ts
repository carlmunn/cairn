import type { PageData } from '@/lib/page-data'
import { uniqueTags } from '@/lib/tags'

// Optional tag suggestions from Gemini Nano, running on this machine through
// Chrome's Prompt API. Falls back to nothing if the model isn't available.
//

export type AiStatus = LanguageModelAvailability | 'unsupported'

const TIMEOUT_MS = 20_000
const MAX_AI_TAGS = 5

const SYSTEM_PROMPT = [
  'You tag web bookmarks.',
  'Reply with 3 to 5 short lowercase tags, comma-separated, and nothing else.',
  'Each tag is one or two words. Prefer tags from the existing list when they fit.',
].join(' ')

function model(): LanguageModelStatic | undefined {
  return typeof LanguageModel === 'undefined' ? undefined : LanguageModel
}

export async function aiStatus(): Promise<AiStatus> {
  const lm = model()
  if (!lm) return 'unsupported'

  try {
    return await lm.availability()
  } catch {
    return 'unavailable'
  }
}

// Must be called from a click: Chrome only starts the model download after a user action
//
export async function downloadModel(onProgress: (fraction: number) => void): Promise<void> {
  const lm = model()
  if (!lm) throw new Error('Prompt API not available in this Chrome')

  const session = await lm.create({
    monitor: (monitor) => monitor.addEventListener('downloadprogress', (event) => onProgress(event.loaded)),
  })
  session.destroy()
}

export function buildPrompt(page: PageData, title: string, existingTags: string[]): string {
  return [
    `Existing tags: ${existingTags.slice(0, 50).join(', ') || 'none yet'}`,
    `Title: ${title}`,
    `Description: ${page.description}`,
    `Headings: ${page.headings.slice(0, 10).join(' | ')}`,
    `Text: ${page.text.slice(0, 2500)}`,
  ].join('\n')
}

// Model replies vary: "css, web design", "#css #grid", "- css\n- grid"
//
export function parseTags(reply: string): string[] {
  const tags = reply
    .split(/[,\n]|(?:^|\s)#/)
    .map((tag) => tag.replace(/^[\s\-*•\d.)"']+|["'.\s]+$/g, '').replace(/^tags?:\s*/i, ''))
    .filter((tag) => tag.length >= 2 && tag.length <= 30 && tag.split(/\s+/).length <= 3)

  return uniqueTags(tags).slice(0, MAX_AI_TAGS)
}

export async function suggestAiTags(page: PageData, title: string, existingTags: string[]): Promise<string[]> {
  const lm = model()
  if (!lm || (await aiStatus()) !== 'available') return []

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const session = await lm.create({
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
      signal: controller.signal,
    })
    const reply = await session.prompt(buildPrompt(page, title, existingTags), { signal: controller.signal })
    session.destroy()
    return parseTags(reply)
  } finally {
    clearTimeout(timer)
  }
}
