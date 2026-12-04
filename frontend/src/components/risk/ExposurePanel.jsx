import { exposureFootnote, exposureSegments, pct } from '../../lib/riskFormat.js'

const GROUPS = [
  ['currency', 'Currency'],
  ['market', 'Market'],
  ['sector', 'Sector'],
]

// One stacked bar with its legend; segments and colours from exposureSegments (the allocation
// palette, then grey for "Other")
function Split({ title, parts }) {
  const segments = exposureSegments(parts)
  return (
    <div className="risk-split">
      <p className="risk-bar-label">{title}</p>
      <div className="risk-stacked" role="img" aria-label={`${title}: ${segments.map((p) => `${p.name} ${pct(p.share)}`).join(', ')}`}>
        {segments.map((p) => (
          <span key={p.name} style={{ flexGrow: p.share, background: p.colour }} />
        ))}
      </div>
      <div className="risk-split-legend">
        {segments.map((p) => (
          <span key={p.name} title={p.members?.map((m) => `${m.name} ${pct(m.share)}`).join(', ')}>
            <span className="risk-swatch" style={{ background: p.colour }} />
            <span className="risk-split-name">{p.name}</span>
            <span className="risk-split-value">{pct(p.share)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

// RSK 02 Exposure (Figma 106:845): the holdings split by currency, market and sector
export default function ExposurePanel({ section, meta }) {
  return (
    <>
      {GROUPS.map(([key, title]) => (
        <Split key={key} title={title} parts={section[key]} />
      ))}
      <p className="risk-footnote">{exposureFootnote(section, meta)}</p>
    </>
  )
}
