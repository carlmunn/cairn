// Minimal types for Chrome's built-in Prompt API (Gemini Nano).
// Only the parts Cairn uses. Docs: https://developer.chrome.com/docs/ai/prompt-api
//

type LanguageModelAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available'

type LanguageModelLanguage = 'en' | 'de' | 'es' | 'fr' | 'ja'

interface LanguageModelMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

// For expectedInputs the first language is the system prompt's, the rest are user prompt languages
//
interface LanguageModelExpected {
  type: 'text'
  languages: LanguageModelLanguage[]
}

interface LanguageModelSessionOptions {
  expectedInputs?: LanguageModelExpected[]
  expectedOutputs?: LanguageModelExpected[]
}

interface LanguageModelDownloadMonitor extends EventTarget {
  addEventListener(type: 'downloadprogress', listener: (event: Event & { loaded: number }) => void): void
}

interface LanguageModelCreateOptions extends LanguageModelSessionOptions {
  initialPrompts?: LanguageModelMessage[]
  signal?: AbortSignal
  monitor?: (monitor: LanguageModelDownloadMonitor) => void
}

interface LanguageModelPromptOptions {
  signal?: AbortSignal
  responseConstraint?: object
}

interface LanguageModelSession {
  prompt(input: string, options?: LanguageModelPromptOptions): Promise<string>
  destroy(): void
}

interface LanguageModelStatic {
  availability(options?: LanguageModelSessionOptions): Promise<LanguageModelAvailability>
  create(options?: LanguageModelCreateOptions): Promise<LanguageModelSession>
}

declare var LanguageModel: LanguageModelStatic | undefined
