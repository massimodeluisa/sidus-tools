import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getTool } from '@/data/tools'
import { workedExampleSentence } from '@/lib/worked-examples'

vi.mock('@/components/tools/ToolRenderer', () => ({
  ToolRenderer: () => null,
}))

import '@/i18n'
import { ToolDetailPage } from './ToolDetailPage'

describe('tool page MCP card', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { title: 'SIDUS', documentElement: { lang: 'en' } })
    vi.stubGlobal('window', {
      dataLayer: [],
      location: { href: 'https://sidus.tools/tools/hohmann', hostname: 'sidus.tools' },
      addEventListener: () => {},
      removeEventListener: () => {},
      matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    })
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {} } })
  })

  it('shows the public MCP card and the Hohmann sentence', () => {
    const tool = getTool('hohmann')
    if (!tool) throw new Error('hohmann missing')
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ['/tools/hohmann'] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: '/tools/:id', element: createElement(ToolDetailPage) }),
        ),
      ),
    )
    expect(html).toContain('https://sidus.tools/api/mcp')
    expect(html).toContain(tool.title)
    expect(html).toContain('data-worked-example="hohmann"')
    expect(html).toContain(workedExampleSentence('hohmann'))
  })
})
