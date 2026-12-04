import { describe, expect, it } from 'vitest'
import { byMoneyShare, bySellTime, byVolatility, byZScore, showAllLabel, sortRows, visibleRows } from './rows.js'

const symbols = (rows) => rows.map((r) => r.symbol)

describe('sorting', () => {
  it('money share, largest first', () => {
    const rows = [{ symbol: 'BHP', weight: 0.1 }, { symbol: 'AAPL', weight: 0.7 }, { symbol: 'CBA', weight: 0.2 }]
    expect(symbols(byMoneyShare(rows))).toEqual(['AAPL', 'CBA', 'BHP'])
  })

  it('volatility, highest first, unknown last', () => {
    const rows = [
      { symbol: 'APA', volatility: 0.18 },
      { symbol: 'NEW', volatility: null },
      { symbol: 'NXT', volatility: 0.45 },
      { symbol: 'TLS', volatility: 0 },
    ]
    expect(symbols(byVolatility(rows))).toEqual(['NXT', 'APA', 'TLS', 'NEW'])
  })

  it('Altman Z, lowest first: distress, grey, safe, then the unscored as they came', () => {
    const rows = [
      { symbol: 'AAPL', zone: 'safe', score: 9.8 },
      { symbol: 'CBA', zone: 'bank', score: null },
      { symbol: 'TLS', zone: 'grey', score: 1.9 },
      { symbol: 'XYZ', zone: 'distress', score: -0.4 },
      { symbol: 'ETF', zone: 'unavailable', score: null },
      { symbol: 'APA', zone: 'distress', score: 1.1 },
    ]
    expect(symbols(byZScore(rows))).toEqual(['XYZ', 'APA', 'TLS', 'AAPL', 'CBA', 'ETF'])
  })

  it('time to sell, slowest first', () => {
    const rows = [{ symbol: 'A', days: 0.1 }, { symbol: 'B', days: 3 }, { symbol: 'C', days: null }]
    expect(symbols(bySellTime(rows))).toEqual(['B', 'A', 'C'])
  })

  it('leaves the list it was given alone', () => {
    const rows = [{ v: 1 }, { v: 2 }]
    sortRows(rows, (r) => r.v, { descending: true })
    expect(rows).toEqual([{ v: 1 }, { v: 2 }])
  })
})

describe('show all', () => {
  const rows = [1, 2, 3, 4, 5, 6, 7]

  it('shows five rows until expanded', () => {
    expect(visibleRows(rows, false)).toEqual([1, 2, 3, 4, 5])
    expect(visibleRows(rows, true)).toEqual(rows)
    expect(visibleRows(rows, false, 6)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('words the row, and has none when everything fits', () => {
    expect(showAllLabel(40, false)).toBe('Show all 40')
    expect(showAllLabel(40, true)).toBe('Show fewer')
    expect(showAllLabel(5, false)).toBeNull()
    expect(showAllLabel(0, false)).toBeNull()
    expect(showAllLabel(9, false, 9)).toBeNull()
    expect(showAllLabel(40, false, 0, 'loadings')).toBe('Show all 40 loadings')
    expect(showAllLabel(40, true, 0, 'loadings')).toBe('Hide loadings')
  })
})
