// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { addTitleMarker, removeTitleMarker } from '@/lib/tab-marker'

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('title marker', () => {
  afterEach(() => removeTitleMarker())

  it('puts the marker in front of the title and takes it off again', () => {
    document.title = 'Some page'
    addTitleMarker('✨')
    expect(document.title).toBe('✨ Some page')
    removeTitleMarker()
    expect(document.title).toBe('Some page')
  })

  it('swaps the marker rather than stacking two', () => {
    document.title = 'Some page'
    addTitleMarker('⚠️')
    addTitleMarker('✨')
    expect(document.title).toBe('✨ Some page')
  })

  it('puts the marker back when the site rewrites its title', async () => {
    document.title = 'Inbox'
    addTitleMarker('✨')
    document.title = '(3) Inbox'
    await settle()
    expect(document.title).toBe('✨ (3) Inbox')
  })
})
