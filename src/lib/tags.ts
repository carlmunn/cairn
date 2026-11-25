import type { PageData } from '@/lib/page-data'

// Rule-based tags: instant, no AI.
//
// Matches the way I tag in Roam: 1 to 3 broad topic tags I can sort by, using my
// existing tag names (js not javascript, mac not macos). Any tag I've used before
// (src/data/roam-tags.json + tags used in Cairn) is matched against the page too.
//

export const MAX_TAGS = 3
export const MAX_SUGGESTIONS = 8

// Offered as one-click toggles in the popup, never picked automatically
//
export const WORKFLOW_TAGS = ['interesting', 'investigate', 'notRead']

export type KnownTags = Record<string, number>

// My tag -> words on a page that mean it. Matched as whole words, case-insensitive,
// except phrases with a capital letter: "React" is the library, "react to" is not
//
const ALIASES: Record<string, string[]> = {
  js: ['javascript', 'js', 'ecmascript'],
  typescript: ['typescript'],
  css: ['css', 'flexbox', 'css grid'],
  rails: ['rails', 'ruby on rails', 'activerecord', 'hotwire'],
  ruby: ['ruby'],
  python: ['python'],
  rust: ['Rust', 'rustlang', 'rust-lang'],
  dotnet: ['.net', 'dotnet', 'asp.net', 'c#', 'csharp', 'blazor', 'linq'],
  react: ['React', 'reactjs', 'react.js', 'jsx'],
  nodejs: ['node.js', 'nodejs'],
  postgres: ['postgres', 'postgresql'],
  database: ['database', 'mysql', 'sqlite', 'mariadb'],
  docker: ['docker', 'dockerfile', 'container image'],
  aws: ['aws', 'amazon web services', 'aws lambda', 'ec2'],
  azure: ['azure'],
  linux: ['linux', 'ubuntu', 'debian', 'systemd', 'linux kernel'],
  mac: ['macos', 'mac os', 'os x', 'macbook'],
  windows: ['windows 10', 'windows 11', 'windows server', 'microsoft windows'],
  shell: ['bash', 'zsh', 'shell script', 'command line', 'command-line'],
  network: ['networking', 'tcp', 'udp', 'bgp', 'ipv6', 'tailscale'],
  vpn: ['vpn', 'wireguard'],
  security: ['security', 'vulnerability', 'exploit', 'cve', 'malware', 'ransomware', 'cyber attack', 'cyberattack', 'hackers', 'hacking', 'phishing', 'sabotage', 'espionage'],
  ai: ['ai', 'artificial intelligence', 'machine learning', 'chatgpt', 'openai', 'google gemini', 'gemini nano'],
  llm: ['llm', 'llms', 'large language model'],
  claude: ['anthropic', 'claude code', 'claude ai', 'claude.ai', 'claude opus', 'claude sonnet', 'claude haiku'],
  design: ['web design', 'ux', 'ux design', 'ui design', 'graphic design'],
  font: ['font', 'fonts', 'typography', 'typeface'],
  vim: ['vim', 'neovim'],
  hardware: ['cpu', 'gpu', 'motherboard', 'hardware'],
  electronics: ['electronics', 'arduino', 'esp32', 'pcb', 'soldering'],
  math: ['math', 'maths', 'mathematics', 'algebra', 'calculus'],
  economics: ['economics', 'economy', 'inflation', 'gdp', 'recession', 'interest rates'],
  realestate: ['real estate', 'housing market', 'property market', 'mortgage', 'house prices'],
  game: ['video game', 'video games', 'gaming', 'game dev', 'gamedev', 'game development'],
  email: ['email', 'smtp', 'imap'],
  map: ['cartography', 'openstreetmap', 'map projection'],
  // Places and organisations
  //
  uk: ['uk', 'united kingdom', 'britain', 'british', 'england', 'scotland', 'wales', 'london', 'leicester'],
  nz: ['new zealand', 'nz', 'auckland', 'wellington', 'christchurch', 'aotearoa'],
  usa: ['united states', 'usa', 'u.s.'],
  eu: ['european union', 'eu'],
  ukraine: ['ukraine', 'ukrainian', 'kyiv'],
  russia: ['russia', 'russian', 'kremlin', 'moscow'],
  china: ['china', 'chinese', 'beijing'],
  israel: ['israel', 'israeli'],
  gaza: ['gaza', 'palestinian'],
  iran: ['iran', 'iranian'],
  india: ['india', 'indian'],
  japan: ['japan', 'japanese'],
  taiwan: ['taiwan'],
  australia: ['australia', 'australian'],
  apple: ['Apple', 'iphone', 'ipad'],
  google: ['google'],
  microsoft: ['microsoft'],
}

// Known tags too vague to match against page text (they still work in the AI prompt)
//
const NOT_MATCHED = new Set(
  [
    ...WORKFLOW_TAGS, 'read', 'bookmark', 'work', 'idea', 'article', 'video', 'website', 'tool', 'tips', 'explained',
    'report', 'service', 'software', 'app', 'code', 'image', 'media', 'format', 'command', 'commands', 'language',
    'window', 'graph', 'stats', 'changelog', 'book', 'c', 'os', 'fs', 'db', 'gem', 'web', 'internet', 'programming',
    'framework', 'news', 'wiki', 'youtube', 'github', 'roam', 'puzzle', 'outage', 'servers', 'geo', 'color',
    'container', 'humor', 'webdesign', 'javascript', 'rubyonrails', 'cmd', 'bash',
  ].map((tag) => tag.toLowerCase()),
)

// Other spellings of my tags, for tags that come from the AI, meta keywords or a
// selection: "JavaScript" -> js. Keys are written the way tagKey() writes them
//
const SYNONYMS: Record<string, string> = {
  javascript: 'js', ecmascript: 'js', macos: 'mac', osx: 'mac', postgresql: 'postgres',
  rubyonrails: 'rails', csharp: 'dotnet', '.net': 'dotnet', reactjs: 'react', golang: 'go',
  webdesign: 'design', neovim: 'vim', llms: 'llm', largelanguagemodel: 'llm', largelanguagemodels: 'llm',
  artificialintelligence: 'ai', machinelearning: 'ai', cybersecurity: 'security', infosec: 'security',
  networking: 'network', fonts: 'font', typography: 'font', maths: 'math', mathematics: 'math',
  videogame: 'game', videogames: 'game', gaming: 'game', amazonwebservices: 'aws',
  unitedkingdom: 'uk', britain: 'uk', newzealand: 'nz', unitedstates: 'usa', europeanunion: 'eu',
  ukrainian: 'ukraine', russian: 'russia', chinese: 'china',
}

const DOMAIN_TAGS: Record<string, string> = {
  'youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'github.com': 'github',
  'wikipedia.org': 'wiki',
}

const CODE_LANG_TAGS: Record<string, string> = {
  js: 'js', javascript: 'js', jsx: 'js', mjs: 'js', ts: 'typescript', tsx: 'typescript', typescript: 'typescript',
  sh: 'shell', bash: 'shell', zsh: 'shell', console: 'shell', shell: 'shell', shellsession: 'shell',
  py: 'python', python: 'python', rb: 'ruby', ruby: 'ruby', erb: 'rails', rs: 'rust', rust: 'rust',
  cs: 'dotnet', csharp: 'dotnet', 'c#': 'dotnet', sql: 'database', psql: 'postgres', css: 'css', scss: 'css',
  powershell: 'powershell', ps1: 'powershell', elixir: 'elixir', ex: 'elixir', go: 'go', golang: 'go', php: 'php',
}

// A tag has to be used twice before Cairn looks for it on pages, so a typo or a
// half-typed tag ("sec") doesn't start turning up. It still shows in autocomplete
//
const MIN_USES_TO_MATCH = 2

const SCORE = { domain: 10, code: 3, title: 3, description: 2, headings: 1, text: 0.25, keyword: 1 }
const MIN_SCORE = 2

export interface TagCandidate {
  tag: string
  score: number
}

// "#Web  Design" -> "webDesign", "[[c#]]" -> "c#". Keeps my camelCase (aiSkills, notRead)
//
export function normalizeTag(tag: string): string {
  const clean = tag
    .trim()
    .replace(/^#/, '')
    .replace(/^\[\[|\]\]$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean.includes(' ')) return /^[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+$/.test(clean) ? clean : clean.toLowerCase()

  return clean
    .toLowerCase()
    .split(' ')
    .map((word, i) => (i === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join('')
}

// For comparing tags: "#WebDesign", "web design" and "webDesign" are the same tag
//
export const tagKey = (tag: string): string => normalizeTag(tag).toLowerCase()

// Dedupe case-insensitively, keeping the first spelling
//
export function uniqueTags(tags: string[]): string[] {
  const seen = new Map<string, string>()
  for (const tag of tags.map(normalizeTag).filter(Boolean)) {
    if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag)
  }
  return [...seen.values()]
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function phraseRegExp(phrase: string, caseSensitive = false): RegExp {
  return new RegExp(`(?<![\\w.#+-])${escapeRegExp(phrase)}(?![\\w#+])`, caseSensitive ? 'g' : 'gi')
}

type Vocabulary = Array<{ tag: string; patterns: RegExp[] }>

const vocabularyCache = new WeakMap<KnownTags, Vocabulary>()

// My tags plus the words that mean them. Built once per set of known tags
//
function vocabulary(known: KnownTags): Vocabulary {
  const cached = vocabularyCache.get(known)
  if (cached) return cached

  const built = buildVocabulary(known)
  vocabularyCache.set(known, built)
  return built
}

// Known tags already handled by ALIASES (as a tag or a phrase) aren't matched again by
// name, or "claude" would match Claude Monet
//
function buildVocabulary(known: KnownTags): Vocabulary {
  const covered = new Set([...Object.keys(ALIASES), ...Object.values(ALIASES).flat()].map((phrase) => phrase.toLowerCase()))
  const fromKnown = Object.entries(known)
    .filter(([tag, count]) => count >= MIN_USES_TO_MATCH && tag.length >= 3)
    .map(([tag]) => tag)
    .filter((tag) => !NOT_MATCHED.has(tag.toLowerCase()) && !covered.has(tag.toLowerCase()))
    .map((tag) => ({ tag, patterns: [phraseRegExp(tag)] }))

  const aliases = Object.entries(ALIASES).map(([tag, phrases]) => ({
    tag,
    patterns: phrases.map((phrase) => phraseRegExp(phrase, /[A-Z]/.test(phrase))),
  }))
  return [...aliases, ...fromKnown]
}

function countMentions(text: string, patterns: RegExp[]): number {
  return patterns.reduce((sum, pattern) => sum + (text.match(pattern)?.length ?? 0), 0)
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

export function domainTag(url: string): string | undefined {
  const host = hostOf(url)
  const match = Object.entries(DOMAIN_TAGS).find(([domain]) => host === domain || host.endsWith(`.${domain}`))
  return match?.[1]
}

export function codeLangTags(codeLangs: string[]): string[] {
  return uniqueTags(codeLangs.map((lang) => CODE_LANG_TAGS[lang.toLowerCase()] ?? '').filter(Boolean))
}

function textScores(page: PageData, known: KnownTags): Map<string, number> {
  const fields = { title: page.title, description: page.description, headings: page.headings.join(' | '), text: page.text }
  const fieldNames = Object.keys(fields) as Array<keyof typeof fields>

  const scores = new Map<string, number>()
  for (const { tag, patterns } of vocabulary(known)) {
    const score = fieldNames.reduce((sum, field) => sum + countMentions(fields[field], patterns) * SCORE[field], 0)
    if (score > 0) scores.set(tag, score)
  }
  return scores
}

// Short meta keywords that look like tags. Only ever suggestions
//
function keywordTags(keywords: string[]): string[] {
  return keywords
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword.length >= 2 && keyword.length <= 20 && keyword.split(/\s+/).length <= 2)
    .slice(0, 3)
}

// Use my spelling for tags I already have (aiSkills, not aiskills)
//
function knownSpelling(tag: string, known: KnownTags): string {
  const key = tagKey(tag)
  return Object.keys(known).find((name) => name.toLowerCase() === key) ?? normalizeTag(tag)
}

// My tag for a tag from the AI or meta keywords: "JavaScript" -> js. Not used for a
// selection: I picked that wording on purpose
//
export function canonicalTag(tag: string, known: KnownTags = {}): string {
  return knownSpelling(SYNONYMS[tagKey(tag)] ?? tag, known)
}

// The tags field: commas, or #tags separated by spaces ("#css #grid", "css, #web design").
// A space without a # stays inside a tag: "web design" -> webDesign
//
export function splitTags(value: string): string[] {
  return value.split(/,|\s+(?=#)/)
}

// The finished tags and the one being typed (after the last comma or " #")
//
export function splitTyped(value: string): { done: string[]; typed: string } {
  const parts = splitTags(value)
  const typed = (parts.pop() ?? '').trim()
  return { done: parts.map((part) => part.trim()).filter(Boolean), typed }
}

export const MAX_SELECTION_WORDS = 3

// Leading/trailing punctuation off a word, but keep a trailing # or + (c#, c++)
//
function trimSymbols(word: string): string {
  return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}#+]+$/gu, '')
}

// Text I selected on the page before opening Cairn, as a tag.
// "Ukraine's" -> ukraine, "Web Design," -> webDesign, "C#" -> c#. More than 3 words: no tag
//
export function selectionTag(selection: string, known: KnownTags = {}): string | undefined {
  const words = selection
    .replace(/[’‘]/g, "'")
    .replace(/[“”"«»()[\]{}<>]/g, ' ')
    .split(/\s+/)
    .map((word) => trimSymbols(trimSymbols(word).replace(/'s$/i, '')))
    .filter(Boolean)

  if (words.length === 0 || words.length > MAX_SELECTION_WORDS) return undefined
  if (words.some((word) => !/^[\p{L}\p{N}][\p{L}\p{N}#+.'-]*$/u.test(word))) return undefined

  const tag = normalizeTag(words.join(' '))
  return tag.length >= 2 && tag.length <= 40 ? knownSpelling(tag, known) : undefined
}

// All candidates, best first. Ties go to the tag I've used more
//
export function tagCandidates(page: PageData, url: string, known: KnownTags = {}): TagCandidate[] {
  const scores = new Map<string, number>()
  const add = (tag: string, score: number): void => {
    const name = canonicalTag(tag, known)
    scores.set(name, (scores.get(name) ?? 0) + score)
  }

  const site = domainTag(url)
  if (site) add(site, SCORE.domain)
  codeLangTags(page.codeLangs).forEach((tag) => add(tag, SCORE.code))
  textScores(page, known).forEach((score, tag) => add(tag, score))
  keywordTags(page.keywords).forEach((tag) => add(tag, SCORE.keyword))

  const usage = (tag: string): number => known[tag] ?? 0
  return [...scores.entries()]
    .filter(([tag]) => !WORKFLOW_TAGS.some((workflow) => tagKey(workflow) === tagKey(tag)))
    .map(([tag, score]) => ({ tag, score }))
    .sort((a, b) => b.score - a.score || usage(b.tag) - usage(a.tag))
}

// The tags filled in automatically: strong candidates only, at most 3
//
export function autoTags(candidates: TagCandidate[]): string[] {
  return candidates
    .filter((candidate) => candidate.score >= MIN_SCORE)
    .slice(0, MAX_TAGS)
    .map((candidate) => candidate.tag)
}

export function ruleTags(page: PageData, url: string, known: KnownTags = {}): string[] {
  return autoTags(tagCandidates(page, url, known))
}

// Autocomplete while typing in the tags field: my tags starting with what I've typed,
// most used first. Workflow tags included, vague ones too (I might want #web)
//
export function completeTag(typed: string, known: KnownTags, alreadyUsed: string[] = [], limit = 6): string[] {
  const prefix = tagKey(typed)
  if (!prefix) return []

  const used = new Set(alreadyUsed.map(tagKey))
  return Object.entries(known)
    .filter(([tag]) => tagKey(tag).startsWith(prefix) && tagKey(tag) !== prefix && !used.has(tagKey(tag)))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag]) => tag)
}
