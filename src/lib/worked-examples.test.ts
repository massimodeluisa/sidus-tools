import { describe, expect, it } from 'vitest'
import { EARTH_MU, hohmannTransfer } from './physics'
import { formatWorkedQuantity, workedExampleSentence, workedExamples } from './worked-examples'

describe('worked examples', () => {
  it('publishes the Hohmann total from the function, not a typed number', () => {
    const dv = hohmannTransfer(EARTH_MU, 6_578_137, 42_164_137).dvTotal
    const sentence = workedExampleSentence('hohmann')
    expect(sentence).toContain(formatWorkedQuantity(dv))
    expect(sentence).toContain('r1 = 6578137 m')
    expect(sentence).toContain('r2 = 42164137 m')
  })

  it('covers the twelve primary calculators', () => {
    expect(workedExamples().map((example) => example.toolId)).toEqual([
      'hohmann',
      'lambert',
      'rocket-equation',
      'vis-viva',
      'sgp4',
      'circular-orbit',
      'launch-azimuth',
      'bielliptic',
      'plane-change',
      'link-budget',
      'cabin-atmosphere',
      'j2-drift',
    ])
    for (const example of workedExamples()) {
      expect(example.sentence.length).toBeGreaterThan(20)
      expect(workedExampleSentence(example.toolId)).toBe(example.sentence)
    }
  })
})
