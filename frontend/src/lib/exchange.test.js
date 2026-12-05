// The Exchange page's maths (#332). Run with: npm test
import { describe, expect, test } from 'vitest'
import {
  available,
  balancesAfter,
  cashNeeded,
  conversionOrder,
  conversionResult,
  conversionRow,
  convertFrom,
  directRate,
  feeEstimate,
  formatRate,
  maxFromAmount,
  rateText,
  reviewBalances,
  shortfallConversion,
} from './exchange.js'

// An AUD account converting on AUD.USD at 0.65 (1 USD = 1/0.65 AUD)
const pair = (from, to, extra = {}) => ({
  con_id: 7,
  first: 'AUD',
  second: 'USD',
  from_currency: from,
  to_currency: to,
  rate: 0.65,
  cash: { AUD: 10_000, USD: 1_000 },
  reserved: { AUD: 0, USD: 0 },
  per_usd: { USD: 1, AUD: 1 / 0.65 },
  fee: { rate: 0.00002, min_usd: 2 },
  rate_buffer: 0.005,
  idealpro_min_usd: 25_000,
  ...extra,
})
const audToUsd = pair('AUD', 'USD')
const usdToAud = pair('USD', 'AUD')

describe('pair direction', () => {
  test('selling the first currency', () => {
    expect(conversionOrder(audToUsd, 1000, 'from')).toEqual({ action: 'SELL', quantity: 1000, fromAmount: 1000, toAmount: 650 })
    // 650 USD to receive is 1000 AUD, not 999
    expect(conversionOrder(audToUsd, 650, 'to').quantity).toBe(1000)
  })

  test('buying the first currency', () => {
    const order = conversionOrder(usdToAud, 650, 'from')
    expect(order.action).toBe('BUY')
    expect(order.quantity).toBe(1000)
    expect(order.fromAmount).toBeCloseTo(650)
    expect(conversionOrder(usdToAud, 1000, 'to')).toMatchObject({ action: 'BUY', quantity: 1000, toAmount: 1000 })
  })

  test('the rate reads the way the user converts', () => {
    expect(directRate(audToUsd)).toBe(0.65)
    expect(directRate(usdToAud)).toBeCloseTo(1.5385, 4)
    expect(rateText('USD', 'AUD', directRate(usdToAud))).toBe('1 USD = 1.5385 AUD')
    expect(formatRate(155.123)).toBe('155.12')
    expect(rateText('USD', 'AUD', null)).toBe('No USD/AUD rate right now')
  })

  test('rounds down, or up for a shortfall', () => {
    // 100.50 USD is 154.6 AUD: 154 normally (never more than typed), 155 to cover a shortfall
    expect(conversionOrder(audToUsd, 100.5, 'to').quantity).toBe(154)
    expect(conversionOrder(audToUsd, 100.5, 'to', { roundUp: true }).quantity).toBe(155)
    expect(conversionOrder(audToUsd, 650, 'to', { roundUp: true }).quantity).toBe(1000)
    expect(conversionOrder(usdToAud, 0.5, 'from')).toBeNull()
    expect(conversionOrder(audToUsd, 0, 'from')).toBeNull()
    expect(conversionOrder({ ...audToUsd, rate: null }, 10, 'from')).toBeNull()
  })
})

describe('fee and cash', () => {
  test('fee in the from currency', () => {
    expect(feeEstimate(usdToAud, 650)).toBe(2) // USD 2 minimum
    expect(feeEstimate(audToUsd, 1000)).toBeCloseTo(2 / 0.65) // USD 2 in AUD
    expect(feeEstimate(usdToAud, 10_000_000)).toBeCloseTo(200)
    expect(feeEstimate({ ...usdToAud, per_usd: {} }, 650)).toBeNull()
  })

  test('available cash leaves out open orders and loans', () => {
    expect(available(pair('AUD', 'USD', { reserved: { AUD: 4_000 } }), 'AUD')).toBe(6_000)
    expect(available(pair('AUD', 'USD', { cash: { AUD: -50 } }), 'AUD')).toBe(0)
    expect(available(pair('AUD', 'USD', { cash: {} }), 'AUD')).toBe(0)
  })

  test('buying the first currency allows 0.5% for the rate', () => {
    expect(cashNeeded(usdToAud, 650)).toBeCloseTo(650 * 1.005 + 2)
    expect(cashNeeded(audToUsd, 1000)).toBeCloseTo(1000 + 2 / 0.65)
  })

  test('the most that can be converted fits', () => {
    const most = maxFromAmount(usdToAud)
    expect(cashNeeded(usdToAud, most)).toBeLessThanOrEqual(1000)
    expect(cashNeeded(usdToAud, most + 0.05)).toBeGreaterThan(1000)
    // Large amounts: the 0.2 bps fee is above the minimum
    const big = pair('USD', 'AUD', { cash: { USD: 1_000_000 } })
    expect(cashNeeded(big, maxFromAmount(big))).toBeLessThanOrEqual(1_000_000)
    expect(maxFromAmount(pair('USD', 'AUD', { cash: { USD: 1 } }))).toBe(0)
  })

  test('balances before and after', () => {
    const [from, to] = balancesAfter(audToUsd, conversionOrder(audToUsd, 1000, 'from'))
    expect(from.currency).toBe('AUD')
    expect(from.after).toBeCloseTo(10_000 - 1000 - 2 / 0.65)
    expect(to).toEqual({ currency: 'USD', before: 1_000, after: 1_650 })
    expect(balancesAfter(audToUsd, null)[0].after).toBeNull()
  })
})

describe('the Convert sheet', () => {
  test('an order to preview', () => {
    const { order, problems, cashProblem } = convertFrom(usdToAud, { amount: '650', amountIn: 'from' })
    expect(problems).toEqual([])
    expect(cashProblem).toBeNull()
    expect(order).toEqual({ con_id: 7, action: 'BUY', quantity: 1000, order_type: 'MKT', limit_price: null, tif: 'DAY' })
  })

  test('never borrows', () => {
    const { order, problems, cashProblem } = convertFrom(usdToAud, { amount: '1000', amountIn: 'from' })
    expect(order).not.toBeNull() // the backend gives the final answer
    expect(problems).toEqual([])
    expect(cashProblem).toContain('conversions never borrow')
  })

  test('typing problems', () => {
    expect(convertFrom(audToUsd, { amount: '1e3', amountIn: 'from' }).problems[0]).toContain('as a number')
    expect(convertFrom(audToUsd, { amount: '0.4', amountIn: 'from' }).problems[0]).toContain('less than 1 AUD')
    expect(convertFrom(audToUsd, { amount: '', amountIn: 'from' })).toEqual({ order: null, estimate: null, problems: [], cashProblem: null })
    expect(convertFrom({ ...audToUsd, rate: null }, { amount: '5', amountIn: 'from' }).problems).toEqual(['There’s no AUD.USD rate right now.'])
  })
})

describe('from the order ticket and on the Orders page', () => {
  test('a shortfall in another currency', () => {
    expect(shortfallConversion({ reason: 'currency', currency: 'USD', amount: 123.45 }, 'AUD')).toEqual({
      from: 'AUD',
      to: 'USD',
      amount: 123.45,
      amountIn: 'to',
      roundUp: true,
    })
    expect(shortfallConversion({ reason: 'cash', currency: 'USD', amount: 5 }, 'AUD')).toBeNull()
    expect(shortfallConversion({ reason: 'currency', currency: 'AUD', amount: 5 }, 'AUD')).toBeNull()
    expect(shortfallConversion(null, 'AUD')).toBeNull()
  })

  test('conversion rows', () => {
    const order = { action: 'SELL', quantity: 1000, conversion: { from_currency: 'AUD', to_currency: 'USD' } }
    expect(conversionRow(order)).toEqual({ title: 'AUD → USD', quantity: '1,000 AUD', name: 'Convert AUD to USD' })
    const buy = { action: 'BUY', quantity: 1000, conversion: { from_currency: 'USD', to_currency: 'AUD' } }
    expect(conversionRow(buy).quantity).toBe('1,000 AUD')
    expect(conversionRow({ ...buy, status: 'Filled', filled: 400 }).quantity).toBe('400 AUD')
    expect(conversionRow({ action: 'BUY', quantity: 1 })).toBeNull()
  })
})

describe('review and result', () => {
  test('balances from the preview', () => {
    const conversion = { from_currency: 'USD', to_currency: 'AUD', from_amount: 650, to_amount: 1000, fee_estimate: 2, cash_before: { USD: 1000, AUD: 50 } }
    expect(reviewBalances(conversion)).toEqual([
      { currency: 'USD', before: 1000, after: 348 },
      { currency: 'AUD', before: 50, after: 1050 },
    ])
    expect(reviewBalances(null)).toEqual([])
  })

  test('what was converted', () => {
    const sold = { action: 'SELL', filled: 1000, avg_fill_price: 0.65, conversion: { from_currency: 'AUD', to_currency: 'USD' } }
    expect(conversionResult(sold)).toBe('Converted A$1,000.00 to US$650.00 at 0.6500 USD per AUD')
    const bought = { action: 'BUY', filled: 1000, avg_fill_price: 0.65, conversion: { from_currency: 'USD', to_currency: 'AUD' } }
    expect(conversionResult(bought)).toBe('Converted US$650.00 to A$1,000.00 at 0.6500 USD per AUD')
    expect(conversionResult({ ...sold, filled: 0 })).toBeNull()
  })
})
