import { describe, expect, it } from 'vitest'
import { exposureFootnote, exposureSegments } from './riskFormat.js'

const parts = (...shares) => shares.map((share, i) => ({ name: `S${i + 1}`, share }))
const names = (segments) => segments.map((s) => s.name)
const unique = (segments) => new Set(segments.map((s) => s.colour)).size === segments.length

describe('exposure segments', () => {
  it('five or fewer are shown as they are, however small', () => {
    const segments = exposureSegments(parts(0.9, 0.07, 0.01, 0.01, 0.01))
    expect(names(segments)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5'])
    expect(segments[0].colour).toBe('var(--chart-1)')
    expect(unique(segments)).toBe(true)
  })

  it('with more, small ones become Other', () => {
    const segments = exposureSegments(parts(0.5, 0.3, 0.15, 0.02, 0.02, 0.01))
    expect(names(segments)).toEqual(['S1', 'S2', 'S3', 'Other'])
    expect(segments[3].share).toBeCloseTo(0.05)
    expect(names(segments[3].members)).toEqual(['S4', 'S5', 'S6'])
    expect(unique(segments)).toBe(true)
  })

  it('ten large sectors: five by name and Other, no colour twice', () => {
    const segments = exposureSegments(parts(0.19, 0.15, 0.13, 0.11, 0.1, 0.09, 0.08, 0.07, 0.05, 0.03))
    expect(names(segments)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'Other'])
    expect(segments.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1)
    expect(unique(segments)).toBe(true)
  })

  it('a single leftover keeps its name', () => {
    const segments = exposureSegments(parts(0.3, 0.2, 0.2, 0.15, 0.1, 0.05))
    expect(names(segments)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'])
    expect(unique(segments)).toBe(true)
  })

  it('a part already called Other joins the grouped one', () => {
    const list = parts(0.4, 0.3, 0.2, 0.02, 0.02)
    list.splice(3, 0, { name: 'Other', share: 0.06 })
    const segments = exposureSegments(list)
    expect(names(segments)).toEqual(['S1', 'S2', 'S3', 'Other'])
    expect(segments[3].share).toBeCloseTo(0.1)
  })
})

describe('exposure footnote', () => {
  const section = { holdings_value_base: 183_900, cash_base: null }
  const meta = { currency: 'AUD', holdings_count: 38, left_out: [] }

  it('everything has prices', () => {
    expect(exposureFootnote(section, meta)).toBe('Measured in AUD. Cash is left out, so these split your A$183.9k in holdings.')
  })

  it('says what is missing', () => {
    const left = [{ symbol: 'A' }, { symbol: 'B' }]
    expect(exposureFootnote(section, { ...meta, left_out: left })).toBe(
      'Measured in AUD. Cash is left out, so these split A$183.9k in the 38 holdings with prices (2 left out).',
    )
    expect(exposureFootnote(section, { ...meta, holdings_count: 1, left_out: left })).toContain('in the 1 holding with prices (2 left out)')
  })
})
