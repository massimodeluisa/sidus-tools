import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLOUDFLARE_BEACON_TOKEN,
  COOKIE_CONSENT_KEY,
  insertCloudflareBeacon,
  readCookieConsent,
  trackEvent,
  trackPageView,
  updateAnalyticsConsent,
  writeCookieConsent,
} from './gtm'

const store = new Map<string, string>()
const localStorageMock = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v)
  },
  removeItem: (k: string) => {
    store.delete(k)
  },
}

beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', localStorageMock)
  vi.stubGlobal('window', { dataLayer: undefined as unknown[] | undefined, gtag: undefined })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cookie consent storage', () => {
  it('returns null when unset', () => {
    expect(readCookieConsent()).toBeNull()
  })

  it('round-trips granted and denied', () => {
    writeCookieConsent('granted')
    expect(readCookieConsent()).toBe('granted')
    writeCookieConsent('denied')
    expect(readCookieConsent()).toBe('denied')
    expect(store.get(COOKIE_CONSENT_KEY)).toBe('denied')
  })
})

describe('Consent Mode update', () => {
  it('pushes consent update via gtag arguments', () => {
    const calls: unknown[][] = []
    window.gtag = (...args: unknown[]) => {
      calls.push(args)
    }
    window.dataLayer = []
    updateAnalyticsConsent('granted')
    expect(calls[0]?.[0]).toBe('consent')
    expect(calls[0]?.[1]).toBe('update')
    expect(calls[0]?.[2]).toMatchObject({ analytics_storage: 'granted' })
    expect(window.dataLayer?.some((row) => (row as { event?: string }).event === 'cc_consent_update')).toBe(
      true,
    )
  })
})

function stubPage(regime: 'opt-in' | 'opt-out') {
  window.dataLayer = []
  vi.stubGlobal('document', {
    title: 'Hohmann',
    documentElement: {
      getAttribute(name: string) {
        if (name === 'data-privacy-regime') return regime
        return null
      },
    },
  })
  Object.assign(window, {
    location: { href: 'https://sidus.tools/tools/hohmann', hostname: 'sidus.tools' },
  })
}

function eventNames(): string[] {
  return (window.dataLayer ?? []).flatMap((row) => {
    if (Array.isArray(row) === false && (row as { 0?: string; 1?: string })[0] === 'event') {
      return [(row as { 1: string })[1]]
    }
    if (row && typeof row === 'object' && 'event' in row) {
      return [String((row as { event: string }).event)]
    }
    return []
  })
}

describe('measurement events', () => {
  it('sends nothing for opt-in with no stored choice', () => {
    stubPage('opt-in')
    trackPageView('/tools/hohmann')
    trackEvent('tool_view', { tool_id: 'hohmann' })
    trackEvent('copy_link', { tool_id: 'hohmann' })
    trackEvent('code_export', { tool_id: 'hohmann', language: 'python' })
    trackEvent('mcp_copy', { tool_id: 'hohmann', surface: 'tool', format: 'url' })
    expect(window.dataLayer).toEqual([])
  })

  it('sends gtag events and the dataLayer object when a choice is granted', () => {
    stubPage('opt-in')
    writeCookieConsent('granted')
    trackPageView('/tools/hohmann')
    trackEvent('tool_view', { tool_id: 'hohmann' })
    const rows = window.dataLayer ?? []
    const gtagPage = rows.find(
      (row) => Array.isArray(row) === false && (row as { 0?: string })[0] === 'event',
    ) as { 0: string; 1: string; 2: { page_path: string } }
    expect(gtagPage[1]).toBe('page_view')
    expect(gtagPage[2].page_path).toBe('/tools/hohmann')
    expect(rows).toContainEqual({
      event: 'page_view',
      page_path: '/tools/hohmann',
      page_title: 'Hohmann',
      page_location: 'https://sidus.tools/tools/hohmann',
    })
    expect(rows).toContainEqual({ event: 'tool_view', tool_id: 'hohmann' })
  })

  it('sends when opt-out has no Global Privacy Control', () => {
    stubPage('opt-out')
    trackPageView('/tools/hohmann')
    trackEvent('tool_view', { tool_id: 'hohmann' })
    expect(eventNames()).toEqual(['page_view', 'page_view', 'tool_view', 'tool_view'])
  })

  it('sends copy_link, code_export, and mcp_copy only when analytics is granted', () => {
    stubPage('opt-out')
    trackEvent('copy_link', { tool_id: 'hohmann' })
    trackEvent('code_export', { tool_id: 'hohmann', language: 'python' })
    trackEvent('mcp_copy', { surface: 'home', format: 'json' })
    trackEvent('mcp_copy', { tool_id: 'hohmann', surface: 'tool', format: 'url' })
    const rows = window.dataLayer ?? []
    expect(rows).toContainEqual({ event: 'copy_link', tool_id: 'hohmann' })
    expect(rows).toContainEqual({ event: 'code_export', tool_id: 'hohmann', language: 'python' })
    expect(rows).toContainEqual({ event: 'mcp_copy', surface: 'home', format: 'json' })
    expect(rows).toContainEqual({ event: 'mcp_copy', tool_id: 'hohmann', surface: 'tool', format: 'url' })
    expect(eventNames().filter((name) => name === 'copy_link')).toHaveLength(2)
  })
})

describe('Cloudflare beacon', () => {
  function mount(regime: string, gpc = false) {
    const scripts: { attrs: Record<string, string>; src: string }[] = []
    const documentMock = {
      title: 'SIDUS',
      documentElement: {
        getAttribute(name: string) {
          if (name === 'data-privacy-regime') return regime
          if (name === 'data-gpc') return gpc ? '1' : null
          return null
        },
      },
      querySelector(selector: string) {
        if (selector !== 'script[data-sidus-cf-beacon]') return null
        return scripts.find((script) => script.attrs['data-sidus-cf-beacon'] === '1') ?? null
      },
      createElement() {
        const el = {
          type: '',
          src: '',
          attrs: {} as Record<string, string>,
          setAttribute(key: string, value: string) {
            this.attrs[key] = value
          },
        }
        return el
      },
      body: {
        appendChild(el: { attrs: Record<string, string>; src: string }) {
          scripts.push(el)
        },
      },
    }
    vi.stubGlobal('document', documentMock)
    return scripts
  }

  it('stays out until analytics is allowed, including a later Accept', () => {
    const scripts = mount('opt-in')
    Object.assign(window, { location: { hostname: 'sidus.tools', href: 'https://sidus.tools/' } })
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(0)
    writeCookieConsent('granted')
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(1)
    expect(scripts[0]?.src).toBe('https://static.cloudflareinsights.com/beacon.min.js')
    expect(scripts[0]?.attrs['data-cf-beacon']).toContain(CLOUDFLARE_BEACON_TOKEN)
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(1)
  })

  it('does not insert for Global Privacy Control without a stored grant', () => {
    const scripts = mount('opt-out', true)
    Object.assign(window, { location: { hostname: 'sidus.tools', href: 'https://sidus.tools/' } })
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(0)
  })

  it('leaves an already inserted beacon in place after Reject', () => {
    const scripts = mount('opt-out')
    Object.assign(window, { location: { hostname: 'sidus.tools', href: 'https://sidus.tools/' } })
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(1)
    writeCookieConsent('denied')
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(1)
  })

  it('skips localhost', () => {
    const scripts = mount('opt-out')
    Object.assign(window, { location: { hostname: 'localhost', href: 'http://localhost:5173/' } })
    insertCloudflareBeacon()
    expect(scripts).toHaveLength(0)
  })
})

