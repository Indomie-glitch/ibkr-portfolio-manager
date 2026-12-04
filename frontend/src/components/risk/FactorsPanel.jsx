import { useState } from 'react'
import { corr, corrColour, factorMoversText, factorsHeadline, pct } from '../../lib/riskFormat.js'
import ShowAllRow from '../ShowAllRow.jsx'

// RSK 06 Hidden factors (Figma 106:1111): one row per factor across the panel (#358): its share of
// the movement, its name and the holdings that follow it most on each side. The holdings' loadings
// on the first two factors (amber with the factor, blue against it) are behind Show all.
export default function FactorsPanel({ section }) {
  const { factors, loadings } = section
  const [open, setOpen] = useState(false)
  if (!factors.length) return <p className="risk-panel-note">{section.note}</p>
  const rows = factors.slice(0, 5)
  // Bars are drawn against the largest share rounded up to the next 5%
  const scale = Math.ceil(Math.max(...rows.map((f) => f.share ?? 0)) * 20) / 20 || 1
  const shown = factors.slice(0, 2)
  return (
    <>
      <div className="risk-headline-block">
        <p className="risk-headline">{factorsHeadline(section)}</p>
        <p className="risk-footnote">Every holding counts equally here, whatever its size.</p>
      </div>
      <div className="risk-factor-list" role="table" aria-label="Share of movement each factor explains">
        {rows.map((f, i) => {
          const movers = factorMoversText(f)
          return (
            <div className="risk-factor-row" role="row" key={f.id}>
              <span role="cell" className={`risk-factor-id ${i < 2 ? 'amber' : ''}`}>
                {f.id}
              </span>
              <span role="cell" className="risk-bar wide" aria-hidden="true">
                <span className={`risk-bar-fill ${i < 2 ? 'amber' : 'muted'}`} style={{ width: `${((f.share ?? 0) / scale) * 100}%` }} />
              </span>
              <span role="cell" className="risk-factor-share">
                {pct(f.share, { decimals: 0 })}
              </span>
              <span role="cell" className="risk-factor-text">
                <span className="risk-factor-name">{f.name}</span>
                {movers && <span className="risk-factor-movers">{movers}</span>}
              </span>
            </div>
          )
        })}
      </div>
      <ShowAllRow total={loadings.length} limit={0} expanded={open} onToggle={() => setOpen(!open)} what="loadings" />
      {open && (
        <div
          className="risk-loadings"
          role="table"
          aria-label="How strongly each holding follows the first two factors"
          style={{ gridTemplateColumns: `44px repeat(${shown.length}, minmax(64px, 110px))` }}
        >
          <span role="row" className="risk-heatmap-row">
            <span role="columnheader" />
            {shown.map((f) => (
              <span role="columnheader" key={f.id} className="risk-loading-head">
                <span className="risk-factor-id amber">{f.id}</span>
                <span className="risk-loading-name">{f.name}</span>
              </span>
            ))}
          </span>
          {loadings.map((row) => (
            <span role="row" className="risk-heatmap-row" key={row.symbol}>
              <span role="rowheader" className="risk-heatmap-label">
                {row.symbol}
              </span>
              {['f1', 'f2'].slice(0, shown.length).map((key) => {
                const value = row[key] ?? 0
                const strong = 0.1 + 0.85 * Math.abs(value) >= 0.75
                return (
                  <span role="cell" key={key} className={`risk-loading ${strong ? 'strong' : ''}`} style={{ background: corrColour(value) }}>
                    {corr(row[key])}
                  </span>
                )
              })}
            </span>
          ))}
        </div>
      )}
      <p className="risk-footnote">
        Each factor is a pattern several holdings share. Moves with: the holdings that follow it most. Against: those
        that tend to go the other way when it moves.
      </p>
    </>
  )
}
