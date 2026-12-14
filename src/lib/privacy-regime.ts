/** Opt-in countries: EU-27, the rest of the EEA, the UK (GB), and Switzerland. */
export const OPT_IN_COUNTRY_CODES = [
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  'IS',
  'LI',
  'NO',
  'GB',
  'CH',
] as const

const OPT_IN = new Set<string>(OPT_IN_COUNTRY_CODES)

export type PrivacyRegime = 'opt-in' | 'opt-out'
export type StoredAnalyticsChoice = 'granted' | 'denied' | null

/**
 * A missing or blank country is opt-out. The country code is not returned,
 * so callers can set the regime without writing the code into HTML.
 */
export function privacyRegimeForCountry(country: string | null | undefined): PrivacyRegime {
  const code = country?.trim().toUpperCase() ?? ''
  if (!code) return 'opt-out'
  return OPT_IN.has(code) ? 'opt-in' : 'opt-out'
}

/**
 * Stored choice wins over region and over Global Privacy Control.
 * With no stored choice, Global Privacy Control denies analytics.
 * Otherwise opt-out grants analytics and opt-in denies it.
 */
export function resolveAnalyticsStorage(input: {
  regime: PrivacyRegime
  stored: StoredAnalyticsChoice
  globalPrivacyControl: boolean
}): 'granted' | 'denied' {
  if (input.stored === 'granted' || input.stored === 'denied') return input.stored
  if (input.globalPrivacyControl) return 'denied'
  return input.regime === 'opt-out' ? 'granted' : 'denied'
}

/** Stamp the regime (and optional GPC flag) onto an HTML document. Never writes a country code. */
export function applyPrivacyDocumentMarks(
  html: string,
  regime: PrivacyRegime,
  globalPrivacyControl: boolean,
): string {
  let out = html.replace(/\sdata-gpc="[^"]*"/g, '')
  if (/data-privacy-regime="[^"]*"/.test(out)) {
    out = out.replace(/data-privacy-regime="[^"]*"/, `data-privacy-regime="${regime}"`)
  } else {
    out = out.replace(/<html\b/i, `<html data-privacy-regime="${regime}"`)
  }
  if (globalPrivacyControl) {
    out = out.replace(/<html\b/i, '<html data-gpc="1"')
  }
  return out
}
