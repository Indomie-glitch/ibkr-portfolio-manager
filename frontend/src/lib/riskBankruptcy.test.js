import { beforeEach, describe, expect, it, vi } from 'vitest'
import { zScore, zoneLabel } from './riskFormat.js'
import { bankruptcyYours, explainerText } from './riskExplainers.js'
import { clearRiskRequests, loadBankruptcy } from './riskData.js'

vi.mock('./api.js', () => ({ fetchRisk: vi.fn(), fetchRiskBankruptcy: vi.fn() }))

// Shaped like GET /risk/bankruptcy (#244), with the Figma example numbers
const ANSWER = {
  holdings: [
    { symbol: 'AAPL', name: 'Apple', zone: 'safe', score: 9.8 },
    { symbol: 'BHP', name: 'BHP Group', zone: 'safe', score: 4.6 },
    { symbol: 'TLS', name: 'Telstra', zone: 'grey', score: 1.9 },
    { symbol: 'APA', name: 'APA Group', zone: 'distress', score: 1.1, low_by_design: true },
    { symbol: 'CBA', name: 'Commonwealth Bank', zone: 'bank', score: null },
  ],
}

describe('bankruptcy risk', () => {
  beforeEach(() => clearRiskRequests())

  it('zones', () => {
    expect(ANSWER.holdings.map(zoneLabel)).toEqual(['Safe', 'Safe', 'Grey', 'Distress*', 'Not used for banks'])
  })

  it('scores above 10 read 10+', () => {
    expect([4.62, 10, 10.01, 22, -0.4, null].map(zScore)).toEqual(['4.6', '10.0', '10+', '10+', '-0.4', '—'])
  })

  it('the explainer says why, and uses 10+ too', () => {
    const holdings = [{ symbol: 'SPCX', zone: 'safe', score: 22 }]
    const text = explainerText('bankruptcy', { section: { holdings }, meta: null })
    expect(text.what).toContain('10+')
    expect(text.yours).toBe('SPCX (10+) is comfortably safe.')
  })

  it('What yours means, like the design', () => {
    expect(bankruptcyYours(ANSWER)).toBe(
      'AAPL (9.8) and BHP (4.6) are comfortably safe. TLS is in the grey zone. APA scores low mainly because utilities and property companies carry a lot of debt by design. The score doesn’t work for banks like CBA.',
    )
  })

  it('loads from its own endpoint, once per version', async () => {
    const fetcher = vi.fn().mockResolvedValue(ANSWER)
    const [a, b] = await Promise.all([loadBankruptcy(0, fetcher), loadBankruptcy(0, fetcher)])
    expect(a.section).toBe(ANSWER)
    expect(b.section).toBe(ANSWER)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
