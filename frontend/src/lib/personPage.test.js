// The person page's helpers (#281). Run with: npm test
import { describe, expect, test } from 'vitest'
import {
  about,
  backLabel,
  bornText,
  headline,
  heroFacts,
  holdingsBadge,
  isPersonNode,
  lookupNote,
  repeatsHeadline,
  otherConnections,
  personRef,
  photoCredit,
  profileRoles,
  profileTiles,
  sameCompany,
  shortCompany,
  sourcesText,
  yearsText,
} from './personPage.js'

const holdings = [
  { con_id: 1, symbol: 'CBA', name: 'Commonwealth Bank of Austral', exchange: 'ASX' },
  { con_id: 2, symbol: 'BHP', name: 'BHP Group Ltd', exchange: 'ASX' },
]

const profile = {
  name: 'Jane Calder', market: 'ASX', symbol: 'CBA', wikidata_id: 'Q1',
  lookup: { status: 'matched', reason: null, method: 'company_link' },
  facts: {
    wikipedia_url: 'https://en.wikipedia.org/wiki/Jane_Calder', summary: 'Australian company director.', birth_year: 1961,
    education: ['University of Sydney'], employers: ['Rio Tinto'], boards: ['BHP Group', 'Orica'],
    positions: [
      { position: 'chief operating officer', of: 'Rio Tinto', start: 2005, end: 2013 },
      { position: 'director', of: 'Commonwealth Bank of Australia', start: 2019, end: null },
    ],
    photo: null,
  },
  roles: [
    { kind: 'director', market: 'ASX', symbol: 'CBA', company_name: 'Commonwealth Bank of Australia', role: 'director', appointed_year: 2019,
      leaving: false, committees: ['Remuneration'], age: 64, document: { filed: '2026-08-13' } },
    { kind: 'director', market: 'ASX', symbol: 'BHP', company_name: 'BHP Group Limited', role: 'chair', appointed_year: 2021, leaving: false, committees: [] },
  ],
  other_boards: [
    { text: 'BHP Group Limited', listed_by: { market: 'ASX', symbol: 'CBA' } },
    { text: 'Arts Trust (Trustee)', listed_by: { market: 'ASX', symbol: 'CBA' } },
    { text: 'Orica Limited (2014–2020)', listed_by: { market: 'ASX', symbol: 'CBA' } },
  ],
  co_directors: [
    { name: 'Helen Marsh', role: 'chair', at: { market: 'ASX', symbol: 'CBA', company_name: 'Commonwealth Bank of Australia' },
      also: { market: 'ASX', symbol: 'TLS', company_name: 'Telstra Group Limited', role: 'chair' } },
  ],
}

describe('from the map', () => {
  test('a person node gives what the page asks for', () => {
    const stock = { con_id: 9, symbol: 'CBA', market: 'ASX' }
    const node = { kind: 'executive', info: { executive: { name: 'Matt Comyn', title: 'CEO' }, director: null } }
    expect(personRef(node, stock)).toEqual({ name: 'Matt Comyn', market: 'ASX', symbol: 'CBA', title: 'CEO', role: null, stock })
    expect(isPersonNode(node)).toBe(true)
    expect(isPersonNode({ kind: 'competitor' })).toBe(false)
    expect(personRef({ kind: 'index', info: {} }, stock)).toBeNull()
  })

  test('the back key says where you came from', () => {
    expect(backLabel({ page: 'connections', stock: { symbol: 'CBA' } })).toBe('CBA connections')
    expect(backLabel({ page: 'positions', stock: { symbol: 'CBA' } })).toBe('CBA')
    expect(backLabel(null)).toBe('Back')
  })
})

describe('roles', () => {
  const rows = profileRoles(profile, holdings)

  test('current first, yours first, no company twice', () => {
    expect(rows.map((r) => [r.chip, r.name, r.role, yearsText(r)])).toEqual([
      ['BHP', 'BHP Group', 'Chair', '2021 – now'],
      ['CBA', 'Commonwealth Bank of Australia', 'Director', '2019 – now'],
      ['ORG', 'Arts Trust', 'Trustee', 'now'],
      ['ORG', 'Orica', 'Director', '2014 – 2020'],
      ['ORG', 'Rio Tinto', 'Chief operating officer', '2005 – 2013'],
    ])
  })

  test('holdings open by con_id, other listed companies by symbol, unlisted not at all', () => {
    expect(rows[0].open).toEqual({ con_id: 2 })
    const other = profileRoles({ roles: [{ kind: 'director', market: 'ASX', symbol: 'WBC', company_name: 'Westpac', role: 'director' }] }, holdings)
    expect(other[0]).toMatchObject({ mine: false, open: { market: 'ASX', symbol: 'WBC' } })
    expect(rows.find((r) => r.name === 'Arts Trust').open).toBeNull()
  })

  test('an executive title and a retiring director', () => {
    const r = profileRoles({ roles: [
      { kind: 'executive', market: 'US', symbol: 'AAPL', company_name: 'Apple Inc.', title: 'CFO' },
      { kind: 'director', market: 'US', symbol: 'INTC', company_name: 'Intel Corporation', role: 'director', leaving: true },
    ] }, [])
    expect(r.map((x) => [x.role, x.board, yearsText(x)])).toEqual([['CFO', false, 'now'], ['Director (retiring)', true, 'now']])
  })

  test('company names', () => {
    expect(shortCompany('Commonwealth Bank of Australia Limited')).toBe('Commonwealth Bank of Australia')
    expect(sameCompany('Commonwealth Bank of Austral', 'Commonwealth Bank of Australia')).toBe(true)
    expect(sameCompany('Orica', 'Origin Energy')).toBe(false)
  })
})

describe('tiles', () => {
  test('boards, your holdings and years', () => {
    const tiles = profileTiles(profileRoles(profile, holdings), 2026)
    expect(tiles.boards).toEqual({ value: '3', sub: '2 listed, 1 other' })
    expect(tiles.holdings).toEqual({ value: '2', tone: 'amber', sub: 'BHP and CBA' })
    expect(tiles.years).toEqual({ value: '12', sub: 'First board seat on record in 2014' })
    expect(holdingsBadge(tiles)).toBe('ON 2 OF YOUR HOLDINGS')
  })

  test('nothing on record', () => {
    const tiles = profileTiles([], 2026)
    expect(tiles.boards.sub).toBe('No current board seats on record')
    expect(tiles.holdings).toEqual({ value: '0', tone: undefined, sub: 'None of your holdings' })
    expect(tiles.years).toEqual({ value: '—', sub: 'No start years on record' })
    expect(holdingsBadge(tiles)).toBeNull()
  })
})

describe('hero', () => {
  const rows = profileRoles(profile, holdings)

  test('headline, Wikipedia text and facts', () => {
    expect(headline(rows)).toBe('Chair of BHP Group · Director of Commonwealth Bank of Australia')
    expect(about(profile, rows)).toEqual({ text: 'Australian company director.', url: profile.facts.wikipedia_url, fromWikipedia: true })
    expect(heroFacts(profile)).toEqual([['Born', '1961', true], ['Education', 'University of Sydney', false], ['Worked for', 'Rio Tinto', false]])
    expect(lookupNote(profile)).toBeNull()
  })

  test('no Wikipedia match: built from the roles, and says why', () => {
    const plain = { ...profile, facts: null, lookup: { status: 'skipped', reason: 'ambiguous' } }
    const r = profileRoles(plain, holdings)
    expect(about(plain, r).text).toBe('Chair of BHP Group since 2021. Also on the boards of Commonwealth Bank of Australia and Arts Trust.')
    expect(about(plain, r).fromWikipedia).toBe(false)
    expect(lookupNote(plain)).toContain('more than one person')
    expect(lookupNote({ lookup: { status: 'not_checked' } })).toContain('Not looked up')
    expect(bornText(plain)).toBe('c. 1962')
    expect(heroFacts({ roles: [] })).toEqual([])
    expect(headline([])).toBe('No roles on record')
  })

  test('photo credit without the HTML Commons puts in artist names', () => {
    expect(photoCredit({ artist: '<a href="x">A. Photographer</a>', licence: 'CC BY-SA 4.0' })).toBe('Photo: A. Photographer · CC BY-SA 4.0')
    expect(photoCredit(null)).toBeNull()
  })
})

describe('other connections', () => {
  test('shared boards, committees and boards only Wikidata lists', () => {
    const items = otherConnections(profile, profileRoles(profile, holdings), holdings)
    expect(items.map((i) => [i.kind, i.text, i.chip, i.mine])).toEqual([
      ['SHARED BOARD', 'Sits on the Commonwealth Bank of Australia board with Helen Marsh, who is also chair of Telstra Group', 'TLS', false],
      ['COMMITTEES', 'Remuneration at Commonwealth Bank of Australia', null, false],
    ])
    expect(items[0].open).toEqual({ market: 'ASX', symbol: 'TLS' })
  })

  test('a board Wikidata lists that is not in the roles', () => {
    const p = { ...profile, co_directors: [], roles: [], other_boards: [], facts: { ...profile.facts, positions: [], boards: ['Qantas'] } }
    expect(otherConnections(p, profileRoles(p, []), [])).toEqual([
      { kind: 'WIKIDATA BOARDS', mine: false, chip: null, open: null, text: 'Wikidata also lists them on the board of Qantas' },
    ])
  })
})

test('sources say only what was used', () => {
  expect(sourcesText(profile)).toBe('SOURCES: COMPANY DOCUMENTS · WIKIDATA · WIKIPEDIA')
  expect(sourcesText({ roles: [] })).toBe('NO SOURCES YET: NAME FROM THE CONNECTIONS MAP')
})

describe('repeatsHeadline', () => {
  test('is true when the built text is the headline again', () => {
    expect(repeatsHeadline({ text: 'Co-Founder of Acme AG.', fromWikipedia: false }, 'Co-Founder of Acme AG')).toBe(true)
  })
  test('is false for a Wikipedia summary or a longer text', () => {
    expect(repeatsHeadline({ text: 'Co-Founder of Acme AG', fromWikipedia: true }, 'Co-Founder of Acme AG')).toBe(false)
    expect(repeatsHeadline({ text: 'Co-Founder of Acme AG. Also on the board of Beta.', fromWikipedia: false }, 'Co-Founder of Acme AG')).toBe(false)
  })
})
