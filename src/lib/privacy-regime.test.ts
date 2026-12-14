import { describe, expect, it } from 'vitest'
import {
  OPT_IN_COUNTRY_CODES,
  applyPrivacyDocumentMarks,
  privacyRegimeForCountry,
  resolveAnalyticsStorage,
} from './privacy-regime'

const OPT_IN_SAMPLE = ['DE', 'FR', 'IT', 'GB', 'CH', 'IS', 'NO', 'LI'] as const

describe('privacy regime', () => {
  it('lists the EU, the rest of the EEA, the UK, and Switzerland', () => {
    expect(OPT_IN_COUNTRY_CODES).toHaveLength(32)
    expect(OPT_IN_COUNTRY_CODES).toContain('GR')
    expect(OPT_IN_COUNTRY_CODES).toContain('GB')
    expect(OPT_IN_COUNTRY_CODES).not.toContain('UK')
    expect(OPT_IN_COUNTRY_CODES).not.toContain('EL')
  })

  it('treats the named opt-in countries as opt-in and everyone else as opt-out', () => {
    for (const code of OPT_IN_SAMPLE) {
      expect(privacyRegimeForCountry(code)).toBe('opt-in')
      expect(privacyRegimeForCountry(code.toLowerCase())).toBe('opt-in')
    }
    for (const code of ['US', 'JP', 'BR', '', '   ']) {
      expect(privacyRegimeForCountry(code)).toBe('opt-out')
    }
    expect(privacyRegimeForCountry(null)).toBe('opt-out')
    expect(privacyRegimeForCountry(undefined)).toBe('opt-out')
  })

  it('lets a stored choice win over region and Global Privacy Control', () => {
    expect(
      resolveAnalyticsStorage({ regime: 'opt-in', stored: 'granted', globalPrivacyControl: true }),
    ).toBe('granted')
    expect(
      resolveAnalyticsStorage({ regime: 'opt-out', stored: 'denied', globalPrivacyControl: false }),
    ).toBe('denied')
    expect(
      resolveAnalyticsStorage({ regime: 'opt-out', stored: null, globalPrivacyControl: true }),
    ).toBe('denied')
    expect(
      resolveAnalyticsStorage({ regime: 'opt-out', stored: null, globalPrivacyControl: false }),
    ).toBe('granted')
    expect(
      resolveAnalyticsStorage({ regime: 'opt-in', stored: null, globalPrivacyControl: false }),
    ).toBe('denied')
  })

  it('writes the regime onto the document and never the country code', () => {
    const html = '<html lang="en" data-privacy-regime="opt-out"><head></head></html>'
    const marked = applyPrivacyDocumentMarks(html, 'opt-in', true)
    expect(marked).toContain('data-privacy-regime="opt-in"')
    expect(marked).toContain('data-gpc="1"')
    expect(marked).not.toContain('DE')
    expect(marked).not.toContain('data-privacy-country')
  })
})
