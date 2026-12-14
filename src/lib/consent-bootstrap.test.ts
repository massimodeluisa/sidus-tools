import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

type ConsentCall = {
  analytics_storage: string
  ad_storage: string
  ad_user_data: string
  ad_personalization: string
  functionality_storage: string
  personalization_storage: string
}

function bootstrapScript(): string {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const match = html.match(/<script id="sidus-consent-bootstrap">([\s\S]*?)<\/script>/)
  if (!match?.[1]) throw new Error('consent bootstrap script missing')
  return match[1]
}

function runBootstrap(input: {
  regime: 'opt-in' | 'opt-out'
  stored?: 'granted' | 'denied'
  gpc?: boolean
}): ConsentCall {
  const store = new Map<string, string>()
  if (input.stored) store.set('sidus.cookie-consent', input.stored)
  const sandbox: Record<string, unknown> = {
    document: {
      documentElement: {
        getAttribute(name: string) {
          if (name === 'data-privacy-regime') return input.regime
          if (name === 'data-gpc') return input.gpc ? '1' : null
          return null
        },
      },
    },
    navigator: { globalPrivacyControl: input.gpc === true },
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
    },
  }
  sandbox.window = sandbox
  runInNewContext(bootstrapScript(), sandbox)
  const layer = sandbox.dataLayer as ArrayLike<unknown>[]
  const consent = Array.from(layer).find((row) => Array.from(row)[0] === 'consent')
  if (!consent) throw new Error('consent default was not set')
  return Array.from(consent)[2] as ConsentCall
}

describe('consent bootstrap before GTM', () => {
  const script = bootstrapScript()

  it('runs before the Tag Manager snippet', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html.indexOf('id="sidus-consent-bootstrap"')).toBeLessThan(
      html.indexOf('googletagmanager.com/gtm.js'),
    )
    expect(script).toContain('sidus.cookie-consent')
  })

  it('denies analytics for opt-in with no choice and grants it for opt-out', () => {
    expect(runBootstrap({ regime: 'opt-in' }).analytics_storage).toBe('denied')
    expect(runBootstrap({ regime: 'opt-out' }).analytics_storage).toBe('granted')
  })

  it('lets a stored choice win over region and Global Privacy Control', () => {
    expect(runBootstrap({ regime: 'opt-in', stored: 'granted', gpc: true }).analytics_storage).toBe(
      'granted',
    )
    expect(runBootstrap({ regime: 'opt-out', stored: 'denied' }).analytics_storage).toBe('denied')
    expect(runBootstrap({ regime: 'opt-out', gpc: true }).analytics_storage).toBe('denied')
  })

  it('keeps advertising, functionality, and personalization storage denied', () => {
    const call = runBootstrap({ regime: 'opt-out', stored: 'granted' })
    expect(call.ad_storage).toBe('denied')
    expect(call.ad_user_data).toBe('denied')
    expect(call.ad_personalization).toBe('denied')
    expect(call.functionality_storage).toBe('denied')
    expect(call.personalization_storage).toBe('denied')
  })
})
