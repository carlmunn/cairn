import { describe, expect, it } from 'vitest'
import { cleanAiDescription, cleanAiTitle, parseSuggestion, parseTags, sessionOptions } from '@/lib/ai'
import { fullTitle, pickTitle, shortenTitle, stripSiteSuffix, titleFromUrl } from '@/lib/title'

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
