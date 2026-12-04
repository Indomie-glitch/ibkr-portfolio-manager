import { useMemo, useRef, useState } from 'react'
import {
  HEATMAP_TOP,
  corr,
  corrColour,
  correlationGroupsLine,
  describeAverage,
  describePair,
  heatmapSymbols,
  pairFinder,
  pairTooltip,
} from '../../lib/riskFormat.js'

// RSK 03 Correlation (Figma 106:912): a grid from −1 (blue) through 0 to +1 (amber), with the
// diagonal greyed, a scale, three callouts and a hover explanation per pair. By default the 10
// largest holdings with numbers; All shows every holding, colour only, in clustered order so groups
// that move together show as blocks (#357). The groups are named in a line above the grid.
export default function CorrelationPanel({ section, period }) {
  const { symbols, matrix, pairs } = section
  const [all, setAll] = useState(false)
  const [hover, setHover] = useState(null) // { x, y, left, top }
  const gridRef = useRef(null)
  const findPair = useMemo(() => pairFinder(pairs), [pairs])
  const position = useMemo(() => new Map(symbols.map((s, i) => [s, i])), [symbols])
  const shown = heatmapSymbols(section, all)
  const dense = all && symbols.length > HEATMAP_TOP
  const value = (x, y) => matrix[position.get(x)][position.get(y)]

  function show(event, x, y) {
    const cell = event.currentTarget
    const grid = gridRef.current
    const right = cell.offsetLeft + cell.offsetWidth + 8
    // To the right of the cell, or to its left when there's no room
    const left = right + 240 > grid.offsetWidth ? Math.max(0, cell.offsetLeft - 248) : right
    setHover({ x, y, left, top: cell.offsetTop })
  }

  const hovered = hover && findPair(hover.x, hover.y)
  const most = section.most_related
  const least = section.least_related
  return (
    <>
      {symbols.length > HEATMAP_TOP && (
        <div className="risk-period-keys" role="group" aria-label="Holdings shown">
          {[
            [false, `Top ${HEATMAP_TOP}`],
            [true, `All ${symbols.length}`],
          ].map(([key, label]) => (
            <button
              key={label}
              type="button"
              className={`risk-period-key ${all === key ? 'active' : ''}`}
              aria-pressed={all === key}
              onClick={() => {
                setAll(key)
                setHover(null)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {section.groups && <p className="risk-groups-line">{correlationGroupsLine(section.groups)}</p>}
      <div
        className={`risk-heatmap ${dense ? 'dense' : ''}`}
        ref={gridRef}
        role="table"
        aria-label="Correlation of daily returns between each pair of holdings"
        style={{ gridTemplateColumns: `44px repeat(${shown.length}, minmax(0, ${dense ? '1fr' : '72px'}))` }}
        onMouseLeave={() => setHover(null)}
      >
        <span role="row" className="risk-heatmap-row">
          <span role="columnheader" />
          {shown.map((s) => (
            <span role="columnheader" key={s} className={`risk-heatmap-head ${dense ? 'visually-hidden' : ''}`}>
              {s}
            </span>
          ))}
        </span>
        {shown.map((x) => (
          <span role="row" className="risk-heatmap-row" key={x}>
            <span role="rowheader" className="risk-heatmap-label">
              {x}
            </span>
            {shown.map((y) => {
              if (x === y) {
                return (
                  <span role="cell" key={y} className="risk-heatmap-cell self" aria-label={`${x} with itself`}>
                    {dense ? '' : '1.00'}
                  </span>
                )
              }
              const v = value(x, y)
              const pair = findPair(x, y)
              const active = hover?.x === x && hover?.y === y
              return (
                <span
                  role="cell"
                  key={y}
                  className={`risk-heatmap-cell ${active ? 'active' : ''}`}
                  style={{ background: corrColour(v) }}
                  aria-label={`${x} and ${y} ${corr(v)}. ${pair ? pairTooltip(pair, period) : ''}`}
                  onMouseEnter={(e) => show(e, x, y)}
                >
                  {dense ? '' : corr(v)}
                </span>
              )
            })}
          </span>
        ))}
        {hovered && (
          <div className="risk-heatmap-tooltip" style={{ left: hover.left, top: hover.top }} aria-hidden="true">
            <p className="risk-heatmap-tooltip-title">{`${hovered.a} and ${hovered.b}  ${corr(hovered.correlation)}`}</p>
            <p>{pairTooltip(hovered, period)}</p>
          </div>
        )}
      </div>
      <div className="risk-scale">
        <span>−1 opposite</span>
        <span className="risk-scale-bar" aria-hidden="true" />
        <span>+1 together</span>
      </div>
      {most && (
        <div className="risk-callouts">
          <div>
            <p className="risk-small-caps tight">Most related</p>
            <p className="risk-callout-value amber">{`${most.a} · ${most.b}  ${corr(most.correlation)}`}</p>
            <p className="risk-callout-note">{describePair(most.correlation)}</p>
          </div>
          <div>
            <p className="risk-small-caps tight">Least related</p>
            <p className="risk-callout-value">{`${least.a} · ${least.b}  ${corr(least.correlation)}`}</p>
            <p className="risk-callout-note">{describePair(least.correlation)}</p>
          </div>
          <div>
            <p className="risk-small-caps tight">Average</p>
            <p className="risk-callout-value">{corr(section.average)}</p>
            <p className="risk-callout-note">{describeAverage(section.average)}</p>
          </div>
        </div>
      )}
    </>
  )
}
