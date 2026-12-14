/**
 * Google Tag Manager + Consent Mode v2 helpers.
 * Defaults are set inline in index.html before gtm.js (required).
 */
import { resolveAnalyticsStorage, type PrivacyRegime } from './privacy-regime'

export const GTM_ID = 'GTM-TP7284WJ'
export const COOKIE_CONSENT_KEY = 'sidus.cookie-consent'
export const COOKIE_CONSENT_REOPEN = 'sidus-open-cookie-consent'
/** Cloudflare Web Analytics token already published in index.html. Do not rotate it here. */
export const CLOUDFLARE_BEACON_TOKEN = '4d2c123952df439589d41f21f771a23a'
const CLOUDFLARE_BEACON_ATTR = 'data-sidus-cf-beacon'

export type TCookieConsent = 'granted' | 'denied'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
  interface Navigator {
    globalPrivacyControl?: boolean
  }
}

/** Canonical gtag(): Consent Mode reads the arguments object, not a plain push. */
export function gtag(..._args: unknown[]): void {
  window.dataLayer = window.dataLayer ?? []
  window.dataLayer.push(arguments as unknown as Record<string, unknown>)
}

export function readPrivacyRegime(): PrivacyRegime {
  if (typeof document === 'undefined') return 'opt-out'
  return document.documentElement.getAttribute('data-privacy-regime') === 'opt-in' ? 'opt-in' : 'opt-out'
}

/** Header signal is copied onto the document; the browser signal is read here too. */
export function readGlobalPrivacyControl(): boolean {
  if (typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true) return true
  if (typeof document === 'undefined') return false
  return document.documentElement.getAttribute('data-gpc') === '1'
}

export function analyticsStorageNow(): TCookieConsent {
  return resolveAnalyticsStorage({
    regime: readPrivacyRegime(),
    stored: readCookieConsent(),
    globalPrivacyControl: readGlobalPrivacyControl(),
  })
}

/**
 * Insert the beacon once, and only when analytics is allowed.
 * A later Reject cannot unsend a hit that already left the page.
 */
export function insertCloudflareBeacon(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const host = window.location?.hostname
  if (host === 'localhost' || host === '127.0.0.1') return
  if (analyticsStorageNow() !== 'granted') return
  if (document.querySelector(`script[${CLOUDFLARE_BEACON_ATTR}]`)) return
  const script = document.createElement('script')
  script.type = 'module'
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  script.setAttribute('data-cf-beacon', `{"token": "${CLOUDFLARE_BEACON_TOKEN}"}`)
  script.setAttribute(CLOUDFLARE_BEACON_ATTR, '1')
  document.body?.appendChild(script)
}

export function readCookieConsent(): TCookieConsent | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY)
    if (raw === 'granted' || raw === 'denied') return raw
  } catch {
    /* private mode */
  }
  return null
}

export function writeCookieConsent(choice: TCookieConsent): void {
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, choice)
  } catch {
    /* ignore */
  }
}

export function updateAnalyticsConsent(choice: TCookieConsent): void {
  const fn = window.gtag ?? gtag
  fn('consent', 'update', {
    analytics_storage: choice,
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  })
  window.dataLayer = window.dataLayer ?? []
  window.dataLayer.push({
    event: 'cc_consent_update',
    cc_analytics: choice === 'granted',
  })
}

function pageContext(path: string): Record<string, unknown> {
  return {
    page_path: path,
    page_title: typeof document === 'undefined' ? '' : document.title,
    page_location: typeof window === 'undefined' ? '' : (window.location?.href ?? ''),
  }
}

/** No gtag call and no dataLayer push unless analytics storage is granted. */
function analyticsGranted(): boolean {
  return analyticsStorageNow() === 'granted'
}

/** SPA page view for GA4 via the existing gtag helper and the dataLayer object. */
export function trackPageView(path: string): void {
  if (!analyticsGranted()) return
  const params = pageContext(path)
  gtag('event', 'page_view', params)
  window.dataLayer = window.dataLayer ?? []
  window.dataLayer.push({ event: 'page_view', ...params })
}

export function trackEvent(event: string, payload: Record<string, unknown> = {}): void {
  if (!analyticsGranted()) return
  gtag('event', event, payload)
  window.dataLayer = window.dataLayer ?? []
  window.dataLayer.push({ event, ...payload })
}

export function openCookiePreferences(): void {
  window.dispatchEvent(new Event(COOKIE_CONSENT_REOPEN))
}
