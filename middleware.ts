/**
 * Edge middleware: OG meta + crawler HTML strategy.
 *
 * - AI / search crawlers (GPTBot, ClaudeBot, Perplexity, Googlebot, …): full SPA
 *   `index.html` with patched OG/canonical so they see JSON-LD + rich SSR body
 *   (isready.ai / non-JS extractors). Thin shells fail content-depth checks.
 * - Social unfurlers (Facebook, Twitter, Slack, Discord, …): lightweight HTML
 *   with absolute OG + optional tool preview image (fast TTFB for cards).
 * - Everyone else on app routes: same SPA patch so browser-like scrapers still
 *   get host-correct og:image.
 *
 * Local Vite dev does not run this file.
 * Returning void continues to the static SPA (Vercel middleware).
 */

import { getTool } from './src/data/tools'
import { resolveSources } from './src/data/sources'
import { toolOgMeta } from './src/lib/og/catalog'
import { SITE_ORIGIN } from './src/lib/og/types'
import { buildOgImageUrl } from './src/lib/og/url'
import { applyPrivacyDocumentMarks, privacyRegimeForCountry, type PrivacyRegime } from './src/lib/privacy-regime'
import { WORKED_EXAMPLE_DATE, workedExampleSentence } from './src/lib/worked-examples'

/** Pure social / unfurl agents — prefer a small HTML card, not the full SPA body. */
const SOCIAL_RE =
  /facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Discordbot|Slackbot|SkypeUriPreview|vkShare|redditbot|Embedly|Quora Link Preview|Showyoubot|outbrain|pinterest|flipboard|tumblr|bitlybot|meta-externalagent|opengraph|OpenGraph|iframely|metatags\.io|metainspector|unfurl|preview\.card|linkexpander|embedly|nuzzel|scoop\.it|Valve/i

/**
 * Any bot/crawler (AI + search + social). Social is handled first via SOCIAL_RE;
 * remaining matches get the full SPA document.
 */
const BOT_RE =
  /bot|crawl|spider|slurp|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Discordbot|Slackbot|SkypeUriPreview|vkShare|W3C_Validator|redditbot|Embedly|Quora Link Preview|Showyoubot|outbrain|pinterest|flipboard|tumblr|bitlybot|Applebot|Google-InspectionTool|GPTBot|ChatGPT|ClaudeBot|anthropic|Perplexity|Bytespider|OAI-SearchBot|meta-externalagent|opengraph|OpenGraph|iframely|metatags\.io|metainspector|unfurl|preview\.card|linkexpander|embedly|nuzzel|scoop\.it|baiduspider|yandex|duckduckbot|bingpreview|rogerbot|Valve|isready/i

/** Site “content revised” signal for Last-Modified (ISO date, midnight UTC). */
const CONTENT_REVISED = '2026-12-14T00:00:00.000Z'

function isSocial(ua: string): boolean {
  return SOCIAL_RE.test(ua)
}

function isBot(ua: string): boolean {
  return BOT_RE.test(ua)
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeAttr(s: string): string {
  return escapeHtml(s)
}

function botHtml(opts: {
  title: string
  description: string
  url: string
  image: string
  bodyHtml: string
  jsonLd?: string
}): string {
  const { title, description, url, image, bodyHtml, jsonLd } = opts
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}"/>
  <meta name="author" content="Massimo De Luisa"/>
  <link rel="canonical" href="${escapeHtml(url)}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:site_name" content="SIDUS"/>
  <meta property="og:title" content="${escapeHtml(title)}"/>
  <meta property="og:description" content="${escapeHtml(description)}"/>
  <meta property="og:url" content="${escapeHtml(url)}"/>
  <meta property="og:image" content="${escapeHtml(image)}"/>
  <meta property="og:image:secure_url" content="${escapeHtml(image)}"/>
  <meta property="og:image:width" content="1200"/>
  <meta property="og:image:height" content="630"/>
  <meta property="og:image:type" content="image/png"/>
  <meta property="og:image:alt" content="${escapeHtml(title)}"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="${escapeHtml(title)}"/>
  <meta name="twitter:description" content="${escapeHtml(description)}"/>
  <meta name="twitter:image" content="${escapeHtml(image)}"/>
  ${jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : ''}
</head>
<body style="font-family:system-ui,sans-serif;background:#050505;color:#e8e8e8;max-width:42rem;margin:2rem auto;padding:0 1rem;line-height:1.55">
${bodyHtml}
<p><a href="${escapeHtml(url)}" style="color:#c4c8ce">Open interactive tool</a> · <a href="${SITE_ORIGIN}/" style="color:#c4c8ce">SIDUS</a></p>
</body>
</html>`
}

type OgCtx = {
  title: string
  description: string
  canonical: string
  image: string
}

function resolveOgCtx(requestUrl: URL): OgCtx {
  const origin = `${requestUrl.protocol}//${requestUrl.host}`
  const absolute = requestUrl.toString().split('#')[0]
  const image = buildOgImageUrl(requestUrl.pathname, requestUrl.searchParams, origin)

  let title = 'SIDUS: Space Engineering Tools'
  let description =
    'Open-source pure-SI space engineering calculators for orbits, propulsion, satellites, launch, RF, and crew ECLSS.'

  if (requestUrl.pathname === '/tools') {
    title = 'Tools · SIDUS'
    description = 'Catalog of pure-SI space engineering calculators.'
  } else if (requestUrl.pathname === '/resources') {
    title = 'Resources · SIDUS'
    description = 'Public data sources and references used by SIDUS.'
  } else if (requestUrl.pathname === '/privacy') {
    title = 'Privacy · SIDUS'
    description =
      'How SIDUS uses cookies, Google Analytics via Tag Manager, and Cloudflare Web Analytics. ' +
      'Consent, retention, and your rights.'
  } else {
    const m = requestUrl.pathname.match(/^\/tools\/([^/]+)\/?$/)
    if (m) {
      const toolId = decodeURIComponent(m[1])
      const tool = getTool(toolId)
      title = `${tool?.title ?? toolId} · SIDUS`
      description =
        tool?.description ??
        `SIDUS pure-SI calculator: ${toolId}. Educational orbital / propulsion / ECLSS models.`
    }
  }

  return {
    title,
    description,
    canonical: absolute,
    image,
  }
}

function toolCrawlerDocument(toolId: string, canonical: string): {
  title: string
  description: string
  bodyHtml: string
  jsonLd: string
} | null {
  const tool = getTool(toolId)
  if (!tool) return null
  const meta = toolOgMeta(tool.id)
  const sources = resolveSources(tool.sourceIds)
  const title = `${tool.title} · SIDUS`
  const description = tool.description
  const sourceLis = sources
    .map(
      (s) =>
        `<li><a href="${escapeAttr(s.url)}">${escapeHtml(s.name)}</a> (${escapeHtml(s.org)}): ${escapeHtml(s.note)}</li>`,
    )
    .join('')
  const example = workedExampleSentence(tool.id)
  const exampleHtml = example
    ? `<p data-worked-example="${escapeAttr(tool.id)}">${escapeHtml(example)}</p>`
    : ''
  const bodyHtml = `<header>
<nav aria-label="Primary"><a href="/">Home</a> · <a href="/tools">Tools</a> · <a href="/resources">Resources</a> · <a href="/llms.txt">llms.txt</a></nav>
</header>
<main>
  <h1>${escapeHtml(tool.title)}</h1>
  <p>${escapeHtml(tool.description)}</p>
  ${exampleHtml}
  <p>SIDUS educational calculator. Category <strong>${escapeHtml(tool.category)}</strong>. Tags: ${tool.tags.map(escapeHtml).join(', ')}. Pure SI. Not flight software.</p>
  <h2>Formula</h2>
  <p><code>${escapeHtml(meta.formula)}</code></p>
  <blockquote>${escapeHtml(meta.blurb)}</blockquote>
  ${sourceLis ? `<h2>Primary sources</h2><ul>${sourceLis}</ul>` : ''}
  <h2>How do AI agents use this tool?</h2>
  <p>Read <a href="/llms.txt">/llms.txt</a> or call <a href="${SITE_ORIGIN}/api/mcp">${SITE_ORIGIN}/api/mcp</a>. Open the interactive page for live SI inputs.</p>
</main>`
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: tool.title,
        description: tool.description,
        url: canonical,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        keywords: tool.tags.join(', '),
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        ...(example ? { dateModified: WORKED_EXAMPLE_DATE } : {}),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'SIDUS', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Tools', item: `${SITE_ORIGIN}/tools` },
          { '@type': 'ListItem', position: 3, name: tool.title, item: canonical },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `What does the ${tool.title} tool calculate?`,
            acceptedAnswer: { '@type': 'Answer', text: tool.description },
          },
          {
            '@type': 'Question',
            name: 'Is this flight software?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. SIDUS models are educational reimplementations. Cross-check before any flight decision.',
            },
          },
        ],
      },
    ],
  })
  return { title, description, bodyHtml, jsonLd }
}

/** Patch SPA index.html meta so scrapers see tool-specific OG + correct host. */
function patchSpaHtml(html: string, ctx: OgCtx): string {
  const { title, description, canonical, image } = ctx
  let out = html
  out = out.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`)
  const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
    const re = new RegExp(
      `<meta\\s+${attr}=["']${key}["']\\s+content=["'][^"']*["']\\s*/?>`,
      'i',
    )
    const re2 = new RegExp(
      `<meta\\s+content=["'][^"']*["']\\s+${attr}=["']${key}["']\\s*/?>`,
      'i',
    )
    const tag = `<meta ${attr}="${key}" content="${escapeAttr(content)}" />`
    if (re.test(out)) out = out.replace(re, tag)
    else if (re2.test(out)) out = out.replace(re2, tag)
    else out = out.replace('</head>', `    ${tag}\n  </head>`)
  }
  setMeta('name', 'description', description)
  setMeta('property', 'og:title', title)
  setMeta('property', 'og:description', description)
  setMeta('property', 'og:url', canonical)
  setMeta('property', 'og:image', image)
  setMeta('property', 'og:image:secure_url', image)
  setMeta('property', 'og:image:alt', title)
  setMeta('name', 'twitter:title', title)
  setMeta('name', 'twitter:description', description)
  setMeta('name', 'twitter:image', image)
  setMeta('name', 'twitter:image:alt', title)
  out = out.replace(
    /<link\s+rel=["']canonical["']\s+href=["'][^"']*["']\s*\/?>/i,
    `<link rel="canonical" href="${escapeAttr(canonical)}" />`,
  )
  return out
}

const INDEX_TTL_MS = 5_000
let indexCache: { html: string; at: number } | null = null

async function loadIndexHtml(origin: string): Promise<string | null> {
  if (indexCache && Date.now() - indexCache.at < INDEX_TTL_MS) return indexCache.html
  const indexRes = await fetch(new URL('/index.html', origin), { cache: 'no-store' })
  if (!indexRes.ok) return null
  const html = await indexRes.text()
  indexCache = { html, at: Date.now() }
  return html
}

async function spaResponse(
  url: URL,
  ctx: OgCtx,
  marks: { regime: PrivacyRegime; globalPrivacyControl: boolean },
  extraHeaders: Record<string, string> = {},
) {
  const raw = await loadIndexHtml(url.origin)
  if (!raw) return null
  const html = applyPrivacyDocumentMarks(
    patchSpaHtml(raw, ctx),
    marks.regime,
    marks.globalPrivacyControl,
  )
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Never long-cache HTML that references hashed /assets/*.js|css — a new
      // Vite deploy deletes old chunks; stale HTML then 404s and the boot
      // splash (#sidus-boot) never unmounts.
      'cache-control': 'no-cache',
      ...extraHeaders,
    },
  })
}

export default async function middleware(request: Request) {
  const ua = request.headers.get('user-agent') ?? ''
  const url = new URL(request.url)

  // Never intercept API / static assets
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.match(/\.(xml|txt|svg|png|ico|js|css|map|webp|jpg)$/)
  ) {
    return
  }

  const ctx = resolveOgCtx(url)
  const toolMatch = url.pathname.match(/^\/tools\/([^/]+)\/?$/)
  const regime = privacyRegimeForCountry(request.headers.get('x-vercel-ip-country'))
  const globalPrivacyControl = request.headers.get('sec-gpc') === '1'
  const marks = { regime, globalPrivacyControl }

  // Social unfurlers: light shell (fast cards). AI/search bots get full SPA below.
  if (isSocial(ua)) {
    let body = `<h1>SIDUS</h1><p>${escapeHtml(ctx.description)}</p>`
    if (url.pathname === '/tools') body = `<h1>Tools</h1><p>${escapeHtml(ctx.description)}</p>`
    else if (url.pathname === '/resources')
      body = `<h1>Resources</h1><p>${escapeHtml(ctx.description)}</p>`
    else if (toolMatch) {
      const toolId = decodeURIComponent(toolMatch[1])
      body = `<h1>${escapeHtml(toolId)}</h1><p>${escapeHtml(ctx.description)}</p>
<p>Formula card and live results are rendered in the Open Graph image.</p>
<img src="${escapeHtml(ctx.image)}" alt="${escapeHtml(ctx.title)}" width="1200" height="630" style="max-width:100%;height:auto;border:1px solid #222"/>`
    }

    const html = botHtml({
      title: ctx.title,
      description: ctx.description,
      url: ctx.canonical,
      image: ctx.image,
      bodyHtml: body,
    })

    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600',
        'last-modified': new Date(CONTENT_REVISED).toUTCString(),
        'x-sidus-bot-shell': 'social',
      },
    })
  }

  // AI / search crawlers on a tool URL: unique extractable HTML (not the homepage dump).
  if (isBot(ua) && toolMatch) {
    const built = toolCrawlerDocument(decodeURIComponent(toolMatch[1]), ctx.canonical)
    if (built) {
      return new Response(
        botHtml({
          title: built.title,
          description: built.description,
          url: ctx.canonical,
          image: ctx.image,
          bodyHtml: built.bodyHtml,
          jsonLd: built.jsonLd,
        }),
        {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600',
            'last-modified': new Date(CONTENT_REVISED).toUTCString(),
            'x-sidus-bot-shell': 'tool',
          },
        },
      )
    }
  }

  // AI / search crawlers + normal app routes: full SPA (JSON-LD + rich SSR body)
  try {
    const res = await spaResponse(url, ctx, marks, {
      'x-sidus-og-patch': '1',
      ...(isBot(ua) ? { 'x-sidus-bot-shell': 'spa-full' } : {}),
    })
    if (res) return res
  } catch {
    /* fall through to static SPA */
  }

  return
}

export const config = {
  matcher: ['/', '/tools', '/tools/:path*', '/resources', '/privacy', '/home-alt'],
}
