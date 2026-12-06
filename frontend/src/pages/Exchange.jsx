import { useEffect, useRef, useState } from 'react'
import { fetchExchangeHistory, fetchExchangeRates } from '../lib/api.js'
import { formatMoney, formatPercent, trendClass } from '../lib/format.js'
import { currencyLabel, formatRate, rateText } from '../lib/exchange.js'
import { useResizableWidth } from '../hooks/useResizableWidth.js'
import { EXCHANGE_LIST } from '../lib/listPanes.js'
import ConvertSheet from '../components/ConvertSheet.jsx'
import OrderConfirm from '../components/OrderConfirm.jsx'
import PriceChart from '../components/PriceChart.jsx'

const RANGES = ['1D', '1W', '1M', '3M', '1Y']
const RANGE_WORDS = { '1W': 'past week', '1M': 'past month', '3M': 'past 3 months', '1Y': 'past year' }

// Change over the chart: today's move for 1D (vs the previous close), else first to last bar
function rangeChange(range, bars, row) {
  if (range === '1D') {
    if (row?.day_change == null) return null
    return { change: row.day_change, pct: row.day_change_pct, words: 'today' }
  }
  if (!bars || bars.length < 2) return null
  const first = bars[0].close
  const last = bars.at(-1).close
  return { change: last - first, pct: ((last - first) / first) * 100, words: RANGE_WORDS[range] }
}

// A list row in the Positions list's style: the currency, its name, and a figure with a pill
function CurrencyRow({ code, name, value, pct, selected, onSelect, disabled }) {
  return (
    <button
      type="button"
      className={`holding-item ${selected ? 'selected' : ''}`}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
      disabled={disabled}
    >
      <div className="holding-names">
        <div className="holding-symbol">{code}</div>
        <div className="company">{name}</div>
      </div>
      <div className="holding-price num">
        {value}
        {pct !== undefined && <span className={`change-pill ${trendClass(pct)}`}>{formatPercent(pct)}</span>}
      </div>
    </button>
  )
}

function HoldStat({ label, value, note }) {
  return (
    <div className="position-stat">
      <p className="position-stat-label">{label}</p>
      <p className="position-stat-value num">{value}</p>
      {note && <p className="position-stat-note muted">{note}</p>}
    </div>
  )
}

function RateDetail({ row, base, cash, refreshKey, canTrade, tradeTitle, onConvert }) {
  const [range, setRange] = useState('1M')
  const [history, setHistory] = useState({ key: null, bars: null, error: null })
  const c = row.currency
  const key = `${c}-${base}-${range}`

  useEffect(() => {
    let ignore = false
    fetchExchangeHistory(c, base, range)
      .then((data) => !ignore && setHistory({ key, bars: data.bars, error: null }))
      .catch((err) => !ignore && setHistory({ key, bars: null, error: err.message }))
    return () => {
      ignore = true
    }
  }, [c, base, range, key, refreshKey])

  const current = history.key === key ? history : { bars: null, error: null }
  const move = rangeChange(range, current.bars, row)
  const held = cash.find((h) => h.currency === c)
  const heldBase = cash.find((h) => h.currency === base)

  return (
    <div className="detail">
      <div className="detail-header">
        <div>
          <h2 className="detail-symbol">{c}</h2>
          <p className="detail-subtitle">
            {currencyLabel(c)} · IDEALPRO · {row.pair}
          </p>
        </div>
        <div className="spacer" />
        <div className="trade-buttons">
          <button
            type="button"
            className="pill-button secondary"
            disabled={!canTrade || !(held?.amount > 0)}
            title={held?.amount > 0 ? tradeTitle : `You hold no ${c}`}
            onClick={() => onConvert({ from: c, to: base })}
          >
            Convert to {base}
          </button>
          <button type="button" className="pill-button primary" disabled={!canTrade} title={tradeTitle} onClick={() => onConvert({ from: base, to: c })}>
            Convert
          </button>
        </div>
      </div>

      <div className="price-row">
        <div>
          <p className="detail-price num">{rateText(c, base, row.rate)}</p>
          <p className={`detail-change num ${trendClass(move?.change)}`}>
            {move ? `${move.change > 0 ? '+' : ''}${formatRate(move.change)} (${formatPercent(move.pct)}) ${move.words}` : '…'}
          </p>
        </div>
        <div className="spacer" />
        <div className="segmented range-control" role="group" aria-label="Chart range">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <PriceChart
        bars={current.bars}
        range={range}
        currency={base}
        loading={history.key !== key}
        error={current.error}
        formatValue={(v) => `${formatRate(v)} ${base}`}
      />

      <section>
        <h3 className="section-title">What you hold</h3>
        <div className="position-stats">
          <HoldStat
            label={`${c} cash`}
            value={formatMoney(held?.amount ?? 0, c)}
            note={held?.value_base != null && held.amount ? `≈ ${formatMoney(held.value_base, base)}` : null}
          />
          <HoldStat label={`${base} cash`} value={formatMoney(heldBase?.amount ?? 0, base)} />
        </div>
        <p className="sheet-note">
          Rates are IBKR’s midpoints{row.source === 'close' ? ' (the last close: there’s no live quote right now)' : ''}. A conversion fills at
          IBKR’s rate when it reaches IDEALPRO.
        </p>
      </section>
    </div>
  )
}

// The Exchange page (#332): the Markets layout with currencies. The list has your cash per
// currency, then the currencies on offer against your base currency; the detail has the rate chart
// and Convert, which opens the Convert sheet. openRequest: { from, to, amount, amountIn, roundUp,
// nonce } from the order ticket's borrow warning, which opens the sheet prefilled.
function Exchange({ refreshKey, trading, openRequest, onDone, onViewOrders }) {
  // Reloaded with the rest of the app; the last rates stay on screen meanwhile
  const [rates, setRates] = useState({ data: null, error: null, loading: true })
  useEffect(() => {
    let ignore = false
    fetchExchangeRates()
      .then((data) => !ignore && setRates({ data, error: null, loading: false }))
      .catch((err) => !ignore && setRates((old) => ({ ...old, error: err.message, loading: false })))
    return () => {
      ignore = true
    }
  }, [refreshKey])
  const [selected, setSelected] = useState(null)
  // The open Convert sheet: { start, review, nonce } or null
  const [convert, setConvert] = useState(null)
  const { paneProps, handleProps } = useResizableWidth(EXCHANGE_LIST, 'Resize currency list')

  const handled = useRef(null)
  useEffect(() => {
    if (!openRequest || handled.current === openRequest.nonce) return
    handled.current = openRequest.nonce
    // oxlint-disable-next-line react/set-state-in-effect
    setSelected(openRequest.to)
    setConvert({ start: openRequest, review: null, nonce: 0 })
  }, [openRequest])

  const data = rates.data
  const base = data?.base_currency
  const rows = data?.currencies ?? []
  const cash = data?.cash ?? []
  const shown = rows.find((r) => r.currency === selected && r.available) ?? rows.find((r) => r.available)
  const canTrade = Boolean(trading?.can_trade)
  const tradeTitle = canTrade ? undefined : (trading?.reason ?? 'Trading is unavailable')
  const close = () => setConvert(null)

  return (
    <div className="positions-page">
      <aside {...paneProps}>
        <div className="holdings-list">
          <div className="list-meta">
            <span>Your cash</span>
            <span>{base ? `In ${base}` : ''}</span>
          </div>
          {cash.map((h) => (
            <CurrencyRow
              key={h.currency}
              code={h.currency}
              name={`${formatMoney(h.amount, h.currency)}${h.currency === base ? ' · base currency' : ''}`}
              value={formatMoney(h.value_base, base)}
              selected={h.currency === shown?.currency}
              disabled={h.currency === base}
              onSelect={() => setSelected(h.currency)}
            />
          ))}
          {data && cash.length === 0 && <p className="empty">No cash in any currency.</p>}

          <div className="list-meta recent-header">
            <span>Currencies</span>
            <span>Day change</span>
          </div>
          {rows.map((r) => (
            <CurrencyRow
              key={r.currency}
              code={r.currency}
              name={r.available ? `${currencyLabel(r.currency)} · ${r.pair}` : `${currencyLabel(r.currency)} · no rate from IBKR`}
              value={r.available ? `${formatRate(r.rate)} ${base}` : '—'}
              pct={r.available ? r.day_change_pct : undefined}
              selected={r.currency === shown?.currency}
              disabled={!r.available}
              onSelect={() => setSelected(r.currency)}
            />
          ))}
          {rates.loading && !data && <p className="empty">Loading rates…</p>}
          {rates.error && <p className="empty">{rates.error}</p>}
        </div>
      </aside>
      <div className="resize-divider">
        <div {...handleProps} />
      </div>

      {shown && base ? (
        <RateDetail
          key={shown.currency}
          row={shown}
          base={base}
          cash={cash}
          refreshKey={refreshKey}
          canTrade={canTrade}
          tradeTitle={tradeTitle}
          onConvert={(start) => setConvert({ start, review: null, nonce: 0 })}
        />
      ) : (
        <p className="empty markets-empty">{rates.loading ? 'Loading rates…' : 'Choose a currency to see its rate.'}</p>
      )}

      {convert && (
        <>
          {/* Stays mounted under the review, so Edit returns to the same amount */}
          <ConvertSheet
            key={`${convert.start.from}-${convert.start.to}-${convert.start.nonce ?? ''}`}
            start={convert.start}
            trading={trading}
            onClose={close}
            onReview={(review) => setConvert((c) => ({ ...c, review }))}
            hidden={Boolean(convert.review)}
            previewNonce={convert.nonce}
          />
          {convert.review && (
            <OrderConfirm
              preview={convert.review}
              trading={trading}
              onEdit={() => setConvert((c) => ({ ...c, review: null, nonce: c.nonce + 1 }))}
              onDone={() => {
                close()
                onDone()
              }}
              onViewOrders={() => {
                close()
                onViewOrders()
              }}
            />
          )}
        </>
      )}
    </div>
  )
}

export default Exchange
