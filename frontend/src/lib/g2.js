// Continuous ("G2" / squircle) corners (#172). A CSS border-radius joins a circular arc to the straight
// edge with a kink in curvature; Apple's corners bend in gradually.
//
// 1. Where the web view supports CSS corner-shape (Chrome today), index.css uses it: borders, shadows and
//    focus rings follow the shape by themselves. The Mac app's WKWebView doesn't yet (checked on macOS 27).
// 2. Otherwise this helper draws the shape for the cards, panels, tiles, sheets and menus in G2_SELECTOR: the
//    element's background, backdrop blur and border move to a ::before that is clipped to squirclePath() (the
//    border as an SVG stroke). Only that layer is clipped, so children, pop-overs, outside shadows and focus
//    rings (which keep the plain border-radius, a soft shadow doesn't show the difference) are untouched.
//    Everything else (buttons, rows, small chips) keeps border-radius from the shared scale --r-1..4.

export const SMOOTHING = 0.6 // Figma's "corner smoothing" for iOS / macOS

// Cards, panels, tiles, sheets and menus that get the drawn shape. Their background (not the element) is clipped,
// so children, pop-overs, shadows and focus rings are untouched. Only surfaces whose background doesn't change
// on hover belong here (the fill is read once, and again on a theme change or resize).
export const G2_SELECTOR = [
  '.stat-card', '.card', '.chart-card', '.allocation-card', '.position-stat', '.return-tile', '.ai-summary-card',
  '.estimates', '.callout', '.not-owned', '.borrow-warning', '.error', '.session-banner', '.session-page-note',
  '.connection-card', '.settings-group', '.orders-table', '.risk-tile', '.risk-panel', '.person-photo',
  '.setup-box', '.setup-tip', '.update-dialog', '.pipeline-empty',
  '.sheet', '.settings-sheet', '.pipeline-sheet', '.account-menu', '.popup-menu', '.add-stock-popover',
  '.history-popover', '.link-notice', '.risk-explainer',
].join(',')

const rad = (deg) => (deg * Math.PI) / 180

// The numbers of one corner (the figma-squircle construction, equal radius on all corners)
export function cornerParams(radius, smoothing, budget) {
  const s0 = Math.min(smoothing, budget / radius - 1)
  const p = Math.min((1 + smoothing) * radius, budget)
  const arc = 90 * (1 - s0)
  const arcSection = Math.sin(rad(arc / 2)) * radius * Math.SQRT2
  const alpha = (90 - arc) / 2
  const p3p4 = radius * Math.tan(rad(alpha / 2))
  const beta = 45 * s0
  const c = p3p4 * Math.cos(rad(beta))
  const d = c * Math.tan(rad(beta))
  const b = (p - arcSection - c - d) / 3
  return { p, a: 2 * b, b, c, d, arcSection }
}

const fix = (n) => Number(n.toFixed(3))

// SVG path of a w × h rectangle with continuous corners; `inset` shrinks it evenly (for a stroke)
export function squirclePath(width, height, radius, smoothing = SMOOTHING, inset = 0) {
  const w = width - 2 * inset
  const h = height - 2 * inset
  const r = Math.max(0, Math.min(radius - inset, w / 2, h / 2))
  if (r < 0.5) return `M ${inset} ${inset} h ${w} v ${h} h ${-w} Z`
  const { p, a, b, c, d, arcSection: s } = cornerParams(r, smoothing, Math.min(w, h) / 2)
  // One corner as relative segments, heading right then down; each next corner turns the vectors a quarter
  const turn = (k, [x, y]) => (k === 0 ? [x, y] : k === 1 ? [-y, x] : k === 2 ? [-x, -y] : [y, -x])
  const corner = (k) => {
    const t = (x, y) => turn(k, [x, y]).map(fix).join(' ')
    return `c ${t(a, 0)} ${t(a + b, 0)} ${t(a + b + c, d)} a ${fix(r)} ${fix(r)} 0 0 1 ${t(s, s)} c ${t(d, c)} ${t(d, b + c)} ${t(d, a + b + c)}`
  }
  return [
    `M ${fix(inset + p)} ${fix(inset)}`, `L ${fix(inset + w - p)} ${fix(inset)}`, corner(0),
    `L ${fix(inset + w)} ${fix(inset + h - p)}`, corner(1),
    `L ${fix(inset + p)} ${fix(inset + h)}`, corner(2),
    `L ${fix(inset)} ${fix(inset + p)}`, corner(3), 'Z',
  ].join(' ')
}

// ---------- applying it in the page (not tested: needs a browser) ----------

const SIDES = ['Top', 'Right', 'Bottom', 'Left']

function strokeImage(width, height, radius, line, color) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<path d="${squirclePath(width, height, radius, SMOOTHING, line / 2)}" fill="none" stroke="${color}" stroke-width="${line}"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// What the helper sets inline: taken off before reading the design's own values, put back after
const OWN = ['background-color', 'background-image', 'backdrop-filter', '-webkit-backdrop-filter', 'border-color', 'border-width', 'position',
  ...SIDES.map((s) => `padding-${s.toLowerCase()}`)]

function apply(el) {
  OWN.forEach((p) => el.style.removeProperty(p))
  const css = getComputedStyle(el)
  const radius = parseFloat(css.borderTopLeftRadius) || 0
  const widths = SIDES.map((s) => parseFloat(css[`border${s}Width`]) || 0)
  const line = widths[0]
  const w = el.offsetWidth
  const h = el.offsetHeight
  // Only even borders (none, or all four sides the same) can be drawn as one stroke
  if (!w || !h || radius < 1 || widths.some((x) => x !== line)) {
    el.classList.remove('g2-path')
    return
  }
  const fillColor = css.backgroundColor
  const fillImage = css.backgroundImage
  const backdrop = css.backdropFilter && css.backdropFilter !== 'none' ? css.backdropFilter : css.webkitBackdropFilter || 'none'
  const set = (k, v) => el.style.setProperty(k, v)
  set('--g2-clip', `path("${squirclePath(w, h, radius)}")`)
  set('--g2-stroke', line ? strokeImage(w, h, radius, line, css.borderTopColor) : 'none')
  set('--g2-fill-color', fillColor)
  set('--g2-fill-image', fillImage)
  set('--g2-backdrop', backdrop)
  // The border moves into the padding (same size), so the drawn background covers exactly the box
  if (line) {
    SIDES.forEach((s) => set(`padding-${s.toLowerCase()}`, `${(parseFloat(css[`padding${s}`]) || 0) + line}px`))
    set('border-width', '0')
  }
  set('background-color', 'transparent')
  set('background-image', 'none')
  set('backdrop-filter', 'none')
  set('-webkit-backdrop-filter', 'none')
  if (css.position === 'static') set('position', 'relative')
  el.classList.add('g2-path')
}

export function installG2(root = document) {
  const html = root.documentElement
  const forced = new URLSearchParams(location.search).get('g2') === 'path'
  if (!forced && CSS.supports('corner-shape', 'squircle')) {
    html.classList.add('g2-native')
    return
  }
  const seen = new WeakSet()
  const sizes = new ResizeObserver((entries) => entries.forEach((e) => apply(e.target)))
  const watch = (el) => {
    if (seen.has(el)) return
    seen.add(el)
    sizes.observe(el)
  }
  const scan = (node) => {
    if (node.nodeType !== 1) return
    if (node.matches(G2_SELECTOR)) watch(node)
    node.querySelectorAll(G2_SELECTOR).forEach(watch)
  }
  scan(root.body)
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(scan))).observe(root.body, { childList: true, subtree: true })
  // A new theme changes the border colours: draw them again
  new MutationObserver(() => root.querySelectorAll('.g2-path').forEach(apply)).observe(html, { attributes: true, attributeFilter: ['data-theme'] })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => root.querySelectorAll('.g2-path').forEach(apply))
}
