import { describe, expect, it } from 'vitest'
import { cleanUrl } from '@/lib/clean-url'

describe('cleanUrl', () => {
  it('removes utm parameters and keeps the rest in order', () => {
    const result = cleanUrl('https://example.com/post?id=7&utm_source=x&utm_medium=email&page=2')
    expect(result.url).toBe('https://example.com/post?id=7&page=2')
    expect(result.removed).toEqual(['utm_source', 'utm_medium'])
  })

  it('removes click ids and drops the empty query string', () => {
    expect(cleanUrl('https://example.com/a?fbclid=abc&gclid=def').url).toBe('https://example.com/a')
  })

  it('leaves clean URLs exactly as they were', () => {
    const url = 'https://example.com/search?q=a+b&sort=new'
    expect(cleanUrl(url)).toEqual({ url, removed: [] })
  })

  it('keeps the YouTube video id and timestamp but drops the share id', () => {
    expect(cleanUrl('https://www.youtube.com/watch?v=abc123&t=42s&si=XYZ&pp=foo').url).toBe(
      'https://www.youtube.com/watch?v=abc123&t=42s',
    )
    expect(cleanUrl('https://youtu.be/abc123?si=XYZ').url).toBe('https://youtu.be/abc123')
  })

  it('only treats si as tracking on sites that use it that way', () => {
    expect(cleanUrl('https://example.com/?si=1').url).toBe('https://example.com/?si=1')
  })

  it('removes ref (?ref=sidebar) but keeps it on code hosts, where it names a branch', () => {
    expect(cleanUrl('https://blog.example.com/post?id=3&ref=sidebar').url).toBe('https://blog.example.com/post?id=3')
    expect(cleanUrl('https://github.com/o/r/blob/x.md?ref=main').url).toBe('https://github.com/o/r/blob/x.md?ref=main')
    expect(cleanUrl('https://gitlab.com/o/r/-/tree/x?ref=v1').url).toBe('https://gitlab.com/o/r/-/tree/x?ref=v1')
  })

  it('removes text fragments but keeps normal anchors', () => {
    expect(cleanUrl('https://example.com/doc#:~:text=hello').url).toBe('https://example.com/doc')
    expect(cleanUrl('https://example.com/doc#intro:~:text=hello').url).toBe('https://example.com/doc#intro')
    expect(cleanUrl('https://example.com/doc#intro').url).toBe('https://example.com/doc#intro')
  })

  it('strips Amazon ref paths and tracking params', () => {
    expect(cleanUrl('https://www.amazon.co.uk/dp/B000123/ref=sr_1_1?pd_rd_w=abc&tag=xyz').url).toBe(
      'https://www.amazon.co.uk/dp/B000123',
    )
  })

  it('is case-insensitive for parameter names', () => {
    expect(cleanUrl('https://example.com/?UTM_Source=x&a=1').url).toBe('https://example.com/?a=1')
  })

  it('removes the BBC analytics parameters', () => {
    expect(
      cleanUrl('https://www.bbc.co.uk/news/articles/x?at_medium=RSS&at_campaign=rss&at_link_origin=a&at_custom1=b').url,
    ).toBe('https://www.bbc.co.uk/news/articles/x')
  })

  it('leaves the encoding of the parameters it keeps alone', () => {
    expect(cleanUrl('https://example.com/s?q=a%20b&utm_source=x&list=1,2&name=caf%C3%A9&plus=a+b').url).toBe(
      'https://example.com/s?q=a%20b&list=1,2&name=caf%C3%A9&plus=a+b',
    )
  })

  it('removes repeated tracking params and reports each name once', () => {
    expect(cleanUrl('https://example.com/?utm_source=a&id=1&utm_source=b')).toEqual({
      url: 'https://example.com/?id=1',
      removed: ['utm_source'],
    })
  })

  it('ignores non-web URLs and garbage', () => {
    expect(cleanUrl('chrome://extensions/').url).toBe('chrome://extensions/')
    expect(cleanUrl('not a url').url).toBe('not a url')
  })
})

describe('more sites', () => {
  it('cleans any Amazon site', () => {
    expect(cleanUrl('https://www.amazon.ca/dp/B01/ref=sr_1?tag=x&ref_=y').url).toBe('https://www.amazon.ca/dp/B01')
    expect(cleanUrl('https://www.amazon.co.jp/dp/B02?th=1&psc=1&ref_=z').url).toBe('https://www.amazon.co.jp/dp/B02?th=1&psc=1')
  })

  it('removes Medium, Reddit, Facebook and Google tracking', () => {
    expect(cleanUrl('https://medium.com/p/abc?source=rss----1').url).toBe('https://medium.com/p/abc')
    expect(cleanUrl('https://www.reddit.com/r/x/comments/1/t/?share_id=ab&rdt=123').url).toBe('https://www.reddit.com/r/x/comments/1/t/')
    expect(cleanUrl('https://www.facebook.com/p/1?mibextid=xyz&__cft__[0]=a&__tn__=R').url).toBe('https://www.facebook.com/p/1')
    expect(cleanUrl('https://www.google.co.uk/search?q=roam&sca_esv=1&ei=x&ved=y&oq=roam&sourceid=chrome&ie=UTF-8').url).toBe(
      'https://www.google.co.uk/search?q=roam',
    )
  })

  it('leaves the same names alone on other sites', () => {
    expect(cleanUrl('https://example.com/a?source=x&sa=1&tag=y').url).toBe('https://example.com/a?source=x&sa=1&tag=y')
  })
})
