import { describe, expect, it } from 'vitest'
import type { PageData } from '@/lib/page-data'
import { codeLangTags, domainTags, normalizeTag, ruleTags } from '@/lib/tags'
import { parseTags } from '@/lib/ai-tags'
import { pickTitle, stripSiteSuffix } from '@/lib/title'

function page(overrides: Partial<PageData> = {}): PageData {
  return {
    url: 'https://example.com/',
    canonical: '',
    title: '',
    documentTitle: '',
    description: '',
    siteName: '',
    keywords: [],
    headings: [],
    codeLangs: [],
    text: '',
    lang: 'en',
    ...overrides,
  }
}

describe('ruleTags', () => {
  it('always starts with the default tag', () => {
    expect(ruleTags(page(), 'https://example.com/')[0]).toBe('bookmark')
  })

  it('tags from the title, code blocks and domain', () => {
    const tags = ruleTags(
      page({ title: 'Speed up Postgres queries in Rails', codeLangs: ['ruby', 'sql'] }),
      'https://github.com/someone/repo',
    )
    expect(tags).toEqual(expect.arrayContaining(['bookmark', 'github', 'ruby', 'sql', 'postgres', 'rails']))
    expect(tags.length).toBeLessThanOrEqual(6)
  })

  it('needs more than a passing mention in the body text', () => {
    expect(ruleTags(page({ text: 'We also use docker.' }), 'https://example.com/')).not.toContain('docker')
    expect(ruleTags(page({ text: 'docker '.repeat(10) }), 'https://example.com/')).toContain('docker')
  })

  it('matches symbols like C# and .NET as whole words', () => {
    const tags = ruleTags(page({ title: 'Getting started with C# and .NET on Azure' }), 'https://example.com/')
    expect(tags).toEqual(expect.arrayContaining(['csharp', 'dotnet', 'azure']))
    expect(ruleTags(page({ title: 'The net result' }), 'https://example.com/')).not.toContain('dotnet')
  })

  it('does not match words inside other words', () => {
    expect(ruleTags(page({ title: 'Trusted gitignore templates' }), 'https://example.com/')).not.toContain('rust')
  })
})

describe('helpers', () => {
  it('maps domains, including subdomains', () => {
    expect(domainTags('https://en.wikipedia.org/wiki/RAID')).toEqual(['wikipedia'])
    expect(domainTags('https://notgithub.com/')).toEqual([])
  })

  it('normalises code language names', () => {
    expect(codeLangTags(['js', 'ts', 'bash', 'plaintext'])).toEqual(['javascript', 'typescript', 'shell'])
  })

  it('normalises tags', () => {
    expect(normalizeTag('  #Web   Design ')).toBe('web design')
  })
})

describe('parseTags (AI replies)', () => {
  it('handles the usual reply shapes', () => {
    expect(parseTags('css, web design, Layout')).toEqual(['css', 'web design', 'layout'])
    expect(parseTags('#css #grid')).toEqual(['css', 'grid'])
    expect(parseTags('- css\n- grid\n- layouts.')).toEqual(['css', 'grid', 'layouts'])
    expect(parseTags('Tags: rust, wasm')).toEqual(['rust', 'wasm'])
  })

  it('drops sentences and caps the count', () => {
    expect(parseTags('here are some tags that might fit this page, css')).toEqual(['css'])
    expect(parseTags('a1, b2, c3, d4, e5, f6, g7')).toHaveLength(5)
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

  it('prefers the metadata title, then the document title', () => {
    expect(pickTitle('OG title', 'Doc title | Site', 'Site', 'https://site.com/')).toBe('OG title')
    expect(pickTitle('', 'Doc title | Site', 'Site', 'https://site.com/')).toBe('Doc title')
  })
})
