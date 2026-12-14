import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TOOLS } from '@/data/tools'

describe('homepage catalog count', () => {
  it('matches the live catalog length', () => {
    const live = TOOLS.filter((tool) => tool.status === 'live').length
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain(`<strong>${live} live tools</strong>`)
    expect(html).toContain(`${live} pure-SI calculators`)
    expect(html).toContain(`<td>${live}</td>`)
    expect(html).toContain('"dateModified": "2026-12-14"')
    expect(html).toContain('"datePublished": "2026-01-01"')
    expect(html).not.toContain('2026-08-11')
    expect(html).toContain('data-privacy-regime="opt-out"')
  })
})
