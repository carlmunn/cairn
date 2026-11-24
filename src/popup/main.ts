import { aiStatus, downloadModel, suggestAiTags } from '@/lib/ai-tags'
import { cleanUrl } from '@/lib/clean-url'
import { getPageData, pageDataFromTab, type PageData } from '@/lib/page-data'
import { buildRoamString } from '@/lib/roam'
import { knownTags, loadSettings, recordTags, saveSettings } from '@/lib/storage'
import { MAX_TAGS, ruleTags, uniqueTags } from '@/lib/tags'
import { pickTitle } from '@/lib/title'

const MAX_TAGS_WITH_AI = MAX_TAGS + 3
const CLOSE_DELAY_MS = 350

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Missing #${id}`)
  return el as T
}

const ui = {
  status: byId<HTMLSpanElement>('status'),
  title: byId<HTMLInputElement>('title'),
  tags: byId<HTMLInputElement>('tags'),
  description: byId<HTMLTextAreaElement>('description'),
  url: byId<HTMLSpanElement>('url'),
  removed: byId<HTMLElement>('removed'),
  preview: byId<HTMLPreElement>('preview'),
  includeDescription: byId<HTMLInputElement>('includeDescription'),
  aiEnabled: byId<HTMLInputElement>('aiEnabled'),
  download: byId<HTMLButtonElement>('download'),
  copy: byId<HTMLButtonElement>('copy'),
}

interface State {
  page: PageData
  url: string
  tagsEdited: boolean
}

let state: State | undefined

function setStatus(message: string, tone: '' | 'ok' | 'warn' = ''): void {
  ui.status.textContent = message
  ui.status.className = `status ${tone}`.trim()
}

function currentTags(): string[] {
  return uniqueTags(ui.tags.value.split(','))
}

function roamString(): string {
  if (!state) return ''

  return buildRoamString(
    { title: ui.title.value, url: state.url, description: ui.description.value, tags: currentTags() },
    { includeDescription: ui.includeDescription.checked },
  )
}

function render(): void {
  ui.preview.textContent = roamString()
}

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab
}

// chrome:// pages, the Web Store and PDFs can't be scripted, so fall back to the tab title
//
async function readPage(tab: chrome.tabs.Tab): Promise<{ page: PageData; scripted: boolean }> {
  if (tab.id === undefined) return { page: pageDataFromTab(tab), scripted: false }

  try {
    const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: getPageData })
    const page = injection?.result as PageData | undefined
    return page ? { page, scripted: true } : { page: pageDataFromTab(tab), scripted: false }
  } catch {
    return { page: pageDataFromTab(tab), scripted: false }
  }
}

async function copy(): Promise<void> {
  const text = roamString()
  if (!text) return

  try {
    await navigator.clipboard.writeText(text)
  } catch (error) {
    setStatus('Copy failed', 'warn')
    console.error(error)
    return
  }

  await recordTags(currentTags())
  setStatus('Copied ✓', 'ok')
  setTimeout(() => window.close(), CLOSE_DELAY_MS)
}

// Only the AI tags that are new, and only as many as there's room for
//
function newAiTags(aiTags: string[]): string[] {
  const current = currentTags()
  const room = Math.max(0, MAX_TAGS_WITH_AI - current.length)
  return uniqueTags(aiTags)
    .filter((tag) => !current.includes(tag))
    .slice(0, room)
}

async function addAiTags(): Promise<void> {
  if (!state || !ui.aiEnabled.checked) return

  const status = await aiStatus()
  ui.download.hidden = status !== 'downloadable'

  if (status === 'unsupported' || status === 'unavailable') return setStatus('AI tags not available here')
  if (status === 'downloadable') return setStatus('AI model not downloaded')
  if (status === 'downloading') return setStatus('AI model downloading…')

  setStatus('AI tags…')
  try {
    const aiTags = await suggestAiTags(state.page, ui.title.value, await knownTags())
    if (state.tagsEdited) return setStatus('AI tags skipped (you edited tags)')

    const added = newAiTags(aiTags)
    ui.tags.value = [...currentTags(), ...added].join(', ')
    render()
    setStatus(added.length ? `AI added ${added.length}` : 'AI: nothing new', 'ok')
  } catch (error) {
    setStatus('AI tags failed', 'warn')
    console.error(error)
  }
}

async function onDownloadClick(): Promise<void> {
  ui.download.disabled = true
  try {
    await downloadModel((fraction) => setStatus(`Downloading model ${Math.round(fraction * 100)}%`))
    ui.download.hidden = true
    await addAiTags()
  } catch (error) {
    setStatus('Model download failed', 'warn')
    console.error(error)
  } finally {
    ui.download.disabled = false
  }
}

// Enter copies (Shift+Enter still makes a new line in the description)
//
function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') return window.close()
  if (event.key !== 'Enter' || event.shiftKey) return

  const inTextarea = event.target instanceof HTMLTextAreaElement
  if (inTextarea && !(event.metaKey || event.ctrlKey)) return

  event.preventDefault()
  void copy()
}

function bindEvents(): void {
  ui.title.addEventListener('input', render)
  ui.description.addEventListener('input', render)
  ui.tags.addEventListener('input', () => {
    if (state) state.tagsEdited = true
    render()
  })
  ui.includeDescription.addEventListener('change', () => {
    void saveSettings({ includeDescription: ui.includeDescription.checked })
    render()
  })
  ui.aiEnabled.addEventListener('change', () => {
    void saveSettings({ aiEnabled: ui.aiEnabled.checked })
    if (ui.aiEnabled.checked) void addAiTags()
  })
  ui.download.addEventListener('click', () => void onDownloadClick())
  ui.copy.addEventListener('click', () => void copy())
  document.addEventListener('keydown', onKeyDown)
}

async function init(): Promise<void> {
  bindEvents()

  const tab = await activeTab()
  if (!tab) return setStatus('No active tab', 'warn')

  const [{ page, scripted }, settings] = await Promise.all([readPage(tab), loadSettings()])
  const cleaned = cleanUrl(page.url || tab.url || '')

  state = { page, url: cleaned.url, tagsEdited: false }

  ui.title.value = pickTitle(page.title, page.documentTitle, page.siteName, cleaned.url)
  ui.description.value = page.description
  ui.tags.value = ruleTags(page, cleaned.url).join(', ')
  ui.url.textContent = cleaned.url
  ui.removed.textContent = cleaned.removed.length ? `Removed: ${cleaned.removed.join(', ')}` : ''
  ui.includeDescription.checked = settings.includeDescription
  ui.aiEnabled.checked = settings.aiEnabled

  render()
  ui.copy.focus()
  if (!scripted) setStatus("Can't read this page, using tab title", 'warn')

  await addAiTags()
}

void init()
