// A small debug log for each popup run, copied as text so I can paste it to Claude.
// Also echoed to the popup's console (right-click the popup → Inspect).
//

export type LogLevel = 'info' | 'warn' | 'error'

interface Entry {
  seq: number
  at: number
  level: LogLevel
  message: string
}

// A log line without its time, e.g. carried from the background worker to the popup
//
export interface LogLine {
  level: LogLevel
  message: string
}

const MAX_ENTRIES = 200
const MAX_DETAIL = 400
const STACK_LINES = 6

const started = Date.now()
const entries: Entry[] = []
let seq = 0
const listeners: Array<(level: LogLevel) => void> = []

// "TimeoutError: signal timed out". DOMExceptions otherwise log as "[object DOMException]"
//
export function describeError(error: unknown): string {
  if (error instanceof Error || (typeof error === 'object' && error !== null && 'name' in error)) {
    const { name, message } = error as { name?: string; message?: string }
    return message ? `${name ?? 'Error'}: ${message}` : (name ?? 'Error')
  }
  return String(error)
}

function stackOf(error: unknown): string {
  const stack = typeof error === 'object' && error !== null && 'stack' in error ? String(error.stack) : ''
  return stack
    .split('\n')
    .slice(1, STACK_LINES + 1)
    .map((line) => `      ${line.trim()}`)
    .join('\n')
}

function formatDetail(detail: unknown): string {
  if (detail === undefined) return ''
  if (detail instanceof Error || detail instanceof DOMException) {
    const stack = stackOf(detail)
    return stack ? `${describeError(detail)}\n${stack}` : describeError(detail)
  }
  if (typeof detail === 'string') return detail

  let json: string
  try {
    json = JSON.stringify(detail) ?? String(detail)
  } catch {
    // Objects that refer to themselves
    //
    json = String(detail)
  }
  return json.length > MAX_DETAIL ? `${json.slice(0, MAX_DETAIL)}…` : json
}

export function log(level: LogLevel, message: string, detail?: unknown): void {
  const text = [message, formatDetail(detail)].filter(Boolean).join(' ')
  seq += 1
  entries.push({ seq, at: Date.now() - started, level, message: text })
  if (entries.length > MAX_ENTRIES) entries.shift()

  const consoleFn = level === 'info' ? console.log : level === 'warn' ? console.warn : console.error
  consoleFn(`Cairn: ${message}`, ...(detail === undefined ? [] : [detail]))
  listeners.forEach((listener) => listener(level))
}

export const logInfo = (message: string, detail?: unknown): void => log('info', message, detail)
export const logWarn = (message: string, detail?: unknown): void => log('warn', message, detail)
export const logError = (message: string, detail?: unknown): void => log('error', message, detail)

// Lines logged after a mark, e.g. during one AI job in the background worker
//
export const logMark = (): number => seq

export function logSince(mark: number): LogLine[] {
  return entries.filter((entry) => entry.seq > mark).map(({ level, message }) => ({ level, message }))
}

export function onLog(listener: (level: LogLevel) => void): void {
  listeners.push(listener)
}

export function hasProblems(): boolean {
  return entries.some((entry) => entry.level !== 'info')
}

// Header lines (version, Chrome, settings…) then one line per entry, time since the popup opened
//
export function formatLog(context: Record<string, string>): string {
  const header = Object.entries(context).map(([key, value]) => `${key}: ${value}`)
  const lines = entries.map((entry) => `+${String(entry.at).padStart(5)}ms ${entry.level.padEnd(5)} ${entry.message}`)
  return ['Cairn debug log', ...header, '---', ...lines].join('\n')
}

export function chromeVersion(userAgent: string): string {
  return /Chrome\/([\d.]+)/.exec(userAgent)?.[1] ?? 'unknown'
}

// For tests
//
export function clearLog(): void {
  entries.length = 0
}
