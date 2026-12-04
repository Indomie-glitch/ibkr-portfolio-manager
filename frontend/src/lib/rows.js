// Long lists that show their first rows, then "Show all N" (#354), and the orders that put the rows
// worth seeing first. Pure, so any panel can use them.

// Rows a Risk panel shows before "Show all": the number in the Figma design (Risk / V5A)
export const ROW_LIMIT = 5

export function visibleRows(rows, expanded, limit = ROW_LIMIT) {
  return expanded ? rows : rows.slice(0, limit)
}

// The row's wording, or null when everything already fits. what: an optional noun, for a list that
// is hidden entirely until expanded ("Show all 40 loadings", "Hide loadings")
export function showAllLabel(total, expanded, limit = ROW_LIMIT, what = null) {
  if (total <= limit) return null
  if (expanded) return what ? `Hide ${what}` : 'Show fewer'
  return what ? `Show all ${total} ${what}` : `Show all ${total}`
}

// A sorted copy of rows by value(row). Rows without a number go last, in the order they came.
export function sortRows(rows, value, { descending = false } = {}) {
  const direction = descending ? -1 : 1
  return [...rows].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    if (x == null || y == null) return (x == null) - (y == null)
    return (x - y) * direction
  })
}

// RSK 01: share of the money, largest first
export const byMoneyShare = (rows) => sortRows(rows, (r) => r.weight, { descending: true })

// RSK 04: volatility, highest first
export const byVolatility = (rows) => sortRows(rows, (r) => r.volatility, { descending: true })

// RSK 12: time to sell, slowest first
export const bySellTime = (rows) => sortRows(rows, (r) => r.days, { descending: true })

// RSK 11: Altman Z score, lowest first, so distress and the grey zone lead; unscored rows
// (banks, unavailable) go last
export const byZScore = (rows) => sortRows(rows, (r) => r.score)
