import { showAllLabel } from '../lib/rows.js'

// "Show all N" / "Show fewer" under a long list; nothing when the list fits (lib/rows.js)
export default function ShowAllRow({ total, limit, expanded, onToggle, what }) {
  const label = showAllLabel(total, expanded, limit, what)
  if (!label) return null
  return (
    <button type="button" className="show-all-row" aria-expanded={expanded} onClick={onToggle}>
      {label}
    </button>
  )
}
