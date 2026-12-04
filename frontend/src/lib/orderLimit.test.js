import { describe, expect, it } from 'vitest'
import { ORDER_LIMIT_MAX, parseOrderLimit } from './orderTicket.js'

const value = (text) => parseOrderLimit(text).value

describe('order limit', () => {
  it('whole numbers from 1 to 10,000,000', () => {
    expect(value('1')).toBe(1)
    expect(value('10000')).toBe(10_000)
    expect(value(' 25,000 ')).toBe(25_000)
    expect(value('10 000 000')).toBe(ORDER_LIMIT_MAX)
    expect(value('10000000')).toBe(10_000_000)
  })

  it('refuses the boundaries outside and anything not plainly digits', () => {
    for (const text of ['0', '10000001', '-5', '1e4', '0x10', '2.5', '10000.01', 'ten', '+5', 'Infinity']) {
      expect(value(text), text).toBeNull()
      expect(parseOrderLimit(text).problem, text).toBeTruthy()
    }
    expect(parseOrderLimit('10000001').problem).toBe('Enter a whole number from 1 to 10,000,000.')
    expect(parseOrderLimit('2.5').problem).toBe('Whole numbers only.')
    expect(parseOrderLimit('10000.0').problem).toBe('Whole numbers only.')
    expect(parseOrderLimit('').problem).toBe('Enter the largest order you want to allow.')
  })
})
