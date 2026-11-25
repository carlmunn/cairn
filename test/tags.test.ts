import { describe, expect, it } from 'vitest'
import roamTags from '@/data/roam-tags.json'
import type { PageData } from '@/lib/page-data'
import {
  autoTags,
  canonicalTag,
  codeLangTags,
  completeTag,
  domainTag,
  normalizeTag,
  ruleTags,
  selectionTag,
  splitTags,
  splitTyped,
  tagCandidates,
  uniqueTags,
  type KnownTags,
} from '@/lib/tags'

const known = roamTags as KnownTags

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
    selection: '',
    ...overrides,
  }
}

describe('ruleTags', () => {
  it('has no #bookmark or other default tag', () => {
    expect(ruleTags(page(), 'https://example.com/', known)).toEqual([])
  })

  it('tags the Ukraine sabotage article by topic and place', () => {
    const tags = ruleTags(
      page({
        title: "Businesses supporting Ukraine told to 'act now' to protect against Russian sabotage",
        description: 'An alert issued on Tuesday warns of an increased risk of sabotage attacks such as arson and threats to staff.',
        text: 'The UK security services said firms supplying Ukraine face threats. Security advice was issued.',
      }),
      'https://www.bbc.co.uk/news/articles/ckpdw4d0z2dwo',
      known,
    )
    expect(tags).toContain('ukraine')
    expect(tags).toContain('russia')
    expect(tags.length).toBeLessThanOrEqual(3)
  })

  it('uses my tag names, not the words on the page', () => {
    const tags = ruleTags(page({ title: 'Modern JavaScript on macOS' }), 'https://example.com/', known)
    expect(tags).toEqual(expect.arrayContaining(['js', 'mac']))
    expect(tags).not.toContain('javascript')
  })

  it('tags YouTube links #youtube, like I do', () => {
    expect(ruleTags(page({ title: 'Linux tutorial' }), 'https://www.youtube.com/watch?v=1', known)).toEqual([
      'youtube',
      'linux',
    ])
  })

  it('matches any tag I have used before', () => {
    expect(ruleTags(page({ title: 'Baking sourdough bread at home' }), 'https://example.com/', known)).toContain('bread')
    expect(ruleTags(page({ title: 'Baking sourdough bread at home' }), 'https://example.com/', {})).not.toContain('bread')
  })

  it('picks up new tags once I have used them twice', () => {
    const title = page({ title: 'Kubernetes the hard way' })
    expect(ruleTags(title, 'https://example.com/', { ...known, kubernetes: 1 })).not.toContain('kubernetes')
    expect(ruleTags(title, 'https://example.com/', { ...known, kubernetes: 2 })).toContain('kubernetes')
  })

  it('never auto-picks workflow or vague tags', () => {
    const tags = ruleTags(page({ title: 'An interesting article about web software' }), 'https://example.com/', known)
    expect(tags).not.toEqual(expect.arrayContaining(['interesting']))
    expect(tags).not.toContain('article')
    expect(tags).not.toContain('web')
  })

  it('needs more than a passing mention in the body text', () => {
    expect(ruleTags(page({ text: 'We also use docker.' }), 'https://example.com/', known)).not.toContain('docker')
    expect(ruleTags(page({ text: 'docker '.repeat(10) }), 'https://example.com/', known)).toContain('docker')
  })

  it('maps C# and .NET to my #dotnet tag', () => {
    expect(ruleTags(page({ title: 'Getting started with C# and .NET' }), 'https://example.com/', known)).toEqual(['dotnet'])
    expect(ruleTags(page({ title: 'The net result' }), 'https://example.com/', known)).not.toContain('dotnet')
  })

  it('does not match words inside other words', () => {
    expect(ruleTags(page({ title: 'Trusted gitignore templates' }), 'https://example.com/', known)).not.toContain('rust')
  })
})

describe('tagCandidates', () => {
  it('keeps weaker candidates for the suggestion chips', () => {
    const candidates = tagCandidates(
      page({ title: 'CSS grid layouts', keywords: ['layout', 'frontend tips'] }),
      'https://example.com/',
      known,
    ).map((candidate) => candidate.tag)
    expect(candidates[0]).toBe('css')
    expect(candidates).toEqual(expect.arrayContaining(['layout', 'frontendTips']))
  })
})

describe('helpers', () => {
  it('maps domains, including subdomains', () => {
    expect(domainTag('https://en.wikipedia.org/wiki/RAID')).toBe('wiki')
    expect(domainTag('https://notgithub.com/')).toBeUndefined()
  })

  it('maps code languages to my tags', () => {
    expect(codeLangTags(['javascript', 'ts', 'bash', 'plaintext', 'cs'])).toEqual(['js', 'typescript', 'shell', 'dotnet'])
  })

  it('normalises tags to my style', () => {
    expect(normalizeTag('  #Web   Design ')).toBe('webDesign')
    expect(normalizeTag('#CSS')).toBe('css')
    expect(normalizeTag('aiSkills')).toBe('aiSkills')
    expect(normalizeTag('[[c#]]')).toBe('c#')
  })

  it('dedupes case-insensitively, keeping the first spelling', () => {
    expect(uniqueTags(['notRead', 'notread', 'CSS', 'css'])).toEqual(['notRead', 'css'])
  })
})

describe('selectionTag', () => {
  it('turns one to three selected words into a tag in my format', () => {
    expect(selectionTag('Ukraine')).toBe('ukraine')
    expect(selectionTag('Web Design')).toBe('webDesign')
    expect(selectionTag('  supply   chain attack ')).toBe('supplyChainAttack')
  })

  it('cleans up punctuation, quotes and possessives', () => {
    expect(selectionTag("Ukraine's,")).toBe('ukraine')
    expect(selectionTag('“Kubernetes.”')).toBe('kubernetes')
    expect(selectionTag('(WireGuard)')).toBe('wireguard')
    expect(selectionTag('#Rust')).toBe('rust')
  })

  it('keeps meaningful symbols', () => {
    expect(selectionTag('C#')).toBe('c#')
    expect(selectionTag('C++')).toBe('c++')
    expect(selectionTag('node.js')).toBe('node.js')
    expect(selectionTag('self-hosted')).toBe('self-hosted')
  })

  it('uses my spelling for a tag I already have', () => {
    expect(selectionTag('AI skills', known)).toBe('aiSkills')
    expect(selectionTag('not read', known)).toBe('notRead')
  })

  it('ignores more than three words, nothing selected, or junk', () => {
    expect(selectionTag('one two three four')).toBeUndefined()
    expect(selectionTag('')).toBeUndefined()
    expect(selectionTag('   ')).toBeUndefined()
    expect(selectionTag('— …')).toBeUndefined()
    expect(selectionTag('a')).toBeUndefined()
    expect(selectionTag('https://example.com/page')).toBeUndefined()
  })
})

describe('completeTag', () => {
  it('offers my tags that start with what I typed, most used first', () => {
    expect(completeTag('se', known)).toEqual(expect.arrayContaining(['security']))
    expect(completeTag('se', known)[0]).toBe('security')
    expect(completeTag('not', known)).toContain('notRead')
  })

  it('skips tags already in the field and the exact word typed', () => {
    expect(completeTag('se', known, ['security'])).not.toContain('security')
    expect(completeTag('css', known)).not.toContain('css')
  })

  it('offers nothing for an empty field', () => {
    expect(completeTag('', known)).toEqual([])
    expect(completeTag('  ', known)).toEqual([])
  })
})

describe('autoTags', () => {
  it('takes the top 3 strong candidates', () => {
    const candidates = [
      { tag: 'a', score: 9 },
      { tag: 'b', score: 5 },
      { tag: 'c', score: 3 },
      { tag: 'd', score: 3 },
      { tag: 'e', score: 1 },
    ]
    expect(autoTags(candidates)).toEqual(['a', 'b', 'c'])
    expect(autoTags([{ tag: 'weak', score: 1 }])).toEqual([])
  })
})

describe('ambiguous words', () => {
  const url = 'https://www.bbc.co.uk/news/business-1'

  it("doesn't take everyday words for tech tags", () => {
    expect(ruleTags(page({ title: 'How markets react to the Apple results' }), url, known)).toEqual(['apple'])
    expect(ruleTags(page({ title: 'Old cargo ship covered in rust' }), url, known)).toEqual([])
    expect(ruleTags(page({ title: 'Map of the airport terminal' }), url, known)).toEqual([])
    expect(ruleTags(page({ title: 'Claude Monet: the water lilies' }), url, known)).toEqual([])
  })

  it('still finds them when they mean the tech', () => {
    expect(ruleTags(page({ title: 'Getting started with React hooks' }), url, known)).toContain('react')
    expect(ruleTags(page({ title: 'Why Rust is fast' }), url, known)).toContain('rust')
    expect(ruleTags(page({ title: 'Building agents with Claude Code' }), url, known)).toContain('claude')
  })
})

describe('canonicalTag', () => {
  it('uses my tag for other spellings', () => {
    expect(canonicalTag('JavaScript', known)).toBe('js')
    expect(canonicalTag('macOS', known)).toBe('mac')
    expect(canonicalTag('web design', known)).toBe('design')
    expect(canonicalTag('Ukrainian', known)).toBe('ukraine')
  })

  it('keeps tags that have no other spelling', () => {
    expect(canonicalTag('london', known)).toBe('london')
    expect(canonicalTag('#Security', known)).toBe('security')
  })

  it('applies to meta keywords', () => {
    const candidates = tagCandidates(page({ keywords: ['JavaScript'] }), 'https://example.com/', known)
    expect(candidates.map((candidate) => candidate.tag)).toContain('js')
  })
})

describe('splitTags', () => {
  it('splits on commas and on #tags separated by spaces', () => {
    expect(uniqueTags(splitTags('#css #grid'))).toEqual(['css', 'grid'])
    expect(uniqueTags(splitTags('css, #web design'))).toEqual(['css', 'webDesign'])
    expect(uniqueTags(splitTags('#[[c#]] #js'))).toEqual(['c#', 'js'])
    expect(uniqueTags(splitTags('web design'))).toEqual(['webDesign'])
  })

  it('finds the tag being typed', () => {
    expect(splitTyped('css, js, ty')).toEqual({ done: ['css', 'js'], typed: 'ty' })
    expect(splitTyped('#css #ty')).toEqual({ done: ['#css'], typed: '#ty' })
    expect(splitTyped('css, ')).toEqual({ done: ['css'], typed: '' })
  })
})
