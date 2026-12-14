import { afterEach, describe, expect, it, vi } from 'vitest'
import middleware, { config } from '../../middleware'
import { workedExampleSentence } from './worked-examples'

describe('privacy-page initial metadata', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('patches the initial HTML metadata and includes the route in the middleware matcher', async () => {
    const indexHtml = `<!doctype html>
<html lang="en">
<head>
  <title>SIDUS: Space Engineering Tools</title>
  <meta name="description" content="Home description" />
  <meta property="og:title" content="SIDUS: Space Engineering Tools" />
  <meta property="og:description" content="Home description" />
  <meta property="og:url" content="https://sidus.tools/" />
  <meta property="og:image" content="https://sidus.tools/og.png" />
  <link rel="canonical" href="https://sidus.tools/" />
</head>
<body></body>
</html>`
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(indexHtml)))

    const response = await middleware(new Request('https://sidus.tools/privacy'))

    expect(config.matcher).toContain('/privacy')
    expect(response).toBeInstanceOf(Response)
    const html = await response!.text()
    expect(html).toContain('<title>Privacy · SIDUS</title>')
    expect(html).toContain(
      'How SIDUS uses cookies, Google Analytics via Tag Manager, and Cloudflare Web Analytics. Consent, retention, and your rights.',
    )
    expect(html).toContain('<link rel="canonical" href="https://sidus.tools/privacy" />')
    expect(html).toContain('data-privacy-regime="opt-out"')
    expect(html).not.toContain('GTM-TP7284WJ')
  })
})

const INDEX_FIXTURE = `<!doctype html>
<html lang="en" data-privacy-regime="opt-out">
<head><title>Home</title></head>
<body></body>
</html>`

describe('privacy regime on the document', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const optIn = ['DE', 'FR', 'IT', 'GB', 'CH', 'IS', 'NO', 'LI']
  const optOut = ['US', 'JP', 'BR']

  it('sets opt-in for the EEA, the UK, and Switzerland without writing the country', async () => {
    for (const country of optIn) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(INDEX_FIXTURE)))
      const response = await middleware(
        new Request('https://sidus.tools/', { headers: { 'x-vercel-ip-country': country } }),
      )
      const html = await response!.text()
      expect(html).toContain('data-privacy-regime="opt-in"')
      expect(html).not.toContain(country)
      expect(html).not.toContain('x-vercel-ip-country')
    }
  })

  it('sets opt-out for the US, Japan, Brazil, and a missing header', async () => {
    for (const country of optOut) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(INDEX_FIXTURE)))
      const response = await middleware(
        new Request('https://sidus.tools/', { headers: { 'x-vercel-ip-country': country } }),
      )
      const html = await response!.text()
      expect(html).toContain('data-privacy-regime="opt-out"')
      expect(html).not.toContain(`data-privacy-regime="opt-in"`)
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(INDEX_FIXTURE)))
    const missing = await middleware(new Request('https://sidus.tools/'))
    expect(await missing!.text()).toContain('data-privacy-regime="opt-out"')
  })

  it('stamps /home-alt for an opt-in country and a missing header', async () => {
    expect(config.matcher).toContain('/home-alt')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(INDEX_FIXTURE)))
    const optIn = await middleware(
      new Request('https://sidus.tools/home-alt', { headers: { 'x-vercel-ip-country': 'DE' } }),
    )
    const optInHtml = await optIn!.text()
    expect(optInHtml).toContain('data-privacy-regime="opt-in"')
    expect(optInHtml).not.toContain('DE')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(INDEX_FIXTURE)))
    const missing = await middleware(new Request('https://sidus.tools/home-alt'))
    expect(await missing!.text()).toContain('data-privacy-regime="opt-out"')
  })

  it('copies Sec-GPC onto the document', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(INDEX_FIXTURE)))
    const response = await middleware(
      new Request('https://sidus.tools/', { headers: { 'sec-gpc': '1' } }),
    )
    expect(await response!.text()).toContain('data-gpc="1"')
  })
})

describe('tool crawler shell', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('prints the same Hohmann sentence and omits GTM and the beacon', async () => {
    const response = await middleware(
      new Request('https://sidus.tools/tools/hohmann', {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
      }),
    )
    const html = await response!.text()
    const sentence = workedExampleSentence('hohmann')
    expect(sentence).toBeTruthy()
    expect(html).toContain(sentence)
    expect(html).toContain('data-worked-example="hohmann"')
    expect(html).toContain('"dateModified":"2026-12-14"')
    expect(html).not.toContain('GTM-TP7284WJ')
    expect(html).not.toContain('cloudflareinsights.com')
    expect(html).not.toContain('4d2c123952df439589d41f21f771a23a')
  })
})

