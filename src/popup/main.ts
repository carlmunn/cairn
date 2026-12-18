import { aiStatus, downloadModel, suggestWithAi, type AiStatus, type AiSuggestion } from '@/lib/ai'
import {
  STALE_MS,
  clearCopied,
  clearJob,
  getJob,
  jobKey,
  markCopied,
  reusableJob,
  setBadge,
  type AiJob,
  type AiJobRequest,
} from '@/lib/ai-jobs'
import { cleanUrl } from '@/lib/clean-url'
import { clearDraft, getDraft, saveDraft, type Draft } from '@/lib/draft'
import { chromeVersion, describeError, formatLog, log, logError, logInfo, logWarn, onLog } from '@/lib/log'
import { getPageData, pageDataFromTab, type PageData } from '@/lib/page-data'
import { buildRoamString } from '@/lib/roam'
import {
  knownTags,
  lastCopied,
  loadRecentTags,
  loadSettings,
  mostUsed,
  recordCopy,
  recordTags,
  saveSettings,
} from '@/lib/storage'
import {
  MAX_TAGS,
  WORKFLOW_TAGS,
  autoTags,
  canonicalTag,
  completeTag,
  normalizeTag,
  selectionTag,
  splitTags,
  splitTyped,
  tagCandidates,
  tagKey,
  uniqueTags,
  type KnownTags,
} from '@/lib/tags'
import { unmarkTab } from '@/lib/tab-marker'
import { MAX_TITLE, fullTitle, shortenTitle } from '@/lib/title'

const CLOSE_DELAY_MS = 350
const SLOW_AI_MS = 8_000

// Chips per row. Page + AI chips share the number keys 1–9
//
const PAGE_CHIPS = 6
const AI_CHIPS = 3
const RECENT_CHIPS = 8

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Missing #${id}`)
  return el as T
}

const ui = {
  status: byId<HTMLSpanElement>('status'),
  title: byId<HTMLInputElement>('title'),
  titleHint: byId<HTMLDivElement>('titleHint'),
  titleHintLabel: byId<HTMLSpanElement>('titleHintLabel'),
  titleHintButton: byId<HTMLButtonElement>('titleHintButton'),
  tags: byId<HTMLInputElement>('tags'),
  completions: byId<HTMLDivElement>('completions'),
  pageRow: byId<HTMLDivElement>('pageRow'),
  suggestions: byId<HTMLDivElement>('suggestions'),
  aiRow: byId<HTMLDivElement>('aiRow'),
  aiChips: byId<HTMLDivElement>('aiChips'),
  recentRow: byId<HTMLDivElement>('recentRow'),
  recent: byId<HTMLDivElement>('recent'),
  workflow: byId<HTMLDivElement>('workflow'),
  description: byId<HTMLTextAreaElement>('description'),
  descriptionHint: byId<HTMLDivElement>('descriptionHint'),
  descriptionHintLabel: byId<HTMLSpanElement>('descriptionHintLabel'),
  descriptionHintButton: byId<HTMLButtonElement>('descriptionHintButton'),
  removed: byId<HTMLElement>('removed'),
  pageNote: byId<HTMLElement>('pageNote'),
  seen: byId<HTMLElement>('seen'),
  preview: byId<HTMLPreElement>('preview'),
  tagsFirst: byId<HTMLInputElement>('tagsFirst'),
  selectionTag: byId<HTMLInputElement>('selectionTag'),
  includeDescription: byId<HTMLInputElement>('includeDescription'),
  aiEnabled: byId<HTMLInputElement>('aiEnabled'),
  download: byId<HTMLButtonElement>('download'),
  copyLog: byId<HTMLButtonElement>('copyLog'),
  copyLogProblem: byId<HTMLButtonElement>('copyLogProblem'),
  copy: byId<HTMLButtonElement>('copy'),
}

interface State {
  tabId: number | undefined
  page: PageData
  url: string
  known: KnownTags
  fullTitle: string
  ruleSuggestions: string[]
  selectedTag: string | undefined
  aiTags: string[]
  recentTags: string[]
  completions: string[]
  // The AI row: hidden (AI off or not available), held open while it works, then filled
  //
  aiPhase: 'hidden' | 'running' | 'done' | 'failed'
  // Chips with a number key, in order: key 1 is numbered[0]
  //
  numbered: string[]
  titleEdited: boolean
  descriptionEdited: boolean
  tagsEdited: boolean
}

let state: State | undefined

let slowTimer: ReturnType<typeof setTimeout> | undefined

// While the AI works: "AI… (safe to close)", then "… · still working" after 8s
//
function setAiBusy(message: string): void {
  setStatus(message)
  clearTimeout(slowTimer)
  slowTimer = setTimeout(() => {
    if (ui.status.textContent === message) setStatus(`${message} · still working`)
  }, SLOW_AI_MS)
}

function setStatus(message: string, tone: '' | 'ok' | 'warn' = ''): void {
  ui.status.textContent = message
  ui.status.className = `status ${tone}`.trim()
}

function currentTags(): string[] {
  return uniqueTags(splitTags(ui.tags.value))
}

function setTags(tags: string[]): void {
  ui.tags.value = uniqueTags(tags).join(', ')
}

function hasTag(tag: string): boolean {
  return currentTags().some((existing) => tagKey(existing) === tagKey(tag))
}

// The selected word goes first: I picked it on purpose. The weakest rule tag makes room
//
function withSelectionTag(tags: string[], tag: string): string[] {
  return uniqueTags([tag, ...tags]).slice(0, MAX_TAGS)
}

function roamString(): string {
  if (!state) return ''

  return buildRoamString(
    { title: ui.title.value, url: state.url, description: ui.description.value, tags: currentTags() },
    { includeDescription: ui.includeDescription.checked, tagsFirst: ui.tagsFirst.checked },
  )
}

// Clicking a chip is editing the tags too: if I remove every suggested tag, the AI
// mustn't fill the field again when it finishes
//
function toggleTag(tag: string): void {
  const current = currentTags()
  setTags(hasTag(tag) ? current.filter((existing) => tagKey(existing) !== tagKey(tag)) : [...current, tag])
  markEdited('tags')
}

// --- My edits, kept for the tab until I copy (see draft.ts) -----------------------
//

type Edited = 'tags' | 'title' | 'description'

function markEdited(field: Edited): void {
  if (state) state[`${field}Edited`] = true
  void storeDraft()
  render()
}

async function storeDraft(): Promise<void> {
  if (state?.tabId === undefined) return

  const draft: Draft = { url: state.url }
  if (state.tagsEdited) draft.tags = ui.tags.value
  if (state.titleEdited) draft.title = ui.title.value
  if (state.descriptionEdited) draft.description = ui.description.value
  await saveDraft(state.tabId, draft)
}

// Put back what I'd edited before the popup closed. Edited fields keep their flags,
// so the AI won't overwrite them when it finishes
//
function restoreDraft(draft: Draft): void {
  if (!state) return

  if (draft.tags !== undefined) {
    ui.tags.value = draft.tags
    state.tagsEdited = true
  }
  if (draft.title !== undefined) {
    ui.title.value = draft.title
    state.titleEdited = true
  }
  if (draft.description !== undefined) {
    ui.description.value = draft.description
    state.descriptionEdited = true
  }
  logInfo('Restored my edits from before:', Object.keys(draft).filter((key) => key !== 'url'))
}

// Recent tags, minus the workflow ones (they have their own chips)
//
function recentTags(): string[] {
  const workflow = new Set(WORKFLOW_TAGS.map(tagKey))
  return (state?.recentTags ?? []).filter((tag) => !workflow.has(tagKey(tag)))
}

// Alt+R: the most recent tag not in the field yet. Again for the one before it
//
function addNextRecent(): void {
  const next = recentTags().find((tag) => !hasTag(tag))
  if (next) toggleTag(next)
}

// --- Autocomplete in the tags field ---------------------------------------
//

// What's being typed: the text after the last comma or " #"
//
function updateCompletions(): void {
  if (!state) return

  const { done, typed } = splitTyped(ui.tags.value)
  state.completions = document.activeElement === ui.tags ? completeTag(typed, state.known, done) : []
}

function acceptCompletion(tag: string): void {
  const { done } = splitTyped(ui.tags.value)
  ui.tags.value = `${[...done, normalizeTag(tag)].join(', ')}, `
  ui.tags.focus()
  updateCompletions()
  markEdited('tags')
}

// --- Rendering ---------------------------------------------------------------
//

interface ChipOptions {
  pressed?: boolean
  // The AI suggested this one too: ✨ in the corner (drawn outside the chip, so it
  // doesn't change the chip's width and push others to the next line)
  //
  agrees?: boolean
  key?: string
  shortcut?: string
  onClick: () => void
}

function chip(tag: string, options: ChipOptions): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = options.agrees ? 'chip agrees' : 'chip'
  if (options.key) {
    const key = document.createElement('span')
    key.className = 'key'
    key.textContent = options.key
    button.append(key)
  }
  button.append(`#${normalizeTag(tag)}`)
  if (options.pressed !== undefined) button.setAttribute('aria-pressed', String(options.pressed))
  const titles = [options.shortcut ?? (options.key ? `Key ${options.key}` : ''), options.agrees ? 'AI suggested this too' : '']
  button.title = titles.filter(Boolean).join(' · ')
  // Keep focus where it is (the tags field, or Copy so Enter still copies)
  //
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', options.onClick)
  return button
}

// The AI row while there are no new chips to show in it
//
function aiNote(text: string): HTMLSpanElement {
  const note = document.createElement('span')
  note.className = 'row-note'
  note.textContent = text
  return note
}

// Rows: Page (selection + rule tags), AI (only tags not already shown), Recent, Flag.
// Page and Recent are fixed when the popup opens, so the AI finishing only fills its
// own row and puts ✨ on chips it agrees with: nothing moves
//
function renderChips(): void {
  if (!state) return

  const aiKeys = new Set(state.aiTags.map(tagKey))
  const fromSelection = state.selectedTag && ui.selectionTag.checked ? [state.selectedTag] : []
  const page = uniqueTags([...fromSelection, ...state.ruleSuggestions]).slice(0, PAGE_CHIPS)
  const pageKeys = new Set(page.map(tagKey))
  const recent = recentTags()
    .filter((tag) => !pageKeys.has(tagKey(tag)))
    .slice(0, RECENT_CHIPS)
  const shown = new Set([...pageKeys, ...recent.map(tagKey)])
  const aiNew = state.aiTags.filter((tag) => !shown.has(tagKey(tag))).slice(0, AI_CHIPS)
  state.numbered = [...page, ...aiNew]
  const numberKey = (tag: string): string | undefined => {
    const index = state?.numbered.indexOf(tag) ?? -1
    return index >= 0 && index < 9 ? String(index + 1) : undefined
  }

  ui.completions.replaceChildren(
    ...state.completions.map((tag) => chip(tag, { onClick: () => acceptCompletion(tag) })),
  )

  ui.pageRow.hidden = page.length === 0
  ui.suggestions.replaceChildren(
    ...page.map((tag) =>
      chip(tag, { pressed: hasTag(tag), agrees: aiKeys.has(tagKey(tag)), key: numberKey(tag), onClick: () => toggleTag(tag) }),
    ),
  )

  ui.aiRow.hidden = state.aiPhase === 'hidden'
  if (state.aiPhase === 'running') ui.aiChips.replaceChildren(aiNote('thinking…'))
  else if (state.aiPhase === 'failed') ui.aiChips.replaceChildren(aiNote('failed, see the status above'))
  else if (aiNew.length > 0) {
    ui.aiChips.replaceChildren(
      ...aiNew.map((tag) => chip(tag, { pressed: hasTag(tag), key: numberKey(tag), onClick: () => toggleTag(tag) })),
    )
  } else ui.aiChips.replaceChildren(aiNote(state.aiTags.length ? 'nothing new, ✨ marks the ones it agrees with' : 'no tags'))

  ui.recentRow.hidden = recent.length === 0
  ui.recent.replaceChildren(
    ...recent.map((tag, i) =>
      chip(tag, {
        pressed: hasTag(tag),
        agrees: aiKeys.has(tagKey(tag)),
        shortcut: i === 0 ? 'Alt+R adds the next recent tag' : undefined,
        onClick: () => toggleTag(tag),
      }),
    ),
  )
  ui.workflow.replaceChildren(
    ...WORKFLOW_TAGS.map((tag, i) =>
      chip(tag, { pressed: hasTag(tag), shortcut: `Alt+${i + 1}`, onClick: () => toggleTag(tag) }),
    ),
  )
}

function setAiPhase(phase: State['aiPhase']): void {
  if (!state) return
  state.aiPhase = phase
  renderChips()
}

function render(): void {
  ui.description.disabled = !ui.includeDescription.checked
  ui.preview.textContent = roamString()
  renderChips()
}

// "Full: …" / "AI: …" under a field: click to swap it with what's in the field
//
interface Hint {
  box: HTMLDivElement
  label: HTMLSpanElement
  button: HTMLButtonElement
  field: HTMLInputElement | HTMLTextAreaElement
  edits: Edited
}

const titleHint: Hint = { box: ui.titleHint, label: ui.titleHintLabel, button: ui.titleHintButton, field: ui.title, edits: 'title' }
const descriptionHint: Hint = {
  box: ui.descriptionHint,
  label: ui.descriptionHintLabel,
  button: ui.descriptionHintButton,
  field: ui.description,
  edits: 'description',
}

function showHint(hint: Hint, label: string, text: string): void {
  hint.label.textContent = label
  hint.button.textContent = text
  hint.button.title = `Use: ${text}`
  hint.box.hidden = false
}

function swapHint(hint: Hint): void {
  const other = hint.button.textContent ?? ''
  showHint(hint, 'Or:', hint.field.value)
  hint.field.value = other
  markEdited(hint.edits)
}

function bindHint(hint: Hint): void {
  // Clicking it shouldn't take focus, so Enter still copies afterwards
  //
  hint.button.addEventListener('mousedown', (event) => event.preventDefault())
  hint.button.addEventListener('click', () => swapHint(hint))
}

// "Already copied today at 20:12" / "Already copied on 25 Nov 2026", and the ✓ on the icon
// for as long as the tab stays on this page
//
async function showSeen(url: string): Promise<void> {
  const when = await lastCopied(url)
  if (!when) return

  const time = when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const date = when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const today = when.toDateString() === new Date().toDateString()
  ui.seen.textContent = today ? `Already copied today at ${time}` : `Already copied on ${date}`
  if (state?.tabId !== undefined) await markCopied(state.tabId, url)
}

// --- Page --------------------------------------------------------------------
//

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
  } catch (error) {
    logWarn("Can't script this page, using the tab title:", error)
    return { page: pageDataFromTab(tab), scripted: false }
  }
}

async function copy(): Promise<void> {
  const text = roamString()
  if (!text || !state) return

  try {
    await navigator.clipboard.writeText(text)
  } catch (error) {
    setStatus('Copy failed', 'warn')
    logError('Copy to clipboard failed:', error)
    return
  }

  await Promise.all([
    recordTags(currentTags()),
    recordCopy(state.url),
    state.tabId === undefined ? Promise.resolve() : markCopied(state.tabId, state.url),
    state.tabId === undefined ? Promise.resolve() : clearDraft(state.tabId),
  ])
  setStatus('Copied ✓', 'ok')
  setTimeout(() => window.close(), CLOSE_DELAY_MS)
}

// --- AI ------------------------------------------------------------------------
//

// A title the AI shortened replaces one I had to cut (or a page with no title), unless I've edited it.
// The other one stays one click away
//
function applyAiTitle(suggested: string): void {
  const aiTitle = shortenTitle(suggested)
  if (!state || !aiTitle || tagKey(aiTitle) === tagKey(ui.title.value)) return

  const wasCut = state.fullTitle.length > MAX_TITLE
  const hadNoTitle = !state.page.title && !state.page.documentTitle
  if ((wasCut || hadNoTitle) && !state.titleEdited) {
    ui.title.value = aiTitle
  } else {
    showHint(titleHint, 'AI:', aiTitle)
  }
}

// The AI description is used unless I've edited the description. The page's own
// stays one click away under "Edit title, description and settings"
//
function applyAiDescription(aiDescription: string): void {
  if (!state || !aiDescription || aiDescription === ui.description.value) return

  if (state.descriptionEdited) return showHint(descriptionHint, 'AI:', aiDescription)

  const pageDescription = ui.description.value.trim()
  ui.description.value = aiDescription
  if (pageDescription) showHint(descriptionHint, 'Page:', pageDescription)
}

// AI tags show as ✨ chips. They only fill the tags field when the rules found nothing
//
function applyAiTags(aiTags: string[]): void {
  if (!state) return

  const known = state.known
  state.aiTags = uniqueTags(aiTags.map((tag) => canonicalTag(tag, known)))
  if (!state.tagsEdited && currentTags().length === 0) setTags(state.aiTags)
}

function applySuggestion(suggestion: AiSuggestion, where: string): void {
  logInfo(`AI suggestion (${where}):`, suggestion)
  applyAiTitle(suggestion.title)
  applyAiDescription(suggestion.description)
  applyAiTags(suggestion.tags)
  if (state) state.aiPhase = 'done'
  render()
  setStatus('AI ✓', 'ok')
}

// Short reason in the status ("AI failed: model not ready"), the whole error in the log
//
function showAiError(reason: string): void {
  const short = reason.replace(/^(?:Error|DOMException):\s*/, '').replace(/^(\w+Error):.*/, '$1')
  setStatus(`AI failed: ${short.length > 40 ? `${short.slice(0, 39)}…` : short}`, 'warn')
  logError('AI failed:', reason)
  setAiPhase('failed')
}

// Resolves when the background finishes the job for this tab (it writes to storage.session).
// Gives up when the job would count as lost, so the popup can't wait forever
//
function waitForJob(tabId: number, job: AiJob): Promise<AiJob> {
  return new Promise((resolve) => {
    const done = (result: AiJob): void => {
      chrome.storage.session.onChanged.removeListener(listener)
      clearTimeout(timer)
      resolve(result)
    }
    const listener = (changes: Record<string, chrome.storage.StorageChange>): void => {
      const changed = changes[jobKey(tabId)]?.newValue as AiJob | undefined
      if (changed && changed.url === job.url && changed.status !== 'running') done(changed)
    }
    const timer = setTimeout(
      () => done({ ...job, status: 'error', error: 'Background AI job was lost (worker stopped)' }),
      Math.max(0, job.startedAt + STALE_MS - Date.now()),
    )
    chrome.storage.session.onChanged.addListener(listener)
  })
}

async function backgroundStatus(lang: string): Promise<AiStatus> {
  try {
    return ((await chrome.runtime.sendMessage({ type: 'cairn:ai-status', lang })) as AiStatus | undefined) ?? 'unsupported'
  } catch (error) {
    logWarn('Background not reachable:', error)
    return 'unsupported'
  }
}

function finishJob(job: AiJob): void {
  job.log?.forEach((line) => log(line.level, `[background] ${line.message}`))
  if (!ui.aiEnabled.checked) {
    setAiPhase('hidden')
    return setStatus('')
  }
  if (job.status === 'done' && job.suggestion) return applySuggestion(job.suggestion, 'background')
  showAiError(job.error ?? 'Unknown error')
}

// One AI run at a time, even if the AI checkbox is turned off and on quickly
//
let aiRun: Promise<void> | undefined

function runAi(): Promise<void> {
  aiRun ??= runAiOnce().finally(() => {
    aiRun = undefined
  })
  return aiRun
}

// Background first: it keeps going if the popup closes, and the icon badge says when
// it's ready. Falls back to running here if the background can't reach the Prompt API
//
async function runAiOnce(): Promise<void> {
  if (!state || !ui.aiEnabled.checked) return
  const { tabId, url } = state

  try {
    const earlier = tabId === undefined ? undefined : reusableJob(await getJob(tabId), url, Date.now())
    if (tabId !== undefined && earlier) {
      logInfo(`AI job from earlier: ${earlier.status}`)
      setAiPhase('running')
      setAiBusy(earlier.status === 'running' ? 'AI… (running in background)' : 'AI…')
      return finishJob(earlier.status === 'running' ? await waitForJob(tabId, earlier) : earlier)
    }

    const [inBackground, inPopup] = await Promise.all([backgroundStatus(state.page.lang), aiStatus(state.page.lang)])
    logInfo(`AI availability: background ${inBackground}, popup ${inPopup}`)
    ui.download.hidden = inPopup !== 'downloadable'

    if (tabId !== undefined && inBackground === 'available') return await runInBackground(tabId)
    if (inPopup === 'available') return await runInPopup()
    setAiPhase('hidden')
    if (inPopup === 'downloadable') return setStatus('AI model not downloaded')
    if (inPopup === 'downloading') return setStatus('AI model downloading…')
    setStatus('AI not available here')
  } catch (error) {
    showAiError(describeError(error))
  } finally {
    clearTimeout(slowTimer)
  }
}

// A result for another page in this tab (e.g. YouTube moved to the next video without
// reloading): drop it, so the badge doesn't show ✓ for the wrong page
//
async function forgetOtherPage(tabId: number, url: string): Promise<void> {
  const job = await getJob(tabId)
  if (!job || job.url === url) return

  logInfo('Dropping the AI job for the page this tab showed before')
  await Promise.all([clearJob(tabId), clearCopied(tabId)])
  await setBadge(tabId, 'clear')
}

async function runInBackground(tabId: number): Promise<void> {
  if (!state) return

  setAiPhase('running')
  setAiBusy('AI… (safe to close)')
  const request: AiJobRequest = {
    type: 'cairn:ai',
    tabId,
    url: state.url,
    page: state.page,
    title: state.fullTitle,
    knownTags: mostUsed(state.known),
  }
  finishJob((await chrome.runtime.sendMessage(request)) as AiJob)
}

async function runInPopup(): Promise<void> {
  if (!state) return

  setAiPhase('running')
  setAiBusy('AI…')
  logWarn('Running AI in the popup: it stops if the popup closes')
  applySuggestion(await suggestWithAi(state.page, state.fullTitle, mostUsed(state.known)), 'popup')
}

async function onDownloadClick(): Promise<void> {
  ui.download.disabled = true
  try {
    await downloadModel((fraction) => setStatus(`Downloading model ${Math.round(fraction * 100)}%`))
    ui.download.hidden = true
    await runAi()
  } catch (error) {
    setStatus('Model download failed', 'warn')
    logError('Model download failed:', error)
  } finally {
    ui.download.disabled = false
  }
}

// --- Keyboard -------------------------------------------------------------------
//
// Enter copies (Shift+Enter: new line in the description, Cmd/Ctrl+Enter copies from there)
// Tab in the tags field takes the first matching tag
// 1–9 (not while typing in a field) toggle the numbered Page and AI chips
// Alt+1/2/3 toggle the workflow tags, Alt+R adds the most recent tag
// Esc closes
//

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'text')

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') return window.close()

  const workflowIndex = event.altKey ? /^Digit([1-9])$/.exec(event.code)?.[1] : undefined
  const workflowTag = workflowIndex ? WORKFLOW_TAGS[Number(workflowIndex) - 1] : undefined
  if (workflowTag) {
    event.preventDefault()
    return toggleTag(workflowTag)
  }

  const numberKey = /^Digit([1-9])$/.exec(event.code)?.[1]
  const numbered = numberKey && !event.altKey && !event.metaKey && !event.ctrlKey && !isTyping(event.target)
  const numberedTag = numbered ? state?.numbered[Number(numberKey) - 1] : undefined
  if (numberedTag) {
    event.preventDefault()
    return toggleTag(numberedTag)
  }

  // event.code: Alt+R types ® on a Mac
  //
  if (event.altKey && event.code === 'KeyR') {
    event.preventDefault()
    return addNextRecent()
  }

  const firstCompletion = state?.completions[0]
  if (event.key === 'Tab' && !event.shiftKey && event.target === ui.tags && firstCompletion) {
    event.preventDefault()
    return acceptCompletion(firstCompletion)
  }

  if (event.key !== 'Enter' || event.shiftKey) return
  if (event.target instanceof HTMLButtonElement && event.target !== ui.copy) return

  const inTextarea = event.target instanceof HTMLTextAreaElement
  if (inTextarea && !(event.metaKey || event.ctrlKey)) return

  event.preventDefault()
  void copy()
}

// --- Debug log ---------------------------------------------------------------
//

function logContext(): Record<string, string> {
  const manifest = typeof chrome.runtime?.getManifest === 'function' ? chrome.runtime.getManifest() : undefined
  return {
    Cairn: manifest?.version ?? 'unknown',
    Chrome: chromeVersion(navigator.userAgent),
    Platform: navigator.platform,
    'Prompt API': typeof LanguageModel === 'undefined' ? 'not present' : 'present',
    Settings: JSON.stringify({
      tagsFirst: ui.tagsFirst.checked,
      selectionTag: ui.selectionTag.checked,
      includeDescription: ui.includeDescription.checked,
      ai: ui.aiEnabled.checked,
    }),
    Page: state ? `${state.url} (lang "${state.page.lang}")` : 'not read',
    Status: ui.status.textContent ?? '',
    Output: roamString().replace(/\n/g, ' ⏎ '),
  }
}

async function copyLog(): Promise<void> {
  try {
    await navigator.clipboard.writeText(formatLog(logContext()))
    setStatus('Log copied ✓', 'ok')
  } catch (error) {
    setStatus('Copying the log failed', 'warn')
    console.error(error)
  }
}

// Uncaught errors anywhere in the popup end up in the log, with a "Copy log" link
//
function catchEverything(): void {
  window.addEventListener('error', (event) => logError('Uncaught error:', event.error ?? event.message))
  window.addEventListener('unhandledrejection', (event) => logError('Unhandled promise rejection:', event.reason))
  onLog((level) => {
    if (level !== 'info') ui.copyLogProblem.hidden = false
  })
}

function bindEvents(): void {
  ui.title.addEventListener('input', () => markEdited('title'))
  bindHint(titleHint)
  bindHint(descriptionHint)
  ui.description.addEventListener('input', () => markEdited('description'))
  ui.tags.addEventListener('input', () => {
    updateCompletions()
    markEdited('tags')
  })
  ui.tags.addEventListener('focus', () => {
    updateCompletions()
    render()
  })
  ui.tags.addEventListener('blur', () => {
    updateCompletions()
    render()
  })
  ui.tagsFirst.addEventListener('change', () => {
    void saveSettings({ tagsFirst: ui.tagsFirst.checked })
    render()
  })
  ui.selectionTag.addEventListener('change', () => {
    void saveSettings({ selectionTag: ui.selectionTag.checked })
    const tag = state?.selectedTag
    if (!tag) return render()

    const others = currentTags().filter((existing) => tagKey(existing) !== tagKey(tag))
    setTags(ui.selectionTag.checked ? withSelectionTag(others, tag) : others)
    render()
  })
  ui.includeDescription.addEventListener('change', () => {
    void saveSettings({ includeDescription: ui.includeDescription.checked })
    render()
  })
  ui.aiEnabled.addEventListener('change', () => {
    void saveSettings({ aiEnabled: ui.aiEnabled.checked })
    if (ui.aiEnabled.checked) void runAi()
    else setAiPhase('hidden')
  })
  ui.download.addEventListener('click', () => void onDownloadClick())
  ui.copy.addEventListener('click', () => void copy())
  ui.copyLog.addEventListener('click', () => void copyLog())
  ui.copyLogProblem.addEventListener('click', () => void copyLog())
  document.addEventListener('keydown', onKeyDown)
}

async function init(): Promise<void> {
  catchEverything()
  bindEvents()

  try {
    await start()
  } catch (error) {
    setStatus('Something went wrong', 'warn')
    logError('Popup failed to start:', error)
  }
}

async function start(): Promise<void> {
  const tab = await activeTab()
  if (!tab) return setStatus('No active tab', 'warn')

  const [{ page, scripted }, settings, known, recent] = await Promise.all([
    readPage(tab),
    loadSettings(),
    knownTags(),
    loadRecentTags(),
  ])
  const cleaned = cleanUrl(page.url || tab.url || '')
  const draft = tab.id === undefined ? undefined : await getDraft(tab.id, cleaned.url)
  const candidates = tagCandidates(page, cleaned.url, known)
  const fromSelection = selectionTag(page.selection, known)
  const ruleTags = autoTags(candidates)
  const tags = fromSelection && settings.selectionTag ? withSelectionTag(ruleTags, fromSelection) : ruleTags
  const full = fullTitle(page.title, page.documentTitle, page.siteName, cleaned.url)

  logInfo('Page read:', {
    scripted,
    title: page.title.slice(0, 120),
    description: page.description.length,
    headings: page.headings.length,
    codeLangs: page.codeLangs,
    text: page.text.length,
    selection: page.selection.slice(0, 60),
  })
  if (page.staleHead) logInfo('The page\'s <head> tags were for another page (site changed page without reloading): used the tab title')
  logInfo('URL cleaned:', { removed: cleaned.removed })
  logInfo('Tags:', { auto: tags, candidates: candidates.slice(0, 8), fromSelection })

  state = {
    tabId: tab.id,
    page,
    url: cleaned.url,
    known,
    fullTitle: full,
    ruleSuggestions: candidates.map((candidate) => candidate.tag),
    selectedTag: fromSelection,
    aiTags: [],
    recentTags: recent,
    completions: [],
    aiPhase: 'hidden',
    numbered: [],
    titleEdited: false,
    descriptionEdited: false,
    tagsEdited: false,
  }

  ui.title.value = shortenTitle(full)
  if (full !== ui.title.value) showHint(titleHint, 'Full:', full)
  ui.description.value = page.description
  setTags(tags)
  ui.removed.textContent = cleaned.removed.length ? `Removed: ${cleaned.removed.join(', ')}` : ''
  ui.tagsFirst.checked = settings.tagsFirst
  ui.selectionTag.checked = settings.selectionTag
  ui.includeDescription.checked = settings.includeDescription
  ui.aiEnabled.checked = settings.aiEnabled
  if (draft) restoreDraft(draft)

  render()
  ui.copy.focus()
  if (!scripted) ui.pageNote.textContent = "Can't read this page, using the tab title"

  if (tab.id !== undefined) await Promise.all([forgetOtherPage(tab.id, cleaned.url), unmarkTab(tab.id)])
  await Promise.all([showSeen(cleaned.url), runAi()])
}

void init()
