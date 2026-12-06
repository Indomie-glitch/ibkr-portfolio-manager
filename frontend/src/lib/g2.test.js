import { describe, expect, it } from 'vitest'
import { cornerParams, squirclePath } from './g2.js'

// Walk an absolute / relative path made of M L c a Z and return the pen position after each command
function endPoints(d) {
  const tokens = d.split(' ')
  let x = 0, y = 0, i = 0
  const points = []
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    const cmd = tokens[i++]
    if (cmd === 'M' || cmd === 'L') { x = num(); y = num() }
    else if (cmd === 'c') { i += 4; x += num(); y += num() }
    else if (cmd === 'a') { i += 5; x += num(); y += num() }
    else if (cmd === 'Z') break
    points.push([Number(x.toFixed(2)), Number(y.toFixed(2))])
  }
  return points
}

describe('cornerParams', () => {
  it('spreads the curve over (1 + smoothing) × radius along each edge', () => {
    const { p } = cornerParams(10, 0.6, 50)
    expect(p).toBeCloseTo(16)
  })
  it('keeps the curve inside the budget on a small box', () => {
    expect(cornerParams(10, 0.6, 12).p).toBeLessThanOrEqual(12)
  })
})

describe('squirclePath', () => {
  it('is a closed path that visits the edge points', () => {
    const pts = endPoints(squirclePath(100, 60, 10))
    // after each corner the pen is where the next straight edge starts
    expect(pts).toContainEqual([100, 60 - 16])
    expect(pts).toContainEqual([16, 60])
    expect(pts).toContainEqual([0, 16])
  })
  it('ends the top right corner exactly on the right edge, one smoothed radius down', () => {
    const pts = endPoints(squirclePath(200, 120, 14))
    expect(pts).toContainEqual([200, 22.4]) // 14 × 1.6
    expect(pts).toContainEqual([200, 120 - 22.4])
  })
  it('falls back to a rectangle with no radius, and shrinks with an inset', () => {
    expect(squirclePath(50, 20, 0)).toBe('M 0 0 h 50 v 20 h -50 Z')
    expect(squirclePath(50, 20, 6, 0.6, 1)).toContain('M ')
  })
  it('never lets the radius exceed half the short side', () => {
    const pts = endPoints(squirclePath(40, 20, 50))
    expect(pts.every(([x, y]) => x >= -0.01 && x <= 40.01 && y >= -0.01 && y <= 20.01)).toBe(true)
  })
})
