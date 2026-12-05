import { useEffect, useRef, useState } from 'react'
import { fetchExchangePair, previewOrder } from '../lib/api.js'
import { formatMoney, prefixFor } from '../lib/format.js'
import { commissionText } from '../lib/orderTicket.js'
import {
  CURRENCIES,
  balancesAfter,
  convertFrom,
  currencyLabel,
  directRate,
  feeEstimate,
  maxFromAmount,
  rateText,
} from '../lib/exchange.js'
import { ChevronsIcon } from './icons.jsx'

// Ask IBKR for a new estimate once typing pauses (as the order ticket does)
const PREVIEW_DELAY_MS = 500

function Line({ label, value, total = false }) {
  return (
    <div className={`estimate-line ${total ? 'total' : ''}`}>
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  )
}

function CurrencySelect({ label, value, onChange, exclude }) {
  return (
    <label className="form-row">
      <span>{label}</span>
      <span className="popup-button">
        <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
          {CURRENCIES.filter((c) => c !== exclude).map((c) => (
            <option key={c} value={c}>
              {c} · {currencyLabel(c)}
            </option>
          ))}
        </select>
        <ChevronsIcon />
      </span>
    </label>
  )
}

// The Convert sheet (#332), in the order ticket's sheet styles. Nothing is sent from here: Review
// hands IBKR's preview (with its confirmation token) to OrderConfirm, which places it.
// start: { from, to, amount?, amountIn?, roundUp? } (roundUp: prefilled with a shortfall to cover)
function ConvertSheet({ start, trading, onClose, onReview, hidden = false, previewNonce = 0 }) {
  const [form, setForm] = useState(() => ({
    from: start.from,
    to: start.to,
    amount: start.amount != null ? String(start.amount) : '',
    amountIn: start.amountIn ?? 'from',
    roundUp: Boolean(start.roundUp),
  }))
  const [pair, setPair] = useState({ key: null, data: null, error: null })
  const [preview, setPreview] = useState({ key: null, data: null, error: null })
  const amountRef = useRef(null)
  const pairKey = `${form.from}-${form.to}`

  useEffect(() => {
    if (hidden) return
    amountRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, hidden])

  // The pair, its rate and the cash in both currencies; again after the review (cash may have changed)
  useEffect(() => {
    if (hidden) return
    let ignore = false
    fetchExchangePair(form.from, form.to)
      .then((data) => !ignore && setPair({ key: pairKey, data, error: null }))
      .catch((err) => !ignore && setPair({ key: pairKey, data: null, error: err.message }))
    return () => {
      ignore = true
    }
  }, [form.from, form.to, pairKey, hidden, previewNonce])

  const current = pair.key === pairKey ? pair.data : null
  // The maths is in lib/exchange.js (tested there)
  const { order, estimate, problems: inputProblems, cashProblem } = convertFrom(current, form)
  const key = order ? JSON.stringify(order) : null

  useEffect(() => {
    if (!key || hidden) return
    let ignore = false
    const timer = setTimeout(() => {
      previewOrder(JSON.parse(key))
        .then((data) => !ignore && setPreview({ key, nonce: previewNonce, data, error: null }))
        .catch((err) => !ignore && setPreview({ key, nonce: previewNonce, data: null, error: err.message }))
    }, PREVIEW_DELAY_MS)
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [key, hidden, previewNonce])

  const set = (field) => (value) => setForm((old) => ({ ...old, [field]: value, ...(field === 'amount' ? { roundUp: false } : {}) }))
  function chooseFrom(from) {
    setForm((old) => ({ ...old, from, to: from === old.to ? old.from : old.to }))
  }
  function chooseTo(to) {
    setForm((old) => ({ ...old, to, from: to === old.from ? old.to : old.from }))
  }
  function swap() {
    setForm((old) => ({ ...old, from: old.to, to: old.from, amountIn: old.amountIn === 'from' ? 'to' : 'from', roundUp: false }))
  }
  function useMax() {
    const most = maxFromAmount(current)
    if (most) setForm((old) => ({ ...old, amount: most.toFixed(2), amountIn: 'from', roundUp: false }))
  }

  const shown = preview.key === key && preview.nonce === previewNonce ? preview : { data: null, error: null }
  const data = shown.data
  // The backend's preview checks the cash too, in its own words: the local check only fills the gap
  const problems = [...inputProblems, ...(data ? data.problems : cashProblem ? [cashProblem] : [])]
  const canReview = Boolean(data?.can_submit && data.confirmation_token && order)
  const typed = form.amountIn === 'from' ? form.from : form.to
  const fee = data?.what_if?.commission != null ? commissionText(data.what_if) : formatMoney(estimate && feeEstimate(current, estimate.fromAmount), form.from)
  const oddLot = data?.conversion?.odd_lot

  return (
    <div className="sheet-backdrop" hidden={hidden} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet order-ticket convert-sheet" role="dialog" aria-modal="true" aria-labelledby="convert-title">
        <div className="sheet-title-row">
          <h2 id="convert-title" className="sheet-title">
            Convert currency
          </h2>
          <div className="spacer" />
          {trading && trading.account !== 'unknown' && (
            <span className={`badge badge-account ${trading.account}`}>
              <span className="badge-dot" /> {trading.account_label}
            </span>
          )}
        </div>

        <div className="form-rows">
          <CurrencySelect label="From" value={form.from} onChange={chooseFrom} />
          <div className="convert-swap">
            <button type="button" className="small-button" onClick={swap} aria-label="Swap the currencies">
              ⇅ Swap
            </button>
          </div>
          <CurrencySelect label="To" value={form.to} onChange={chooseTo} />

          <div className="form-row wrap">
            <label htmlFor="convert-amount">Amount</label>
            <div className="quantity-controls">
              <div className="segmented order-by" role="group" aria-label="Amount in">
                {[
                  ['from', `${form.from} to convert`],
                  ['to', `${form.to} to receive`],
                ].map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={form.amountIn === value} onClick={() => setForm((old) => ({ ...old, amountIn: value, roundUp: false }))}>
                    {label}
                  </button>
                ))}
              </div>
              <span className="form-field price-field amount-field">
                <span className="price-prefix">{prefixFor(typed).trim()}</span>
                <input
                  id="convert-amount"
                  ref={amountRef}
                  className="num"
                  inputMode="decimal"
                  value={form.amount}
                  aria-label={`Amount in ${typed}`}
                  onChange={(e) => set('amount')(e.target.value)}
                />
              </span>
            </div>
            <p className="form-row-note" aria-live="polite">
              {current ? rateText(form.from, form.to, directRate(current)) : pair.error ?? 'Getting the rate…'}
              {current && maxFromAmount(current) > 0 && (
                <>
                  {' · '}
                  <button type="button" className="link-button" onClick={useMax}>
                    Use the most ({formatMoney(maxFromAmount(current), form.from)})
                  </button>
                </>
              )}
              {form.roundUp && estimate && ` · Rounded up to whole ${current.first} to cover the shortfall`}
            </p>
          </div>
        </div>

        <div className="estimates" aria-live="polite">
          <Line label="You convert" value={formatMoney(estimate?.fromAmount, form.from)} />
          <Line label="You receive (est.)" value={formatMoney(estimate?.toAmount, form.to)} />
          <Line label="Commission (est.)" value={estimate ? fee : '—'} />
          {current &&
            balancesAfter(current, estimate).map((b) => (
              <Line
                key={b.currency}
                label={`${b.currency} cash`}
                value={`${formatMoney(b.before, b.currency)} → ${b.after != null ? formatMoney(b.after, b.currency) : '—'}`}
              />
            ))}
        </div>

        {(problems.length > 0 || shown.error) && (
          <ul className="ticket-problems">
            {shown.error && <li>{shown.error}</li>}
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}

        <p className="sheet-note">
          A market conversion on IBKR’s IDEALPRO, good for today. It never borrows: it can only use the {form.from} cash you hold.
          {oddLot && ' Under about US$25,000, IBKR fills conversions away from IDEALPRO, usually within 0.01–0.02% of its rate.'}
        </p>

        <div className="sheet-footer">
          <button type="button" className="pill-button secondary" onClick={onClose}>
            Cancel
          </button>
          <div className="spacer" />
          <button type="button" className="pill-button primary" disabled={!canReview} onClick={() => onReview(data)}>
            Review Conversion
          </button>
        </div>
      </div>
    </div>
  )
}

export default ConvertSheet
