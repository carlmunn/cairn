import type { PageData } from '@/lib/page-data'
import { MAX_TAGS, uniqueTags } from '@/lib/tags'

// Optional suggestions from Gemini Nano, running on this machine through Chrome's
// Prompt API: a short title and up to 3 tags. Nothing happens if the model isn't there.
//

export type AiStatus = LanguageModelAvailability | 'unsupported'

export interface AiSuggestion {
  title: string
  tags: string[]
}

const TIMEOUT_MS = 20_000
const MAX_TITLE_WORDS = 8

const SUPPORTED_LANGUAGES: LanguageModelLanguage[] = ['en', 'de', 'es', 'fr', 'ja']

// Without these Chrome warns "No output language was specified". Replies are always
// English; a page in German, Spanish, French or Japanese is declared as an input language
//
export function sessionOptions(pageLang = ''): LanguageModelSessionOptions {
  const lang = pageLang.slice(0, 2).toLowerCase() as LanguageModelLanguage
  const inputs: LanguageModelLanguage[] = SUPPORTED_LANGUAGES.includes(lang) && lang !== 'en' ? ['en', lang] : ['en']

  return {
    expectedInputs: [{ type: 'text', languages: inputs }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
  }
}

const SYSTEM_PROMPT = [
  'You file web pages in a personal notes app.',
  `Give a short title of at most ${MAX_TITLE_WORDS} words that keeps the key names, and 1 to ${MAX_TAGS} tags.`,
  'Tags are broad topics for sorting notes: one lowercase word each, camelCase if two words are needed.',
  'Prefer tags from the existing list. If the page is mainly about a country, place or organisation, include it as a tag, e.g. ukraine.',
].join(' ')

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'tags'],
}

function model(): LanguageModelStatic | undefined {
  return typeof LanguageModel === 'undefined' ? undefined : LanguageModel
}

export async function aiStatus(pageLang = ''): Promise<AiStatus> {
  const lm = model()
  if (!lm) return 'unsupported'

  try {
    return await lm.availability(sessionOptions(pageLang))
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
    ...sessionOptions(),
    monitor: (monitor) => monitor.addEventListener('downloadprogress', (event) => onProgress(event.loaded)),
  })
  session.destroy()
}

export function buildPrompt(page: PageData, title: string, existingTags: string[]): string {
  return [
    `Existing tags: ${existingTags.slice(0, 80).join(', ') || 'none yet'}`,
    `Title: ${title}`,
    `Description: ${page.description}`,
    `Headings: ${page.headings.slice(0, 10).join(' | ')}`,
    `Text: ${page.text.slice(0, 2500)}`,
  ].join('\n')
}

// Fallback for replies that aren't JSON: "css, web design", "#css #grid", "- css\n- grid"
//
export function parseTags(reply: string): string[] {
  const tags = reply
    .split(/[,\n]|(?:^|\s)#/)
    .map((tag) => tag.replace(/^[\s\-*•\d.)"']+|["'.\s]+$/g, '').replace(/^tags?:\s*/i, ''))
    .filter((tag) => tag.length >= 2 && tag.length <= 30 && tag.split(/\s+/).length <= 2)

  return uniqueTags(tags).slice(0, MAX_TAGS)
}

export function cleanAiTitle(title: string): string {
  const words = title.replace(/^["'“”]+|["'“”.]+$/g, '').replace(/\s+/g, ' ').trim().split(' ')
  return words.slice(0, MAX_TITLE_WORDS + 2).join(' ')
}

export function parseSuggestion(reply: string): AiSuggestion {
  try {
    const data = JSON.parse(reply) as { title?: unknown; tags?: unknown }
    const tags = Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string') : []
    return {
      title: typeof data.title === 'string' ? cleanAiTitle(data.title) : '',
      tags: parseTags(tags.join(',')),
    }
  } catch {
    return { title: '', tags: parseTags(reply) }
  }
}

export async function suggestWithAi(page: PageData, title: string, existingTags: string[]): Promise<AiSuggestion> {
  const lm = model()
  if (!lm || (await aiStatus(page.lang)) !== 'available') return { title: '', tags: [] }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const session = await lm.create({
      ...sessionOptions(page.lang),
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
      signal: controller.signal,
    })
    const reply = await session.prompt(buildPrompt(page, title, existingTags), {
      signal: controller.signal,
      responseConstraint: RESPONSE_SCHEMA,
    })
    session.destroy()
    return parseSuggestion(reply)
  } finally {
    clearTimeout(timer)
  }
}
