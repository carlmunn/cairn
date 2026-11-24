import type { PageData } from '@/lib/page-data'

// Rule-based tags: instant, no AI. Edit the lists below to taste.
//

export const DEFAULT_TAGS = ['bookmark']
export const MAX_TAGS = 6

const DOMAIN_TAGS: Record<string, string[]> = {
  'github.com': ['github'],
  'gitlab.com': ['gitlab'],
  'youtube.com': ['video'],
  'youtu.be': ['video'],
  'vimeo.com': ['video'],
  'news.ycombinator.com': ['hn'],
  'reddit.com': ['reddit'],
  'wikipedia.org': ['wikipedia'],
  'developer.mozilla.org': ['mdn'],
  'stackoverflow.com': ['stackoverflow'],
  'arxiv.org': ['paper'],
  'learn.microsoft.com': ['microsoft docs'],
}

// tag -> phrases that count as a mention. Matched as whole words, case-insensitive
//
const VOCABULARY: Record<string, string[]> = {
  javascript: ['javascript', 'js', 'ecmascript'],
  typescript: ['typescript'],
  css: ['css', 'stylesheet', 'flexbox', 'css grid'],
  html: ['html', 'html5'],
  ruby: ['ruby'],
  rails: ['rails', 'ruby on rails', 'activerecord', 'hotwire'],
  python: ['python'],
  rust: ['rust', 'cargo'],
  go: ['golang'],
  elixir: ['elixir', 'phoenix framework'],
  csharp: ['c#', 'csharp'],
  dotnet: ['.net', 'dotnet', 'asp.net'],
  cpp: ['c++', 'cpp'],
  swift: ['swift', 'swiftui'],
  react: ['react', 'reactjs', 'jsx'],
  nodejs: ['node.js', 'nodejs', 'npm'],
  sql: ['sql'],
  postgres: ['postgres', 'postgresql'],
  mysql: ['mysql', 'mariadb'],
  sqlite: ['sqlite'],
  docker: ['docker', 'dockerfile', 'container image'],
  kubernetes: ['kubernetes', 'k8s'],
  aws: ['aws', 'amazon web services', 'lambda', 'ec2', 's3 bucket'],
  azure: ['azure'],
  cloudflare: ['cloudflare'],
  terraform: ['terraform'],
  ansible: ['ansible'],
  linux: ['linux', 'ubuntu', 'debian', 'systemd'],
  macos: ['macos', 'mac os', 'os x'],
  windows: ['windows 10', 'windows 11', 'windows server', 'powershell'],
  shell: ['bash', 'zsh', 'shell script', 'command line', 'terminal'],
  git: ['git'],
  networking: ['tcp', 'udp', 'dns', 'bgp', 'ipv6', 'wireguard', 'vpn', 'networking'],
  security: ['security', 'vulnerability', 'exploit', 'cve', 'pentest', 'malware'],
  ai: ['ai', 'artificial intelligence', 'llm', 'machine learning', 'chatgpt', 'claude', 'gemini'],
  'web design': ['web design', 'ux', 'ui design', 'typography'],
  'chrome extension': ['chrome extension', 'browser extension', 'manifest v3'],
  'self-hosted': ['self-hosted', 'self hosted', 'selfhosted', 'homelab'],
  'raspberry pi': ['raspberry pi'],
  electronics: ['arduino', 'esp32', 'pcb', 'soldering', 'circuit'],
  assembly: ['assembly language', 'x86-64', 'aarch64'],
  performance: ['performance', 'benchmark', 'profiling'],
  recipe: ['recipe', 'ingredients'],
  property: ['real estate', 'mortgage', 'property market'],
  'new zealand': ['new zealand', 'auckland', 'wellington', 'aotearoa'],
  uk: ['united kingdom', 'leicester', 'london'],
}

const CODE_LANG_ALIASES: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', ts: 'typescript', tsx: 'typescript',
  sh: 'shell', bash: 'shell', zsh: 'shell', console: 'shell', shell: 'shell', shellsession: 'shell',
  py: 'python', rb: 'ruby', erb: 'rails', rs: 'rust', golang: 'go', ex: 'elixir', exs: 'elixir',
  cs: 'csharp', 'c#': 'csharp', 'c++': 'cpp', cc: 'cpp', yml: 'yaml', ps1: 'powershell', psql: 'sql',
  html: 'html', xml: 'html', markup: 'html', scss: 'css', sass: 'css', less: 'css',
}

const IGNORED_CODE_LANGS = new Set(['text', 'plaintext', 'plain', 'none', 'txt', 'output', 'diff', 'json'])

const WEIGHTS = { title: 3, description: 2, keywords: 2, headings: 1, text: 0.25 }
const MIN_SCORE = 2

export function normalizeTag(tag: string): string {
  return tag
    .trim()
    .replace(/^#/, '')
    .replace(/^\[\[|\]\]$/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function phraseRegExp(phrase: string): RegExp {
  return new RegExp(`(?<![\\w.#+-])${escapeRegExp(phrase)}(?![\\w#+])`, 'gi')
}

const VOCAB_PATTERNS = Object.entries(VOCABULARY).map(([tag, phrases]) => ({
  tag,
  patterns: phrases.map(phraseRegExp),
}))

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

export function domainTags(url: string): string[] {
  const host = hostOf(url)
  return Object.entries(DOMAIN_TAGS)
    .filter(([domain]) => host === domain || host.endsWith(`.${domain}`))
    .flatMap(([, tags]) => tags)
}

export function codeLangTags(codeLangs: string[]): string[] {
  return codeLangs
    .map((lang) => CODE_LANG_ALIASES[lang] ?? lang)
    .filter((lang) => !IGNORED_CODE_LANGS.has(lang) && lang.length <= 20)
}

function vocabularyScores(page: PageData): Map<string, number> {
  const fields = {
    title: page.title,
    description: page.description,
    keywords: page.keywords.join(', '),
    headings: page.headings.join(' | '),
    text: page.text,
  }

  const scores = new Map<string, number>()
  for (const { tag, patterns } of VOCAB_PATTERNS) {
    const score = (Object.keys(fields) as Array<keyof typeof fields>).reduce(
      (sum, field) => sum + countMentions(fields[field], patterns) * WEIGHTS[field],
      0,
    )
    if (score >= MIN_SCORE) scores.set(tag, score)
  }
  return scores
}

// Short meta keywords that look like real tags (not keyword-stuffing sentences)
//
function metaKeywordTags(keywords: string[]): string[] {
  return keywords
    .map(normalizeTag)
    .filter((keyword) => keyword.length >= 2 && keyword.length <= 25 && keyword.split(' ').length <= 3)
    .slice(0, 3)
}

export function uniqueTags(tags: string[]): string[] {
  return [...new Set(tags.map(normalizeTag).filter(Boolean))]
}

export function ruleTags(page: PageData, url: string): string[] {
  const ranked = [...vocabularyScores(page).entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag)

  return uniqueTags([
    ...DEFAULT_TAGS,
    ...domainTags(url),
    ...codeLangTags(page.codeLangs),
    ...ranked,
    ...metaKeywordTags(page.keywords),
  ]).slice(0, MAX_TAGS)
}
