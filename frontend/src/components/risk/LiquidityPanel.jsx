import { useState } from 'react'
import { formatNumber } from '../../lib/format.js'
import { compactVolume, quickSellLine, sellTime, sellTone, splitBySellTime, unknownSellLine } from '../../lib/riskFormat.js'
import { visibleRows } from '../../lib/rows.js'
import ShowAllRow from '../ShowAllRow.jsx'

// RSK 12 Liquidity (Figma 106:1447): the holdings that would take a minute or more to sell without
// moving their price (trading at most 10% of a normal day's volume), slowest first, then a count of
// the rest
export default function LiquidityPanel({ section }) {
  const [expanded, setExpanded] = useState(false)
  const { listed, quick, unknown } = splitBySellTime(section.holdings)
  const lines = [quickSellLine(quick), unknownSellLine(unknown)].filter(Boolean)
  const counts = lines.map((line) => (
    <p className="risk-panel-note" key={line}>
      {line}
    </p>
  ))
  if (listed.length === 0) return counts
  return (
    <>
      <div className="risk-table" role="table" aria-label="Time to sell holdings that take a minute or more">
        <div className="risk-liq-row risk-table-head" role="row">
          <span role="columnheader">Holding</span>
          <span role="columnheader" className="num">
            Your shares
          </span>
          <span role="columnheader" className="num">
            Avg daily volume
          </span>
          <span role="columnheader" className="num">
            Time to sell
          </span>
        </div>
        {visibleRows(listed, expanded).map((h) => (
          <div className="risk-liq-row risk-table-row roomy" role="row" key={h.symbol}>
            <span role="cell" className="risk-symbol">
              {h.symbol}
            </span>
            <span role="cell" className="num risk-mono">
              {h.quantity == null ? '—' : formatNumber(h.quantity, 0)}
            </span>
            <span role="cell" className="num risk-mono dim">
              {compactVolume(h.avg_volume)}
            </span>
            <span role="cell" className={`num risk-mono ${sellTone(h)}`}>
              {sellTime(h)}
            </span>
          </div>
        ))}
      </div>
      <ShowAllRow total={listed.length} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      {counts}
      <p className="risk-footnote">
        Time to sell assumes you trade no more than 10% of a normal day’s volume, so your own selling doesn’t move the
        price.
      </p>
    </>
  )
}
