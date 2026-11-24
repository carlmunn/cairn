import { describe, expect, it } from 'vitest'
import { buildRoamString, escapeLinkText, escapeLinkUrl, shortenDescription, toRoamTag } from '@/lib/roam'

describe('toRoamTag', () => {
  it('uses #tag for single words and #[[tag]] for anything else', () => {
    expect(toRoamTag('css')).toBe('#css')
    expect(toRoamTag('self-hosted')).toBe('#self-hosted')
    expect(toRoamTag('web design')).toBe('#[[web design]]')
    expect(toRoamTag('c#')).toBe('#[[c#]]')
  })

  it('normalises input that already looks like a tag', () => {
    expect(toRoamTag('#CSS')).toBe('#css')
    expect(toRoamTag('[[Web Design]]')).toBe('#[[web design]]')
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
    expect(buildRoamString(entry, { includeDescription: false })).toBe(
      '[CSS Grid tricks](https://example.com/grid) #bookmark #css #[[web design]]',
    )
  })

  it('puts the description in a child block', () => {
    expect(buildRoamString(entry, { includeDescription: true })).toBe(
      '- [CSS Grid tricks](https://example.com/grid) #bookmark #css #[[web design]]\n    - Ten layouts in one line of CSS.',
    )
  })

  it('stays a single block when there is no description', () => {
    expect(buildRoamString({ ...entry, description: '' }, { includeDescription: true })).not.toContain('\n')
  })

  it('falls back to the URL when the title is empty', () => {
    expect(buildRoamString({ ...entry, title: '', tags: [] }, { includeDescription: false })).toBe(
      '[https://example.com/grid](https://example.com/grid)',
    )
  })
})
