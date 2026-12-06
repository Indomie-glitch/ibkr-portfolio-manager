// The person page (#281, Figma Person / V1 143:1165): what it shows, worked out from GET /people/profile
// (the boards read from company documents, Yahoo's executives, the Wikidata facts) and your holdings.
// Pure, so it's tested without a browser (personPage.test.js). Nothing here is guessed: a figure with
// no source (shares held, director trades, where they live) isn't shown at all.
import { ROLE_WORDS, companyKey, heldCompany, initials, isFormerBoard, listWords, marketOf, parseBoardEntry } from './connections.js'

export { initials }

// What the page needs to ask for a person, from a node on the Connections map: the company they were
// found at and their name (GET /people/profile), plus the stock the map is about, for the back key
export function personRef(node, stock) {
  const { executive, director } = node.info ?? {}
  const name = executive?.name ?? director?.name
  if (!name) return null
  return {
    name, market: stock.market, symbol: stock.symbol, title: executive?.title ?? null,
    role: director?.role ?? null, stock,
  }
}

export function isPersonNode(node) {
  return node?.kind === 'executive' || node?.kind === 'director'
}

// The holding a listed company is ({ market, symbol }), or null
export function ownedListing(market, symbol, holdings) {
  return holdings.find((h) => h.symbol === symbol && marketOf(h) === market) ?? null
}

// "Commonwealth Bank of Australia Limited" -> "Commonwealth Bank of Australia"
export function shortCompany(name) {
  return (name ?? '').replace(/,?\s+(limited|ltd\.?|inc\.?|incorporated|corporation|corp\.?|plc)$/i, '').trim()
}

const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text)

// "Coles Group (October 2020–October 2023)" -> { start: 2020, end: 2023 }
function yearsIn(text) {
  const years = (text ?? '').match(/\b(19|20)\d\d\b/g)?.map(Number) ?? []
  return { start: years[0] ?? null, end: years.length > 1 ? years.at(-1) : null }
}

export function yearsText(row) {
  if (row.current) return row.start ? `${row.start} – now` : 'now'
  if (row.start || row.end) return `${row.start ?? '?'} – ${row.end ?? '?'}`
  return 'past'
}

// The same company under two spellings: equal once legal words are dropped, or one starting the other
export function sameCompany(a, b) {
  const ka = companyKey(a)
  const kb = companyKey(b)
  if (ka.length < 3 || kb.length < 3) return false
  return ka === kb || (Math.min(ka.length, kb.length) >= 8 && (ka.startsWith(kb) || kb.startsWith(ka)))
}

const BOARD_WORDS = /\b(director|board|chair|chairman|chairwoman|trustee|non-executive)\b/i

/**
 * The roles panel: one row per role, current first (yours first), then past, newest first.
 * { key, chip, name, company (as written, for matching), role, start, end, current, board, mine, source, open }
 * open: { market, symbol } (a listed company, opened through its search result) or { con_id } (a holding).
 * Sources: the boards read (listed, with tickers), Yahoo's executives (listed), the other boards a
 * document names (no ticker: only a holding can be opened) and Wikidata's positions held.
 */
export function profileRoles(profile, holdings = []) {
  const rows = []
  const known = [] // companies already in the table, so a company isn't listed twice

  for (const r of profile?.roles ?? []) {
    const held = ownedListing(r.market, r.symbol, holdings)
    const board = r.kind === 'director'
    rows.push({
      key: `${r.kind}:${r.market}:${r.symbol}`, chip: r.symbol, name: shortCompany(r.company_name) || r.symbol, company: r.company_name ?? r.symbol,
      role: board ? `${ROLE_WORDS[r.role] ?? 'Director'}${r.leaving ? ' (retiring)' : ''}` : (r.title ?? 'Executive'),
      start: board ? r.appointed_year ?? null : null, end: null, current: true, board, mine: Boolean(held),
      source: board ? 'document' : 'yahoo', open: held ? { con_id: held.con_id } : { market: r.market, symbol: r.symbol },
    })
    known.push(r.company_name)
  }
  const covered = (name) => known.some((k) => sameCompany(k, name))

  for (const b of profile?.other_boards ?? []) {
    const entry = parseBoardEntry(b.text)
    if (!entry.name || covered(entry.name)) continue
    const former = isFormerBoard(entry)
    const held = heldCompany(entry.name, holdings)
    const { start, end } = former ? yearsIn(entry.role) : { start: null, end: null }
    rows.push({
      key: `named:${entry.name}`, chip: held?.symbol ?? 'ORG', name: shortCompany(entry.name), company: entry.name,
      role: former ? 'Director' : capital(entry.role ?? 'Director'), start, end, current: !former, board: true,
      mine: Boolean(held) && !former, source: 'document', open: held ? { con_id: held.con_id } : null,
    })
    known.push(entry.name)
  }

  for (const p of profile?.facts?.positions ?? []) {
    if (!p.of || covered(p.of)) continue
    const held = heldCompany(p.of, holdings)
    rows.push({
      key: `wikidata:${p.position}:${p.of}`, chip: held?.symbol ?? 'ORG', name: shortCompany(p.of), company: p.of, role: capital(p.position),
      start: p.start ?? null, end: p.end ?? null, current: !p.end, board: BOARD_WORDS.test(p.position),
      mine: Boolean(held) && !p.end, source: 'wikidata', open: held ? { con_id: held.con_id } : null,
    })
  }

  return rows.sort((a, b) =>
    b.current - a.current || b.mine - a.mine || (b.end ?? b.start ?? 0) - (a.end ?? a.start ?? 0))
}

/**
 * The three tiles: { boards, holdings, years }, each { value, sub, tone }. Shares held has no source
 * (the documents read don't give holdings, and director trades aren't collected), so it isn't a tile.
 */
export function profileTiles(rows, now = new Date().getFullYear()) {
  const boards = rows.filter((r) => r.board && r.current)
  // Listed: a ticker is known (a board read, or a named board that is one of your holdings)
  const listed = boards.filter((r) => r.chip !== 'ORG').length
  const other = boards.length - listed
  const yours = [...new Set(rows.filter((r) => r.current && r.mine).map((r) => r.chip))]
  const starts = rows.filter((r) => r.board && r.start).map((r) => r.start)
  const first = starts.length ? Math.min(...starts) : null
  return {
    boards: {
      value: String(boards.length),
      sub: boards.length === 0 ? 'No current board seats on record'
        : [listed ? `${listed} listed` : null, other ? `${other} other` : null].filter(Boolean).join(', '),
    },
    holdings: {
      value: String(yours.length), tone: yours.length ? 'amber' : undefined,
      sub: yours.length ? listWords(yours) : 'None of your holdings',
    },
    years: {
      value: first ? String(Math.max(0, now - first)) : '—',
      sub: first ? `First board seat on record in ${first}` : 'No start years on record',
    },
  }
}

// "Director of Commonwealth Bank · Chief Financial Officer of Apple": the current roles, up to two
export function headline(rows) {
  const current = rows.filter((r) => r.current)
  if (!current.length) return rows.length ? 'Past roles only' : 'No roles on record'
  return current.slice(0, 2).map((r) => `${r.role} of ${r.name}`).join(' · ')
}

// The hero's paragraph: the Wikipedia summary, or one put together from the roles
export function about(profile, rows) {
  const summary = profile?.facts?.summary
  if (summary) return { text: summary, url: profile.facts.wikipedia_url ?? null, fromWikipedia: true }
  const parts = []
  const current = rows.filter((r) => r.current && r.source !== 'wikidata')
  const [lead, ...more] = current
  if (lead) parts.push(`${lead.role} of ${lead.name}${lead.start ? ` since ${lead.start}` : ''}.`)
  const boards = more.filter((r) => r.board).map((r) => r.name)
  if (boards.length) parts.push(`Also on the board${boards.length > 1 ? 's' : ''} of ${listWords(boards.slice(0, 4))}${boards.length > 4 ? ` and ${boards.length - 4} more` : ''}.`)
  const jobs = more.filter((r) => !r.board).map((r) => `${r.role} of ${r.name}`)
  if (jobs.length) parts.push(`${listWords(jobs)}.`)
  return { text: parts.join(' '), url: profile?.facts?.wikipedia_url ?? null, fromWikipedia: false }
}

// The text built from roles can repeat the headline word for word (one role): then it is left out (#377)
export function repeatsHeadline(aboutResult, headlineText) {
  const plain = (t) => (t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return !aboutResult.fromWikipedia && Boolean(headlineText) && plain(aboutResult.text) === plain(headlineText)
}

// Born: Wikidata's birth year, else Yahoo's year born, else about the document's year minus their age
export function bornText(profile) {
  if (profile?.facts?.birth_year) return String(profile.facts.birth_year)
  const yahoo = (profile?.roles ?? []).find((r) => r.year_born)
  if (yahoo) return String(yahoo.year_born)
  const seat = (profile?.roles ?? []).find((r) => r.age && r.document?.filed)
  return seat ? `c. ${Number(seat.document.filed.slice(0, 4)) - seat.age}` : null
}

// The hero's quick facts: [label, value, mono]. Only what has a source: no "based in" or "background"
export function heroFacts(profile) {
  const facts = []
  const born = bornText(profile)
  if (born) facts.push(['Born', born, true])
  const education = profile?.facts?.education ?? []
  if (education.length) facts.push(['Education', education.slice(0, 2).join('; '), false])
  const employers = profile?.facts?.employers ?? []
  if (employers.length) facts.push(['Worked for', employers.slice(0, 3).join(', '), false])
  return facts
}

// "chair", "managing director and CEO", or "a director"
function roleOf(role) {
  const words = ROLE_WORDS[role]
  return !words || role === 'director' ? 'a director' : words[0].toLowerCase() + words.slice(1)
}

/**
 * The "Other connections" panel: [{ kind, text, chip, mine, open }], the ones touching your holdings first.
 * Shared board: someone beside them on a board who is also on another board read (a link the documents
 * make). Committees: from the documents. Wikidata boards: boards Wikidata lists that aren't in the roles.
 */
export function otherConnections(profile, rows, holdings = []) {
  const out = []
  const seen = new Set()
  for (const c of profile?.co_directors ?? []) {
    const id = `${c.name}:${c.also.market}:${c.also.symbol}`
    if (seen.has(id)) continue
    seen.add(id)
    const held = ownedListing(c.also.market, c.also.symbol, holdings)
    out.push({
      kind: 'SHARED BOARD', mine: Boolean(held), chip: c.also.symbol,
      text: `Sits on the ${shortCompany(c.at.company_name)} board with ${c.name}, who is also ${roleOf(c.also.role)} of ${shortCompany(c.also.company_name)}`,
      open: held ? { con_id: held.con_id } : { market: c.also.market, symbol: c.also.symbol },
    })
  }
  const committees = (profile?.roles ?? []).filter((r) => r.committees?.length)
  if (committees.length) {
    out.push({
      kind: 'COMMITTEES', mine: false, chip: null, open: null,
      text: committees.map((r) => `${listWords(r.committees)} at ${shortCompany(r.company_name)}`).join('. '),
    })
  }
  const listed = (profile?.facts?.boards ?? []).filter((b) => !rows.some((r) => sameCompany(r.company, b)))
  if (listed.length) {
    out.push({ kind: 'WIKIDATA BOARDS', mine: false, chip: null, open: null, text: `Wikidata also lists them on the board of ${listWords(listed.slice(0, 5))}` })
  }
  return out.sort((a, b) => b.mine - a.mine)
}

export function holdingsBadge(tiles) {
  const n = Number(tiles.holdings.value)
  return n > 0 ? `ON ${n} OF YOUR HOLDINGS` : null
}

const SKIP_WORDS = {
  ambiguous: 'more than one person on Wikidata has this name, so none was picked',
  no_company_evidence: 'someone with this name is on Wikidata, but nothing ties them to the company',
  no_candidate: 'nobody with this name was found on Wikidata',
  no_name: 'a one-word name can’t be matched safely',
}

// Why there's no Wikipedia summary, in a sentence (null when there is one)
export function lookupNote(profile) {
  if (profile?.facts?.summary) return null
  const { status, reason } = profile?.lookup ?? {}
  if (status === 'skipped') return `No Wikipedia article: ${SKIP_WORDS[reason] ?? 'the match wasn’t certain'}. Built from their roles.`
  if (status === 'matched') return profile.facts ? 'Matched on Wikidata, which has no English Wikipedia summary. Built from their roles.' : 'Matched on Wikidata; its facts arrive with the next weekly check.'
  return 'Not looked up on Wikidata yet: the weekly check does that. Built from their roles.'
}

// "Photo: A. Photographer · CC BY-SA 4.0", for the credit under a free photo
export function photoCredit(photo) {
  if (!photo) return null
  return `Photo: ${photo.artist ? `${photo.artist.replace(/<[^>]*>/g, '').trim()} · ` : ''}${photo.licence ?? 'free licence'}`
}

// The sources line under the page: only the ones this page used
export function sourcesText(profile) {
  const s = []
  if ((profile?.roles ?? []).some((r) => r.kind === 'director')) s.push('COMPANY DOCUMENTS')
  if ((profile?.roles ?? []).some((r) => r.kind === 'executive')) s.push('YAHOO FINANCE')
  if (profile?.facts) s.push('WIKIDATA')
  if (profile?.facts?.summary) s.push('WIKIPEDIA')
  return s.length ? `SOURCES: ${s.join(' · ')}` : 'NO SOURCES YET: NAME FROM THE CONNECTIONS MAP'
}

// Toolbar back key: where the page was opened from
export function backLabel(from) {
  if (!from?.stock) return 'Back'
  return from.page === 'connections' ? `${from.stock.symbol} connections` : from.stock.symbol
}
