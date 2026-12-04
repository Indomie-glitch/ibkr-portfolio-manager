import { describe, expect, it } from 'vitest'
import { corr, corrColour, correlationGroupsLine, describeAverage, describePair, heatmapSymbols, pairFinder, pairTooltip } from './riskFormat.js'
import { correlationYours } from './riskExplainers.js'

describe('correlation heatmap', () => {
  it('numbers and colours', () => {
    expect(corr(0.48)).toBe('+0.48')
    expect(corr(-0.1)).toBe('−0.10')
    expect(corr(-0.001)).toBe('0.00')
    // Opacity 0.1 + 0.85 × |c|, as in the design (+0.48 → 51%)
    expect(corrColour(0.48)).toBe('color-mix(in srgb, var(--risk-key-on) 51%, transparent)')
    expect(corrColour(-0.2)).toBe('color-mix(in srgb, var(--accent) 27%, transparent)')
  })

  it('words', () => {
    expect(describePair(0.48)).toBe('Often rise and fall on the same days')
    expect(describePair(0.03)).toBe('Move almost independently')
    expect(describePair(-0.4)).toBe('Usually move in opposite directions')
    expect(describeAverage(0.23)).toBe('Your holdings mostly move independently')
  })

  it('views: top 10 by money, or every holding clustered', () => {
    const symbols = Array.from({ length: 12 }, (_, i) => `S${i}`)
    const section = { symbols, by_weight: [...symbols].reverse(), order: [...symbols].sort() }
    expect(heatmapSymbols(section, false)).toEqual(['S11', 'S10', 'S9', 'S8', 'S7', 'S6', 'S5', 'S4', 'S3', 'S2'])
    expect(heatmapSymbols(section, true)).toEqual(section.order)
    // An answer from before #357
    expect(heatmapSymbols({ symbols: ['A', 'B'] }, true)).toEqual(['A', 'B'])
  })

  it('finds a pair either way round', () => {
    const find = pairFinder([{ a: 'CBA', b: 'BHP', correlation: 0.5, b_per_a: 0.25 }])
    expect(find('CBA', 'BHP').b_per_a).toBe(0.25)
    // 0.5² / 0.25 = 1
    expect(find('BHP', 'CBA')).toMatchObject({ a: 'BHP', b: 'CBA', b_per_a: 1 })
    expect(find('CBA', 'XYZ')).toBeNull()
  })

  it('names the groups above the grid', () => {
    const banks = { name: 'Financials', symbols: ['ANZ', 'CBA', 'NAB', 'WBC'], average: 0.66 }
    const miners = { name: 'Materials', symbols: ['BHP', 'RIO', 'FMG', 'MIN', 'S32'], average: 0.62 }
    expect(correlationGroupsLine([banks, miners])).toBe(
      '4 Financials holdings move as one (avg +0.66) · 5 Materials holdings move as one (avg +0.62)',
    )
    expect(correlationGroupsLine([{ name: null, symbols: ['A', 'B'], average: 0.5 }])).toBe('2 holdings move as one (avg +0.50)')
    expect(correlationGroupsLine([banks, miners, banks, miners, banks])).toMatch(/ · 2 more groups$/)
    expect(correlationGroupsLine([])).toBe('No group of your holdings moves as one.')
  })

  it('hover text, as in the design', () => {
    const pair = { a: 'CBA', b: 'BHP', correlation: 0.48, same_direction: 0.66, b_per_a: 0.5 }
    expect(pairTooltip(pair, '1Y')).toBe(
      'Moved the same way on 66% of days in the last year. When CBA fell 2%, BHP tended to fall about 1%.',
    )
    expect(pairTooltip({ ...pair, b_per_a: -0.6 }, '3M')).toBe(
      'Moved the same way on 66% of days in the last 3 months. When CBA fell 2%, BHP tended to rise about 1%.',
    )
  })

  it('What yours means', () => {
    expect(correlationYours({ average: 0.23, most_related: { a: 'CBA', b: 'BHP', correlation: 0.48 } })).toBe(
      'Your average is +0.23: your holdings mostly move independently, which helps, because when one falls the others often don’t. CBA and BHP move together most (+0.48).',
    )
  })

  it('What yours means names the largest group', () => {
    const section = {
      average: 0.4,
      most_related: { a: 'CBA', b: 'NAB', correlation: 0.75 },
      groups: [{ name: 'Financials', symbols: ['CBA', 'NAB', 'WBC'], average: 0.7 }],
    }
    expect(correlationYours(section)).toMatch(
      / CBA and NAB move together most \(\+0\.75\)\. Your Financials holdings \(CBA, NAB and WBC\) move as one, so together they act like one larger holding\.$/,
    )
  })
})
