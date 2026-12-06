// The person page (#281, Figma Person / V1 143:1165): an IMDb style page for a director or executive,
// opened from the Connections map (a click in a stock's section, a double click or Open profile on the
// full page). Built from GET /people/profile; the maths and wording are in lib/personPage.js.
import { useContext, useMemo, useState } from 'react'
import { SectionLoading } from '../components/detail/DisclosureSection.jsx'
import InfoButton from '../components/risk/InfoButton.jsx'
import { useFetch } from '../hooks/useFetch.js'
import { fetchPersonProfile, searchStocks } from '../lib/api.js'
import { matchSearchResult } from '../lib/connections.js'
import {
  about,
  headline,
  heroFacts,
  holdingsBadge,
  initials,
  lookupNote,
  otherConnections,
  photoCredit,
  profileRoles,
  profileTiles,
  repeatsHeadline,
  sourcesText,
  yearsText,
} from '../lib/personPage.js'
import { PERSON_EXPLAINERS } from '../lib/personTexts.js'
import { StockNavContext } from '../lib/stockNav.js'

function Chip({ children, mine }) {
  return <span className={`con-chip ${mine ? 'mine' : ''}`}>{children}</span>
}

function Tile({ label, tile, explainer }) {
  return (
    <div className="risk-tile person-tile">
      <p className="risk-label">{label}</p>
      <p className={`risk-tile-value ${tile.tone ?? ''}`}>{tile.value}</p>
      <p className="risk-tile-sub">{tile.sub}</p>
      <span className="risk-tile-info">
        <InfoButton text={explainer} />
      </span>
    </div>
  )
}

function PanelHeader({ code, title, explainer, right }) {
  return (
    <div className="con-header">
      <span className="risk-code">{code}</span>
      <span className="con-type">{title}</span>
      <InfoButton text={explainer} />
      <div className="spacer" />
      <span className="con-count">{right}</span>
    </div>
  )
}

function Hero({ profile, start, rows, badge }) {
  const name = profile?.name ?? start.name
  const photo = profile?.facts?.photo
  const text = about(profile, rows)
  const note = profile ? lookupNote(profile) : null
  const facts = heroFacts(profile)
  const headlineText = profile ? headline(rows) : (start.title ?? '')
  const showAbout = Boolean(text.text) && !repeatsHeadline(text, headlineText)
  return (
    <div className="person-hero">
      <figure className="person-photo-box">
        {photo ? (
          <img className="person-photo" src={photo.url} alt={name} />
        ) : (
          <div className="person-photo person-initials" aria-hidden="true">
            {initials(name)}
          </div>
        )}
        {photo && (
          <figcaption>
            <a href={photo.page} target="_blank" rel="noreferrer">
              {photoCredit(photo)}
            </a>
          </figcaption>
        )}
      </figure>
      <div className="person-hero-text">
        <div className="person-name-row">
          <h2 className="person-name">{name}</h2>
          {badge && <span className="person-badge">{badge}</span>}
          <InfoButton text={PERSON_EXPLAINERS.about} />
        </div>
        <p className="person-headline">{headlineText}</p>
        {showAbout && <p className="person-about">{text.text}</p>}
        <p className="person-source">
          {text.fromWikipedia ? 'From Wikipedia' : note}
          {text.url && (
            <>
              {' · '}
              <a href={text.url} target="_blank" rel="noreferrer">
                {text.fromWikipedia ? 'Read more ↗' : 'Wikipedia ↗'}
              </a>
            </>
          )}
        </p>
        {facts.length > 0 && (
          <dl className="person-facts">
            {facts.map(([label, value, mono]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className={mono ? 'mono' : ''}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}

function RolesPanel({ rows, onOpen, opening }) {
  return (
    <div className="risk-panel person-panel">
      <PanelHeader code="PPL 01" title="ROLES" explainer={PERSON_EXPLAINERS.roles} right="CURRENT AND PAST" />
      <div className="person-role-row head" role="row">
        <span className="p-company">COMPANY</span>
        <span className="p-role">ROLE</span>
        <span className="grow" />
        <span className="p-years">YEARS</span>
      </div>
      {rows.length === 0 && <p className="con-hint">No roles on record for this person yet.</p>}
      {rows.map((r) => {
        const content = (
          <>
            <span className="p-company">
              <Chip mine={r.mine}>{r.chip}</Chip>
              <span className="p-company-name" title={r.name}>
                {r.name}
              </span>
            </span>
            <span className="p-role" title={r.role}>
              {r.role}
            </span>
            <span className="grow" />
            <span className="p-years">{yearsText(r)}</span>
          </>
        )
        const cls = `person-role-row ${r.mine ? 'mine' : ''} ${r.current ? '' : 'past'}`
        return r.open ? (
          <button key={r.key} type="button" className={`${cls} openable`} onClick={() => onOpen(r.open)} title={`Open ${r.name}`}>
            {content}
          </button>
        ) : (
          <div key={r.key} className={cls} role="row">
            {content}
          </div>
        )
      })}
      {opening?.error && <p className="con-hint error">{opening.error}</p>}
      <p className="con-hint">Click a company to open its stock page. Organisations without a ticker show their name only.</p>
    </div>
  )
}

function OtherPanel({ items, onOpen }) {
  return (
    <div className="risk-panel person-panel">
      <PanelHeader code="PPL 02" title="OTHER CONNECTIONS" explainer={PERSON_EXPLAINERS.other} right="WORTH KNOWING" />
      {items.length === 0 && <p className="con-hint">Nothing else on record: no shared boards, committees or other boards found.</p>}
      {items.map((item, i) => (
        <div key={i} className={`person-other-row ${item.mine ? 'mine' : ''}`} role="row">
          <span className="p-kind">{item.kind}</span>
          <span className="p-text">{item.text}</span>
          <span className="grow" />
          {item.chip &&
            (item.open ? (
              <button type="button" className="person-chip-button" onClick={() => onOpen(item.open)} aria-label={`Open ${item.chip}`}>
                <Chip mine={item.mine}>{item.chip}</Chip>
              </button>
            ) : (
              <Chip mine={item.mine}>{item.chip}</Chip>
            ))}
        </div>
      ))}
    </div>
  )
}

// start: { name, market, symbol, title } from the map node, shown while the profile loads
function PersonPage({ start }) {
  const { holdings, openStock } = useContext(StockNavContext)
  const [opening, setOpening] = useState(null)
  const key = `${start.market}:${start.symbol}:${start.name}`
  const { data: profile, error, loading } = useFetch(() => fetchPersonProfile(start), key)

  const rows = useMemo(() => profileRoles(profile, holdings), [profile, holdings])
  const tiles = useMemo(() => profileTiles(rows), [rows])
  const others = useMemo(() => otherConnections(profile, rows, holdings), [profile, rows, holdings])

  // A holding opens on Positions; any other listed company is found by its symbol first
  async function open(target) {
    if (!openStock) return
    if (target.con_id) {
      openStock({ con_id: target.con_id })
      return
    }
    setOpening({ symbol: target.symbol, error: null })
    try {
      const found = matchSearchResult(await searchStocks(target.symbol), target.symbol, target.market)
      if (!found) throw new Error(`${target.symbol} wasn’t found on ${target.market === 'ASX' ? 'the ASX' : 'a US exchange'}.`)
      setOpening(null)
      openStock(found)
    } catch (err) {
      setOpening({ symbol: target.symbol, error: err.message })
    }
  }

  return (
    <div className="page-body risk-page person-page">
      <Hero profile={profile} start={start} rows={rows} badge={profile ? holdingsBadge(tiles) : null} />
      {error && <p className="con-hint error">The profile couldn’t be loaded: {error}</p>}
      {loading && !profile ? (
        <SectionLoading lines={4} />
      ) : (
        profile && (
          <>
            <div className="person-tiles">
              <Tile label="CURRENT BOARDS" tile={tiles.boards} explainer={PERSON_EXPLAINERS.boards} />
              <Tile label="YOUR HOLDINGS" tile={tiles.holdings} explainer={PERSON_EXPLAINERS.holdings} />
              <Tile label="YEARS ON BOARDS" tile={tiles.years} explainer={PERSON_EXPLAINERS.years} />
            </div>
            <div className="person-panels">
              <RolesPanel rows={rows} onOpen={open} opening={opening} />
              <OtherPanel items={others} onOpen={open} />
            </div>
            <p className="risk-data-notes person-notes">{sourcesText(profile)}</p>
          </>
        )
      )}
    </div>
  )
}

export default PersonPage
