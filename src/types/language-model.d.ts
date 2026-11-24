// Minimal types for Chrome's built-in Prompt API (Gemini Nano).
// Only the parts Cairn uses. Docs: https://developer.chrome.com/docs/extensions/ai/prompt-api
//

type LanguageModelAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available'

interface LanguageModelMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface LanguageModelDownloadMonitor extends EventTarget {
  addEventListener(type: 'downloadprogress', listener: (event: Event & { loaded: number }) => void): void
}

interface LanguageModelCreateOptions {
  initialPrompts?: LanguageModelMessage[]
  signal?: AbortSignal
  monitor?: (monitor: LanguageModelDownloadMonitor) => void
}

interface LanguageModelSession {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>
  destroy(): void
}

interface LanguageModelStatic {
  availability(): Promise<LanguageModelAvailability>
  create(options?: LanguageModelCreateOptions): Promise<LanguageModelSession>
}

declare var LanguageModel: LanguageModelStatic | undefined
