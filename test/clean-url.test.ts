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

  it('ignores non-web URLs and garbage', () => {
    expect(cleanUrl('chrome://extensions/').url).toBe('chrome://extensions/')
    expect(cleanUrl('not a url').url).toBe('not a url')
  })
})
