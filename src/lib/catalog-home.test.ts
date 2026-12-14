import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TOOLS } from '@/data/tools'
import { EARTH_MU, EARTH_RADIUS } from '@/lib/physics/constants'
import { orbitalPeriod } from '@/lib/physics/orbital'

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

  it('states the 400 km period from orbitalPeriod to one decimal', () => {
    const minutes = orbitalPeriod(EARTH_MU, EARTH_RADIUS + 400e3) / 60
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain(`period ≈ ${minutes.toFixed(1)} min`)
    expect(html).not.toContain('period ≈ 92.4 min')
  })
})
