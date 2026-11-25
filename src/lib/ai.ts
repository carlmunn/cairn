import type { PageData } from '@/lib/page-data'
import { describeError, logInfo, logWarn } from '@/lib/log'
import { MAX_TAGS, uniqueTags } from '@/lib/tags'

export { describeError }

// Optional suggestions from Gemini Nano, running on this machine through Chrome's
// Prompt API: a short title, a one-sentence description and up to 3 tags.
// Throws if the model isn't ready or gives nothing usable.
//

export type AiStatus = LanguageModelAvailability | 'unsupported'

export interface AiSuggestion {
  title: string
  description: string
  tags: string[]
}

// Slow on CPU-only machines: the first prompt after the model loads can take a while
//
const TIMEOUT_MS = 60_000
const MAX_TITLE_WORDS = 8
const MAX_DESCRIPTION_WORDS = 25
const MAX_DESCRIPTION_CHARS = 300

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
  `Give a short title of at most ${MAX_TITLE_WORDS} words that keeps the key names,`,
  `a plain one-sentence description of at most ${MAX_DESCRIPTION_WORDS} words saying what the page is about (no marketing language),`,
  `and 1 to ${MAX_TAGS} tags.`,
  'Tags are broad topics for sorting notes: one lowercase word each, camelCase if two words are needed.',
  'Prefer tags from the existing list. If the page is mainly about a country, place or organisation, include it as a tag, e.g. ukraine.',
].join(' ')

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'description', 'tags'],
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
    `Existing tags: ${existingTags.slice(0, 60).join(', ') || 'none yet'}`,
    `Title: ${title}`,
    `Description: ${page.description}`,
    `Headings: ${page.headings.slice(0, 10).join(' | ')}`,
    `Text: ${page.text.slice(0, 2000)}`,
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

export function cleanAiDescription(description: string): string {
  const clean = description.replace(/\s+/g, ' ').trim().replace(/^["'“”]+|["'“”]+$/g, '').trim()
  if (!clean) return ''

  const sentence = clean.length > MAX_DESCRIPTION_CHARS ? `${clean.slice(0, MAX_DESCRIPTION_CHARS).replace(/\s+\S*$/, '')}…` : clean
  return /[.!?…]$/.test(sentence) ? sentence : `${sentence}.`
}

// Without responseConstraint the model may wrap the JSON: ```json {…} ``` or add a sentence
//
function extractJson(reply: string): string {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  return start !== -1 && end > start ? reply.slice(start, end + 1) : reply
}

export function parseSuggestion(reply: string): AiSuggestion {
  try {
    const data = JSON.parse(extractJson(reply)) as { title?: unknown; description?: unknown; tags?: unknown }
    const tags = Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string') : []
    return {
      title: typeof data.title === 'string' ? cleanAiTitle(data.title) : '',
      description: typeof data.description === 'string' ? cleanAiDescription(data.description) : '',
      tags: parseTags(tags.join(',')),
    }
  } catch {
    return { title: '', description: '', tags: parseTags(reply) }
  }
}

const isTimeout = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'name' in error && ['TimeoutError', 'AbortError'].includes(String(error.name))

const JSON_INSTRUCTION = '\nReply with JSON only: {"title": "...", "description": "...", "tags": ["..."]}'

// JSON output (responseConstraint) first. If this Chrome rejects it, ask for JSON in the prompt instead
//
async function promptForSuggestion(session: LanguageModelSession, prompt: string, signal: AbortSignal): Promise<string> {
  try {
    return await session.prompt(prompt, { signal, responseConstraint: RESPONSE_SCHEMA })
  } catch (error) {
    if (isTimeout(error)) throw error
    logWarn('AI structured output failed, retrying without it:', error)
    return session.prompt(prompt + JSON_INSTRUCTION, { signal })
  }
}

export async function suggestWithAi(page: PageData, title: string, existingTags: string[]): Promise<AiSuggestion> {
  const lm = model()
  const status = await aiStatus(page.lang)
  if (!lm || status !== 'available') throw new Error(`AI model not ready (${status})`)

  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const options = sessionOptions(page.lang)
  const prompt = buildPrompt(page, title, existingTags)
  let started = Date.now()

  logInfo('AI session create', options)
  const session = await lm.create({ ...options, initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }], signal })
  logInfo(`AI session ready in ${Date.now() - started}ms. Prompt ${prompt.length} chars`)

  try {
    started = Date.now()
    const reply = await promptForSuggestion(session, prompt, signal)
    logInfo(`AI replied in ${Date.now() - started}ms:`, reply.slice(0, 300))
    const suggestion = parseSuggestion(reply)
    if (!suggestion.title && !suggestion.description && suggestion.tags.length === 0) {
      throw new Error('The model gave no usable reply')
    }
    return suggestion
  } finally {
    session.destroy()
  }
}
