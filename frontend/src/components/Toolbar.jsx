import { useLayoutEffect, useRef } from 'react'
import { useListCollapsed, toggleList } from '../hooks/useResizableWidth.js'
import { RefreshIcon, SidebarIcon } from './icons.jsx'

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
function Toolbar({ title, subtitle, loading, onRefresh, listKey, back }) {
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
