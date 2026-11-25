import { describe, expect, it } from 'vitest'
import { buildRoamString, escapeDescription, escapeLinkText, escapeLinkUrl, escapeRoamText, shortenDescription, toRoamTag } from '@/lib/roam'

describe('toRoamTag', () => {
  it('uses #tag for single words and #[[tag]] for anything else', () => {
    expect(toRoamTag('css')).toBe('#css')
    expect(toRoamTag('self-hosted')).toBe('#self-hosted')
    expect(toRoamTag('web design')).toBe('#webDesign')
    expect(toRoamTag('c#')).toBe('#[[c#]]')
  })

  it('normalises input that already looks like a tag', () => {
    expect(toRoamTag('#CSS')).toBe('#css')
    expect(toRoamTag('[[Web Design]]')).toBe('#webDesign')
    expect(toRoamTag('aiSkills')).toBe('#aiSkills')
    expect(toRoamTag('  ')).toBe('')
  })
})

describe('escaping', () => {
  it('replaces square brackets in link text', () => {
    expect(escapeLinkText('Arrays [part 2]')).toBe('Arrays (part 2)')
  })

  it('encodes brackets and spaces in the URL', () => {
    expect(escapeLinkUrl('https://en.wikipedia.org/wiki/Rust_(language)')).toBe(
      'https://en.wikipedia.org/wiki/Rust_%28language%29',
    )
  })
})

describe('escapeRoamText', () => {
  it('stops page text becoming Roam links, refs or embeds', () => {
    expect(escapeRoamText('see [[Page]] and ((ref)) and {{embed}}')).toBe('see [ [Page] ] and ( (ref) ) and { {embed} }')
    expect(escapeRoamText('plain (text) [here]')).toBe('plain (text) [here]')
  })

  it('applies to the description', () => {
    expect(
      buildRoamString(
        { title: 'T', url: 'https://e.com', description: 'Uses {{macros}}', tags: [] },
        { includeDescription: true, tagsFirst: true },
      ),
    ).toContain('Uses { {macros} }')
  })
})

describe('shortenDescription', () => {
  it('cuts long descriptions at a word boundary', () => {
    const long = 'word '.repeat(100)
    const short = shortenDescription(long)
    expect(short.length).toBeLessThanOrEqual(301)
    expect(short.endsWith('…')).toBe(true)
    expect(short).not.toMatch(/wor…$/)
  })
})

describe('buildRoamString', () => {
  const entry = {
    title: 'CSS Grid tricks',
    url: 'https://example.com/grid',
    description: 'Ten layouts in one line of CSS.',
    tags: ['bookmark', 'css', 'web design'],
  }

  it('builds a single block without the description', () => {
    expect(buildRoamString(entry, { includeDescription: false, tagsFirst: false })).toBe(
      '[CSS Grid tricks](https://example.com/grid) #bookmark #css #webDesign',
    )
  })

  it('puts the description in a child block', () => {
    expect(buildRoamString(entry, { includeDescription: true, tagsFirst: false })).toBe(
      '- [CSS Grid tricks](https://example.com/grid) #bookmark #css #webDesign\n    - Ten layouts in one line of CSS.',
    )
  })

  it('stays a single block when there is no description', () => {
    expect(buildRoamString({ ...entry, description: '' }, { includeDescription: true, tagsFirst: false })).not.toContain('\n')
  })

  it('puts tags first, like most of my Roam entries', () => {
    expect(buildRoamString(entry, { includeDescription: false, tagsFirst: true })).toBe(
      '#bookmark #css #webDesign [CSS Grid tricks](https://example.com/grid)',
    )
  })

  it('falls back to the URL when the title is empty', () => {
    expect(buildRoamString({ ...entry, title: '', tags: [] }, { includeDescription: false, tagsFirst: false })).toBe(
      '[https://example.com/grid](https://example.com/grid)',
    )
  })
})

describe('escapeDescription', () => {
  it('puts #hashtags in code so Roam does not make pages of them', () => {
    expect(escapeDescription('Join #ukraine talks, #1 pick')).toBe('Join `#ukraine` talks, `#1` pick')
    expect(escapeDescription('C# and F# are fine')).toBe('C# and F# are fine')
  })

  it('removes Roam formatting markers and attributes', () => {
    expect(escapeDescription('Act **now** or ^^never^^ ~~later~~')).toBe('Act now or never later')
    expect(escapeDescription('Author:: Jane')).toBe('Author: : Jane')
  })

  it('keeps __dunder__ names as code, not italics', () => {
    expect(escapeDescription('Define __init__ first')).toBe('Define `__init__` first')
  })

  it('is used for the description block', () => {
    const text = buildRoamString(
      { title: 'T', url: 'https://a.b', description: 'Join #ukraine talks **now**', tags: [] },
      { includeDescription: true, tagsFirst: true },
    )
    expect(text).toBe('- [T](https://a.b)\n    - Join `#ukraine` talks now')
  })
})
