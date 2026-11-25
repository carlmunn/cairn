import { afterEach, describe, expect, it } from 'vitest'
import { cleanAiDescription, cleanAiTitle, describeError, parseSuggestion, parseTags, sessionOptions, suggestWithAi } from '@/lib/ai'
import { fullTitle, pickTitle, shortenTitle, stripSiteSuffix, titleFromUrl } from '@/lib/title'
import type { PageData } from '@/lib/page-data'
import { logInfo } from '@/lib/log'

describe('shortenTitle', () => {
  it('leaves short titles alone', () => {
    expect(shortenTitle('Git beyond the basics')).toBe('Git beyond the basics')
  })

  it('cuts long headlines at a word and drops dangling small words', () => {
    expect(shortenTitle("Businesses supporting Ukraine told to 'act now' to protect against Russian sabotage")).toBe(
      "Businesses supporting Ukraine told to 'act now'",
    )
  })

  it('prefers a natural break like a colon', () => {
    expect(shortenTitle('Understanding RAID: How performance scales from one disk to eight')).toBe(
      'Understanding RAID',
    )
    expect(shortenTitle('Why don’t more developers use the platform? A look at web components today')).toBe(
      'Why don’t more developers use the platform?',
    )
  })

  it('never returns more than the limit', () => {
    const long = 'word '.repeat(40)
    expect(shortenTitle(long).length).toBeLessThanOrEqual(50)
  })
})

describe('titles', () => {
  it('strips a trailing site name', () => {
    expect(stripSiteSuffix('Understanding RAID | Ars Technica', 'Ars Technica', 'https://arstechnica.com/x')).toBe(
      'Understanding RAID',
    )
    expect(stripSiteSuffix('Touring a cargo ship - YouTube', '', 'https://www.youtube.com/watch?v=1')).toBe(
      'Touring a cargo ship',
    )
  })

  it('keeps separators that are part of the title', () => {
    expect(stripSiteSuffix('Rust - the good parts', '', 'https://example.com/')).toBe('Rust - the good parts')
  })

  it('uses the host and path when a page has no title', () => {
    expect(titleFromUrl('https://www.example.com/docs/setup/')).toBe('example.com/docs/setup')
    expect(fullTitle('', '', '', 'https://example.com/a?x=1')).toBe('example.com/a')
  })

  it('prefers the metadata title, then the document title', () => {
    expect(pickTitle('OG title', 'Doc title | Site', 'Site', 'https://site.com/')).toBe('OG title')
    expect(pickTitle('', 'Doc title | Site', 'Site', 'https://site.com/')).toBe('Doc title')
  })
})

describe('AI replies', () => {
  it('reads the JSON reply', () => {
    expect(
      parseSuggestion(
        '{"title":"Ukraine firms warned of Russian sabotage","description":"UK firms helping Ukraine are warned about arson and threats","tags":["Ukraine","security","russia","uk"]}',
      ),
    ).toEqual({
      title: 'Ukraine firms warned of Russian sabotage',
      description: 'UK firms helping Ukraine are warned about arson and threats.',
      tags: ['ukraine', 'security', 'russia'],
    })
  })

  it('reads JSON wrapped in a code fence or a sentence', () => {
    const fenced = 'Here you go:\n```json\n{"title":"T","description":"D","tags":["css"]}\n```'
    expect(parseSuggestion(fenced)).toEqual({ title: 'T', description: 'D.', tags: ['css'] })
  })

  it('copes with a reply missing the description', () => {
    expect(parseSuggestion('{"title":"T","tags":["css"]}').description).toBe('')
  })

  it('falls back to a plain tag list', () => {
    expect(parseSuggestion('css, web design')).toEqual({ title: '', description: '', tags: ['css', 'webDesign'] })
  })

  it('handles the usual tag list shapes', () => {
    expect(parseTags('#css #grid')).toEqual(['css', 'grid'])
    expect(parseTags('- css\n- grid')).toEqual(['css', 'grid'])
    expect(parseTags('Tags: rust, wasm')).toEqual(['rust', 'wasm'])
    expect(parseTags('here are some tags that fit, css')).toEqual(['css'])
  })

  it('tidies the AI description', () => {
    expect(cleanAiDescription('  "A guide to   CSS grid"  ')).toBe('A guide to CSS grid.')
    expect(cleanAiDescription('Already ends well!')).toBe('Already ends well!')
    expect(cleanAiDescription('')).toBe('')
    const long = cleanAiDescription('word '.repeat(100))
    expect(long.length).toBeLessThanOrEqual(301)
    expect(long.endsWith('…')).toBe(true)
  })

  it('tidies the AI title', () => {
    expect(cleanAiTitle('"Ukraine firms warned."')).toBe('Ukraine firms warned')
  })
})

describe('sessionOptions', () => {
  it('always replies in English', () => {
    expect(sessionOptions().expectedOutputs).toEqual([{ type: 'text', languages: ['en'] }])
  })

  it('declares a supported page language as an input', () => {
    expect(sessionOptions('de-DE').expectedInputs).toEqual([{ type: 'text', languages: ['en', 'de'] }])
    expect(sessionOptions('en-GB').expectedInputs).toEqual([{ type: 'text', languages: ['en'] }])
    expect(sessionOptions('mi').expectedInputs).toEqual([{ type: 'text', languages: ['en'] }])
  })
})

describe('describeError', () => {
  it('names DOMExceptions instead of [object DOMException]', () => {
    expect(describeError(new DOMException('signal timed out', 'TimeoutError'))).toBe('TimeoutError: signal timed out')
    expect(describeError(new DOMException('', 'NotSupportedError'))).toBe('NotSupportedError')
    expect(describeError(new TypeError('bad'))).toBe('TypeError: bad')
    expect(describeError('oops')).toBe('oops')
  })
})

describe('debug log', () => {
  it('formats entries with times, levels and readable errors', async () => {
    const { clearLog, formatLog, logError, logInfo, chromeVersion } = await import('@/lib/log')
    clearLog()
    logInfo('Page read:', { title: 'T' })
    logError('AI failed:', new DOMException('signal timed out', 'TimeoutError'))
    const text = formatLog({ Cairn: '0.1.0' })
    expect(text).toContain('Cairn: 0.1.0')
    expect(text).toMatch(/info  Page read: \{"title":"T"\}/)
    expect(text).toMatch(/error AI failed: TimeoutError: signal timed out/)
    expect(chromeVersion('Mozilla/5.0 ... Chrome/149.0.7520.12 Safari/537.36')).toBe('149.0.7520.12')
  })
})

describe('suggestWithAi', () => {
  const page = { title: 'T', description: '', headings: [], text: '', lang: 'en' } as unknown as PageData
  const fakeModel = (availability: string, reply: string) => ({
    availability: async () => availability,
    create: async () => ({ prompt: async () => reply, destroy() {} }),
  })

  afterEach(() => {
    delete (globalThis as { LanguageModel?: unknown }).LanguageModel
  })

  it('fails (not an empty ✓) when the model is not ready', async () => {
    ;(globalThis as { LanguageModel?: unknown }).LanguageModel = fakeModel('downloadable', '')
    await expect(suggestWithAi(page, 'T', [])).rejects.toThrow('AI model not ready (downloadable)')
  })

  it('fails when the reply has nothing usable', async () => {
    ;(globalThis as { LanguageModel?: unknown }).LanguageModel = fakeModel('available', '{}')
    await expect(suggestWithAi(page, 'T', [])).rejects.toThrow('no usable reply')
  })

  it('returns the suggestion', async () => {
    ;(globalThis as { LanguageModel?: unknown }).LanguageModel = fakeModel('available', '{"title":"A","description":"B","tags":["css"]}')
    await expect(suggestWithAi(page, 'T', [])).resolves.toMatchObject({ title: 'A', tags: ['css'] })
  })
})

describe('shortenTitle cuts', () => {
  it('drops punctuation left at the end', () => {
    expect(shortenTitle('Britain, France, Germany, Italy, Spain, Poland, Sweden and Norway agree')).toBe(
      'Britain, France, Germany, Italy, Spain, Poland',
    )
  })

  it('marks a cut inside one long word', () => {
    const cut = shortenTitle('Supercalifragilisticexpialidociousandmorewordsjoinedtogether here')
    expect(cut).toHaveLength(50)
    expect(cut.endsWith('…')).toBe(true)
  })
})

describe('log', () => {
  it("doesn't throw on objects that refer to themselves", () => {
    const loop: Record<string, unknown> = { name: 'loop' }
    loop.self = loop
    expect(() => logInfo('circular:', loop)).not.toThrow()
  })
})
