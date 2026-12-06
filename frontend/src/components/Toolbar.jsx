import { useLayoutEffect, useRef } from 'react'
import { useListCollapsed, toggleList } from '../hooks/useResizableWidth.js'
import { ClockIcon, LiveIcon, PaperIcon, RefreshIcon, SidebarIcon } from './icons.jsx'

// The account badge's tooltip: whether orders are possible and the order limit
function tradingTitle(trading) {
  if (!trading.can_trade) return trading.reason
  const limit = trading.max_order_value.toLocaleString(undefined, { maximumFractionDigits: 0 })
  const real = trading.account === 'live' ? ' Orders use real money.' : ''
  return `Connected to your ${trading.account_label.toLowerCase()}.${real} Orders up to ${limit} in the account's currency.`
}

// A small coloured circle with an icon that widens on hover or keyboard focus to show its label (#377)
function StatusChip({ tone, icon, label, title }) {
  return (
    <span className={`status-chip ${tone}`} tabIndex={0} role="status" aria-label={label} title={title}>
      <span className="status-chip-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="status-chip-label" aria-hidden="true">
        {label}
      </span>
    </span>
  )
}

// Shows or hides the page's list (Positions, Markets); ⌘⌥S does the same (#91)
function ListToggle({ listKey }) {
  const collapsed = useListCollapsed(listKey)
  const label = collapsed ? 'Show list' : 'Hide list'
  return (
    <button
      type="button"
      className="glass-circle"
      aria-label={label}
      aria-pressed={!collapsed}
      title={`${label} (⌘⌥S)`}
      onClick={() => toggleList(listKey)}
    >
      <SidebarIcon />
    </button>
  )
}

// The theme is set in Settings → Appearance only (as in Figma, the toolbar has no theme control)
function Toolbar({ title, subtitle, loading, onRefresh, trading, listKey, back }) {
  // The toolbar floats over the page (content scrolls under its glass); pages leave this much room at the top
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    const set = () => document.documentElement.style.setProperty('--toolbar-h', `${el.offsetHeight}px`)
    set()
    const watch = new ResizeObserver(set)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return (
    <header ref={ref} className="toolbar" data-tauri-drag-region>
      {listKey && <ListToggle listKey={listKey} />}
      {back && (
        <button type="button" className="toolbar-back" onClick={back.onClick} aria-label={`Back to ${back.label}`}>
          <span aria-hidden="true">‹</span> {back.label}
        </button>
      )}
      <div>
        <h1 className="toolbar-title">{title}</h1>
        <p className="toolbar-subtitle">{subtitle}</p>
      </div>
      <div className="spacer" />
      {trading && trading.account !== 'unknown' && (
        <StatusChip
          tone={trading.account}
          icon={trading.account === 'live' ? <LiveIcon /> : <PaperIcon />}
          label={trading.account_label}
          title={tradingTitle(trading)}
        />
      )}
      <StatusChip
        tone="delayed"
        icon={<ClockIcon />}
        label="Delayed data"
        title="IB prices are delayed about 15 minutes without a market data subscription"
      />
      <button
        type="button"
        className={`glass-circle ${loading ? 'loading' : ''}`}
        onClick={onRefresh}
        disabled={loading}
        aria-label="Refresh"
        title={loading ? 'Refreshing…' : 'Refresh'}
      >
        <RefreshIcon />
      </button>
    </header>
  )
}

export default Toolbar
