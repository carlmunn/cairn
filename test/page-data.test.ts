// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { getPageData } from '@/lib/page-data'

describe('getPageData', () => {
  beforeEach(() => {
    document.head.innerHTML = `
      <title>Grid tricks | CSS Weekly</title>
      <meta name="description" content="  Ten   layouts in one line.  ">
      <meta property="og:title" content="Ten modern layouts">
      <meta property="og:site_name" content="CSS Weekly">
      <meta name="keywords" content="css, grid, layout">
      <link rel="canonical" href="https://example.com/grid">
    `
    document.body.innerHTML = `
      <nav>Menu</nav>
      <article>
        <h1>Ten modern layouts</h1>
        <h2>Pancake stack</h2>
        <pre class="language-css"><code>body { display: grid }</code></pre>
        <p>Some text about grid.</p>
      </article>
    `
  })

  it('reads title, description and site name from metadata', () => {
    const data = getPageData()
    expect(data.title).toBe('Ten modern layouts')
    expect(data.documentTitle).toBe('Grid tricks | CSS Weekly')
    expect(data.description).toBe('Ten layouts in one line.')
    expect(data.siteName).toBe('CSS Weekly')
  })

  it('collects keywords, headings and code languages', () => {
    const data = getPageData()
    expect(data.keywords).toEqual(['css', 'grid', 'layout'])
    expect(data.headings).toEqual(['Ten modern layouts', 'Pancake stack'])
    expect(data.codeLangs).toEqual(['css'])
  })

  it('takes the main text from the article, not the whole page', () => {
    const data = getPageData()
    expect(data.text).toContain('Some text about grid.')
    expect(data.text).not.toContain('Menu')
  })

  it('reads the text selected on the page', () => {
    const heading = document.querySelector('h2')
    if (!heading) throw new Error('no h2')
    const range = document.createRange()
    range.selectNodeContents(heading)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    expect(getPageData().selection).toBe('Pancake stack')
    window.getSelection()?.removeAllRanges()
    expect(getPageData().selection).toBe('')
  })

  it('falls back to the document title without og:title', () => {
    document.head.querySelector('meta[property="og:title"]')?.remove()
    expect(getPageData().title).toBe('Grid tricks | CSS Weekly')
  })

  it('uses <main> on pages with many articles, like a news front page', () => {
    document.body.innerHTML = `
      <nav>Menu</nav>
      <main><article><p>First story</p></article><article><p>Second story</p></article></main>
    `
    const data = getPageData()
    expect(data.text).toContain('First story')
    expect(data.text).toContain('Second story')
  })

  it('reads text selected in a text box, but not in a password field', () => {
    document.body.innerHTML = `<textarea>notes about Web Design here</textarea><input type="password" value="secret words">`
    const box = document.querySelector('textarea')
    const password = document.querySelector('input')
    if (!box || !password) throw new Error('missing fields')
    window.getSelection()?.removeAllRanges()

    box.focus()
    box.setSelectionRange(12, 22)
    expect(getPageData().selection).toBe('Web Design')

    password.focus()
    password.setSelectionRange(0, 6)
    expect(getPageData().selection).toBe('')
  })

  describe('stale <head> after moving page without a reload (YouTube)', () => {
    const setUrl = (url: string): void => (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url)
    const youtubeHead = (videoId: string, title: string): void => {
      document.head.innerHTML = `
        <title>${title} - YouTube</title>
        <meta property="og:title" content="Elon just got hacked">
        <meta property="og:url" content="https://www.youtube.com/watch?v=OLD">
        <meta name="description" content="About the hack">
        <meta name="keywords" content="meidastouch, politics, usa">
        <meta property="og:site_name" content="YouTube">
        <link rel="canonical" href="https://www.youtube.com/watch?v=${videoId}">
      `
    }

    it('ignores og:title, description and keywords for another video', () => {
      setUrl('https://www.youtube.com/watch?v=NEW&t=42')
      youtubeHead('NEW', 'Compression and intelligence')
      const data = getPageData()
      expect(data.staleHead).toBe(true)
      expect(data.title).toBe('Compression and intelligence - YouTube')
      expect(data.description).toBe('')
      expect(data.keywords).toEqual([])
      expect(data.siteName).toBe('YouTube')
    })

    it('uses them on the video the page was loaded with', () => {
      setUrl('https://www.youtube.com/watch?v=OLD&list=abc')
      youtubeHead('OLD', 'Elon just got hacked')
      const data = getPageData()
      expect(data.staleHead).toBe(false)
      expect(data.title).toBe('Elon just got hacked')
      expect(data.keywords).toEqual(['meidastouch', 'politics', 'usa'])
    })

    it("trusts another site's canonical (syndicated articles)", () => {
      setUrl('https://news.example.com/story/1')
      document.head.innerHTML = `
        <title>Story</title>
        <meta property="og:title" content="The story">
        <link rel="canonical" href="https://original.example.org/2026/story">
      `
      expect(getPageData()).toMatchObject({ staleHead: false, title: 'The story' })
    })

    it('treats a trailing slash or www. as the same page', () => {
      setUrl('https://example.com/post')
      document.head.innerHTML = `
        <meta property="og:title" content="The post">
        <meta property="og:url" content="https://www.example.com/post/">
      `
      expect(getPageData()).toMatchObject({ staleHead: false, title: 'The post' })
    })
  })
})
