// The Exchange page's maths (#332), kept out of the components so it can be tested
// (exchange.test.js). It mirrors backend/exchange.py, which checks every conversion again.
//
// IBKR's IDEALPRO lists each currency pair one way round (AUD.USD, USD.SGD). An order buys or sells
// the pair's first currency, in whole units of it; the rate is the second currency per first.
// A pair from GET /exchange/pair: { con_id, first, second, from_currency, to_currency, rate, cash,
// reserved, per_usd, fee: { rate, min_usd }, rate_buffer, idealpro_min_usd }.
import { formatMoney, formatNumber } from './format.js'
import { parseMoney } from './orderTicket.js'

export const CURRENCY_LABELS = {
  USD: 'US dollar',
  AUD: 'Australian dollar',
  SGD: 'Singapore dollar',
  HKD: 'Hong Kong dollar',
  CNH: 'Chinese yuan (offshore)',
  GBP: 'British pound',
  EUR: 'Euro',
  JPY: 'Japanese yen',
  CAD: 'Canadian dollar',
  CHF: 'Swiss franc',
  NZD: 'New Zealand dollar',
}

// What the Convert sheet offers (backend exchange.CURRENCIES)
export const CURRENCIES = Object.keys(CURRENCY_LABELS)

export function currencyLabel(currency) {
  return CURRENCY_LABELS[currency] ?? currency
}

// Rates need more decimals than prices: 4, or 2 once a rate reaches 100 (yen)
export function rateDecimals(rate) {
  return rate != null && Math.abs(rate) >= 100 ? 2 : 4
}

export function formatRate(rate) {
  return formatNumber(rate, rateDecimals(rate))
}

// "1 USD = 1.5385 AUD"
export function rateText(from, to, rate) {
  return rate ? `1 ${from} = ${formatRate(rate)} ${to}` : `No ${from}/${to} rate right now`
}

// The rate in "to per from" terms from a pair's rate (second per first)
export function directRate(pair) {
  if (!pair?.rate) return null
  return pair.from_currency === pair.first ? pair.rate : 1 / pair.rate
}

// The order that converts: { action, quantity, fromAmount, toAmount }, or null when it rounds to
// nothing. amountIn: 'from' (what to convert) or 'to' (what to receive). Whole units of the first
// currency, rounded down so the amount typed is never exceeded; roundUp (the shortfall prefill)
// rounds up instead, so what arrives covers it
export function conversionOrder(pair, amount, amountIn, { roundUp = false } = {}) {
  if (!pair?.rate || !(amount > 0)) return null
  const selling = pair.from_currency === pair.first
  const inFirst = (amountIn === 'from') === selling ? amount : amount / pair.rate
  // 1e-6: 650 / 0.65 must stay 1000, not 999.9999
  const quantity = roundUp ? Math.ceil(inFirst - 1e-6) : Math.floor(inFirst + 1e-6)
  if (quantity < 1) return null
  const inSecond = quantity * pair.rate
  return {
    action: selling ? 'SELL' : 'BUY',
    quantity,
    fromAmount: selling ? quantity : inSecond,
    toAmount: selling ? inSecond : quantity,
  }
}

// IBKR's commission in the from currency: 0.20 bps of the value, at least USD 2 (backend
// exchange.fee_usd); null without the dollar rate
export function feeEstimate(pair, fromAmount) {
  const perUsd = pair?.per_usd?.[pair.from_currency]
  if (!perUsd || fromAmount == null) return null
  const feeUsd = Math.max(pair.fee.min_usd, (fromAmount / perUsd) * pair.fee.rate)
  return feeUsd * perUsd
}

// Cash in a currency that open orders won't take (a negative balance is a loan: none of it)
export function available(pair, currency) {
  const cash = Math.max(pair?.cash?.[currency] ?? 0, 0)
  return Math.max(cash - (pair?.reserved?.[currency] ?? 0), 0)
}

// Buying the first currency at market: what it costs moves with the rate, so the backend allows
// rate_buffer (0.5%) on top
const buffered = (pair) => pair.from_currency !== pair.first

// What a conversion takes from cash at most: the amount, the fee and (when buffered) the buffer
export function cashNeeded(pair, fromAmount) {
  const fee = feeEstimate(pair, fromAmount)
  if (fee == null) return null
  return fromAmount * (1 + (buffered(pair) ? pair.rate_buffer : 0)) + fee
}

// The largest amount that can be converted from the cash available (the fee is the larger of a
// minimum and a share of the amount, so both are tried)
export function maxFromAmount(pair) {
  const perUsd = pair?.per_usd?.[pair?.from_currency]
  if (!perUsd) return null
  const have = available(pair, pair.from_currency)
  const buffer = buffered(pair) ? pair.rate_buffer : 0
  const minFee = pair.fee.min_usd * perUsd
  const most = Math.min((have - minFee) / (1 + buffer), have / (1 + buffer + pair.fee.rate))
  return Math.max(Math.floor(most * 100) / 100, 0)
}

// Cash before and after, for both currencies: [{ currency, before, after }]
export function balancesAfter(pair, estimate) {
  const before = (c) => pair?.cash?.[c] ?? 0
  const fee = estimate ? feeEstimate(pair, estimate.fromAmount) ?? 0 : 0
  return [
    { currency: pair.from_currency, before: before(pair.from_currency), after: estimate ? before(pair.from_currency) - estimate.fromAmount - fee : null },
    { currency: pair.to_currency, before: before(pair.to_currency), after: estimate ? before(pair.to_currency) + estimate.toAmount : null },
  ]
}

// The Convert sheet's form -> { order (for POST /orders/preview) | null, estimate | null, problems
// (with what was typed), cashProblem (not enough cash: shown until the backend's preview, which
// checks the same and has the final word) }
export function convertFrom(pair, form) {
  const { value: amount, problem } = parseMoney(form.amount)
  const problems = problem ? [problem] : []
  if (!pair) return { order: null, estimate: null, problems, cashProblem: null }
  if (!pair.rate) {
    return { order: null, estimate: null, problems: [...problems, `There’s no ${pair.first}.${pair.second} rate right now.`], cashProblem: null }
  }
  const estimate = amount ? conversionOrder(pair, amount, form.amountIn, { roundUp: form.roundUp }) : null
  if (amount && !estimate) problems.push(`That’s less than 1 ${pair.first}, the smallest conversion on ${pair.first}.${pair.second}.`)
  let cashProblem = null
  if (estimate) {
    const need = cashNeeded(pair, estimate.fromAmount)
    const have = available(pair, pair.from_currency)
    if (need != null && need > have) {
      cashProblem = (
        `You have ${formatMoney(have, pair.from_currency)} in ${pair.from_currency} to convert. With the fee, this needs about ${formatMoney(need, pair.from_currency)}, and conversions never borrow.`
      )
    }
  }
  const order = estimate
    ? { con_id: pair.con_id, action: estimate.action, quantity: estimate.quantity, order_type: 'MKT', limit_price: null, tif: 'DAY' }
    : null
  return { order, estimate, problems, cashProblem }
}

// The order ticket's borrow warning (#289) when the account has cash in another currency: what
// converting would cover the shortfall. { from, to, amount, amountIn: 'to', roundUp } or null
export function shortfallConversion(borrow, base) {
  if (borrow?.reason !== 'currency' || !base || borrow.currency === base || !(borrow.amount > 0)) return null
  return { from: base, to: borrow.currency, amount: borrow.amount, amountIn: 'to', roundUp: true }
}

export const convertLabel = (from, to) => `Convert ${from} to ${to}`

// An Orders page row for a conversion: "AUD → USD" and the amount (filled, once filled) in the
// pair's first currency, the one the order is counted in
export function conversionRow(order) {
  const c = order.conversion
  if (!c) return null
  const first = order.action === 'SELL' ? c.from_currency : c.to_currency
  const amount = order.status === 'Filled' ? order.filled : order.quantity
  return { title: `${c.from_currency} → ${c.to_currency}`, quantity: `${formatNumber(amount, 0)} ${first}`, name: convertLabel(c.from_currency, c.to_currency) }
}

// The review sheet's balances from a preview's conversion (backend checked_conversion):
// [{ currency, before, after }], the fee coming off the from currency
export function reviewBalances(conversion) {
  if (!conversion) return []
  const { from_currency: from, to_currency: to, cash_before: before = {} } = conversion
  const fee = conversion.fee_estimate ?? 0
  return [
    { currency: from, before: before[from] ?? 0, after: conversion.from_amount != null ? (before[from] ?? 0) - conversion.from_amount - fee : null },
    { currency: to, before: before[to] ?? 0, after: conversion.to_amount != null ? (before[to] ?? 0) + conversion.to_amount : null },
  ]
}

// The result sheet's sentence for a filled (or part filled) conversion. order: trade_summary, with
// filled in the pair's first currency and avg_fill_price as the rate (second per first)
export function conversionResult(order) {
  const c = order.conversion
  if (!c || !(order.filled > 0) || order.avg_fill_price == null) return null
  const inFirst = order.filled
  const inSecond = order.filled * order.avg_fill_price
  const selling = order.action === 'SELL'
  const gave = formatMoney(selling ? inFirst : inSecond, c.from_currency)
  const got = formatMoney(selling ? inSecond : inFirst, c.to_currency)
  const first = selling ? c.from_currency : c.to_currency
  const second = selling ? c.to_currency : c.from_currency
  return `Converted ${gave} to ${got} at ${formatRate(order.avg_fill_price)} ${second} per ${first}`
}
