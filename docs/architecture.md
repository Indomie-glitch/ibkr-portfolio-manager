# Architecture

How the IBKR Portfolio Manager fits together, from the big picture down to single actions. Each diagram zooms in one level, like a map going from country to city to street.

1. [The big picture](#1-the-big-picture): the app and everything outside it
2. [Inside the app](#2-inside-the-app): the parts that run on your Mac
3. [Inside the backend](#3-inside-the-backend): Python modules
4. [Inside the frontend](#4-inside-the-frontend): React pages and components
5. [Key flows](#5-key-flows): step by step sequences for the main actions
6. [Where data lives](#6-where-data-lives)

GitHub draws these diagrams automatically. To edit one by hand in draw.io, use Arrange → Insert → Advanced → Mermaid and paste the diagram's code.

> Keep this file current: when a change adds, removes or renames a module, page, endpoint or external service, update the matching diagram in the same PR.

---

## 1. The big picture

Who uses the app, and which outside services it talks to.

```mermaid
flowchart LR
    user(["You<br/>(or a friend)"])

    subgraph mac["Your Mac"]
        app["Portfolio Manager<br/>(Mac app or browser dev version)"]
        gw["IB Gateway<br/>IBKR's own program,<br/>holds the broker login"]
    end

    ibkr[("IBKR servers<br/>accounts, prices, orders")]
    flex[("IBKR Flex Web Service<br/>purchase history report")]
    yahoo[("Yahoo Finance<br/>key stats, news,<br/>company info")]
    funds[("ETF holdings files<br/>State Street, iShares")]
    sec[("SEC EDGAR<br/>US proxy statements,<br/>filings")]
    mops[("Taiwan MOPS<br/>doc.twse.com.tw<br/>annual reports")]
    lists[("Company websites<br/>Apple and Dell<br/>supplier lists (PDF)")]
    asx[("ASX announcements<br/>annual reports, contract<br/>announcements (personal use)")]
    wikidata[("Wikidata + Wikipedia<br/>people's IDs, articles,<br/>photos (Commons)")]
    claude[("Anthropic API<br/>Claude writes the<br/>AI summaries, judges news<br/>sentiment, reads boards<br/>and filings")]
    gh[("GitHub Releases<br/>new app versions")]

    user -->|clicks, types| app
    app -->|"positions, quotes,<br/>orders (API on a local port)"| gw
    gw <-->|"encrypted session<br/>(username + password once)"| ibkr
    app -->|"daily report<br/>(Flex token)"| flex
    app -->|"public data<br/>(yfinance)"| yahoo
    app -->|"index members, weekly<br/>(no key; off by default)"| funds
    app -->|"proxy statements, filings<br/>(contact email)"| sec
    app -->|"annual reports of Taiwan-listed<br/>companies (no key; pipeline only)"| mops
    app -->|"published supplier lists, weekly check<br/>(no key; pipeline only)"| lists
    app -->|"annual reports for boards, on request;<br/>contract announcements, pipeline only<br/>(after you accept ASX's terms)"| asx
    app -->|"who is who, summaries,<br/>photos (no key)"| wikidata
    app -->|"facts sheet, headlines, board pages or filing chunks in,<br/>summary, sentiment, directors or relationships out (API key)"| claude
    app -->|"check for update,<br/>download signed update"| gh
```

**How to read it:** the app never talks to IBKR's servers directly. Everything to do with your account goes through IB Gateway, a program from IBKR that runs next to the app and keeps the logged in session. Yahoo fills in data IBKR doesn't provide, Claude only explains numbers the app has already calculated, and GitHub is only used for updates.

---

## 2. Inside the app

The separate programs running on your Mac, and how they connect. There are two ways to run it.

### Mac app (what friends install)

```mermaid
flowchart TB
    subgraph bundle["Portfolio Manager.app"]
        direction TB
        shell["Tauri shell (Rust)<br/>src-tauri/src/<br/>window, menus, sign in,<br/>settings, updates,<br/>remembered API key (encrypted),<br/>Touch ID for borrowing<br/>and raising the order limit,<br/>links to the browser,<br/>native window material<br/>(Liquid Glass / vibrancy)"]
        ui["React frontend<br/>frontend/src/<br/>everything you see"]
        be["Python backend<br/>backend/ (packed by PyInstaller)<br/>FastAPI on a random free port"]
        ibc["IBC + StdinLauncher (Java)<br/>starts Gateway and types<br/>the login for you"]
    end

    gw["IB Gateway<br/>(installed separately,<br/>port 4012)"]
    disk[("Application Support/<br/>settings.json, lots.sqlite,<br/>summaries.sqlite, news_sentiment.sqlite,<br/>usage.sqlite, risk_prices.sqlite,<br/>indices.sqlite, directors.sqlite, gateway/")]

    shell -->|"opens window, injects<br/>backend URL + token"| ui
    ui -->|"Tauri commands<br/>(sign_in, set_api_key, ...)"| shell
    ui -->|"HTTP + X-App-Token header"| be
    shell -->|"starts it, sends token,<br/>API key and settings over stdin"| be
    shell -->|"starts it, sends username<br/>and password over stdin"| ibc
    ibc -->|launches + logs in| gw
    be -->|"ib_async, client ID 17"| gw
    shell --- disk
    be --- disk
```

### Browser dev version (what you run while building)

```mermaid
flowchart LR
    browser["Browser<br/>localhost:5173<br/>(npm run dev)"] -->|HTTP, no token| be["Python backend<br/>localhost:8000<br/>(uvicorn --reload)"]
    be -->|"ib_async, client ID 1"| gw["IB Gateway<br/>port 4002<br/>(you log in yourself)"]
    env[(".env<br/>API key, Flex token,<br/>IB port, AI model")] -.-> be
```

**How to read it:** in the Mac app, the Rust shell is the boss. It starts the backend and Gateway, passes secrets to them through stdin (a private pipe between two programs, so the secrets are never written to a file), and kills both when you quit. The frontend only ever talks to the backend over HTTP, plus a few direct commands to the Rust shell for things like signing in. In the dev version you start each piece yourself, and settings come from `.env` instead.

**Why the token:** the backend listens on a local port, so other programs on your Mac could call it. The random per-launch token means only the app's own window is accepted.

---

## 3. Inside the backend

`main.py` only creates the app. Each file in `routers/` handles one area of the API (the URLs the frontend calls), and the modules below them do the real work.

```mermaid
flowchart TB
    main["main.py<br/>creates the app, starts<br/>background tasks"]

    subgraph routers["routers/ (the API)"]
        r_app["app.py<br/>/health (connected,<br/>answering)"]
        r_pos["positions.py<br/>/positions /account /quotes<br/>/search /prices /history<br/>/profile /stats /news /performance<br/>/executives"]
        r_flex["flex.py<br/>/lots/status /lots/{id}"]
        r_sum["summaries.py<br/>/summary/... /portfolio-summary/...<br/>/usage"]
        r_trade["trading.py<br/>/trading/status /orders<br/>/orders/preview /stream<br/>cancel, modify,<br/>/trading/borrowing<br/>/trading/order-limit"]
        r_ex["exchange.py<br/>/exchange/rates /exchange/pair<br/>/exchange/history (IDEALPRO)"]
        r_risk["risk.py<br/>/risk /risk/bankruptcy"]
        r_idx["indices.py<br/>/indices /indices/{id}<br/>/indices/{index}/members<br/>/competitors/{id}"]
        r_dir["directors.py<br/>/directors/{id} (GET, POST)<br/>/directors/asx-terms<br/>/people/{id}<br/>/people/profile"]
    end

    subgraph core["Shared"]
        ib_core["ib_core.py<br/>IB connection, contract<br/>info, quotes, price bars"]
        ib_conn["ib_connection.py<br/>connect + reconnect,<br/>client ID clashes"]
        web["web.py<br/>Origin check, SSE streams"]
        cache["cache.py<br/>in-memory cache"]
        cfg["config.py<br/>.env + app settings"]
        guard["secrets_guard.py<br/>masks secrets in errors"]
        names["names.py<br/>tidy company names"]
        fx["fx.py<br/>exchange rates: ledger,<br/>IB forex, Yahoo;<br/>daily rate pairs;<br/>IDEALPRO pairs + rates"]
    end

    subgraph data["Data and AI"]
        yahoo["yahoo.py<br/>yfinance wrapper"]
        trading["trading.py<br/>guardrails, confirmation<br/>tokens, order summaries"]
        borrow["borrowing.py<br/>would a buy borrow?<br/>Block borrowing setting"]
        exch["exchange.py<br/>conversion -> pair order,<br/>checks: never borrows (pure)"]
        lots["lots.py<br/>purchase lots, CGT dates,<br/>daily refresh"]
        flex["flex_report.py<br/>download + parse Flex XML"]
        sfacts["summary_facts.py<br/>stock facts sheet<br/>(every number calculated here)"]
        pfacts["portfolio_facts.py<br/>portfolio facts sheet"]
        ai["ai_summary.py<br/>stock prompt, calls Claude,<br/>streams + checks sections"]
        pai["portfolio_summary.py<br/>portfolio prompt + checks"]
        store["summary_store.py<br/>saved summaries (SQLite)"]
        senti["news_sentiment.py<br/>news good/bad + strength,<br/>saved per article (SQLite)"]
        usage["usage_store.py<br/>tokens + cost of every<br/>Claude call (SQLite)"]
        rdata["risk_data.py<br/>daily closes (SQLite),<br/>base currency returns<br/>per window"]
        rmath["risk.py<br/>risk maths (numpy, pure)"]
        rsec["risk_sections.py<br/>one function per<br/>Risk page section"]
        cons["constituents.py<br/>members of 6 indexes,<br/>weights, market data,<br/>sectors (SQLite), weekly;<br/>seed/indices.json"]
        comp["competitors.py<br/>same industry, widen,<br/>rank in US dollars (pure)"]
        dirs["directors.py<br/>boards read by Claude,<br/>checked against the document<br/>(SQLite); seed/directors.json (US)"]
        dsrc["directors_sources.py<br/>EDGAR proxy, ASX annual report,<br/>board pages only, Wikidata"]
        pdat["person_data.py + wikimedia.py<br/>Wikipedia + Wikidata facts about<br/>executives and directors (SQLite);<br/>seed/persons.json, weekly"]
        secc["sec_client.py<br/>the one EDGAR client: User-Agent,<br/>rate limit, retries, filing lists,<br/>download + SHA-256"]
        mopsc["mops_client.py<br/>the one MOPS client: listings,<br/>English annual reports, download<br/>(3 s apart, retries)"]
        asxc["asx_client.py<br/>the one asx.com.au client: yearly<br/>announcement lists, terms page -> PDF<br/>(3 s apart; pipeline retries)"]
        scg["supply_chain/<br/>supply chain graph schema,<br/>migrations, write helpers,<br/>theme seed (seed/themes.json),<br/>SEC scout (new filings -> queue),<br/>MOPS scout (Taiwan annual reports),<br/>ASX scout (contract announcements,<br/>after ASX's terms; headline rules),<br/>8-K exhibits (material agreements,<br/>financing / employment skipped),<br/>name resolver (names -> tickers, OpenFIGI),<br/>XBRL customer concentration,<br/>published supplier lists<br/>(Apple, Dell; PDF tables, no AI),<br/>document chunker (filings and<br/>PDFs -> chunks),<br/>Reader (chunks -> candidates, Claude),<br/>Verifier (candidates -> verified links),<br/>merge (one link per pair, confidence,<br/>stale / ended, placeholder upgrades),<br/>orchestrator (holdings first, daily pace,<br/>cost estimates, Claude call spacing),<br/>Anthropic account check (pause when<br/>out of credits, resume by itself),<br/>pipeline switches + status<br/>(supply_chain.sqlite; GET/POST /pipeline)"]
        pprof["person_profile.py<br/>one person's page: seats, executive<br/>titles, Wikidata facts (free photos<br/>only), shared boards; local data only"]
        ppl["people.py<br/>same person across companies<br/>(Wikidata ID, or name + the<br/>document naming the company)"]
    end

    main --> routers
    main -->|"keep_connected task"| ib_core
    main -->|"keep_refreshed task"| lots
    main -->|"keep_refreshed task"| cons
    main -->|"keep_checked task"| dirs
    main -->|"weekly task"| pdat
    ib_core --> ib_conn

    r_pos --> ib_core & yahoo & cache & names & senti & fx
    r_trade -.-> fx
    r_risk -.-> fx
    rdata -.->|rate pairs| fx
    fx --> ib_core & yahoo & cache
    r_flex --> lots & ib_core
    r_trade --> trading & borrow & exch & ib_core & web
    r_ex --> exch & fx & ib_core & cache
    r_ex -.->|cash, open orders| r_trade
    r_ex -.->|account| r_pos
    r_sum --> sfacts & pfacts & ai & pai & store & lots & web & usage
    r_sum -.->|reuses| r_pos
    r_risk --> rdata & rsec & cache & ib_core
    rsec --> rmath
    r_risk -.->|reuses| r_pos
    r_sum -.->|D:risk| r_risk
    rdata --> yahoo & rmath
    r_idx --> cons & comp & ib_core & fx
    r_dir --> dirs & ib_core & web & pprof
    pprof --> dirs & pdat & ppl
    r_dir -.->|reuses Yahoo info| r_pos
    dirs --> dsrc & ppl & usage & cons
    pdat --> dirs & dsrc & ppl
    r_pos -.->|records executives| pdat
    dsrc --> secc & asxc
    scg --> cons
    scg --> secc & mopsc & asxc
    r_idx -.->|reuses Yahoo info| r_pos
    cons --> yahoo & names

    lots --> flex
    sfacts --> yahoo
    pfacts --> sfacts
    pai --> ai

    ib_core -->|ib_async| GW[["IB Gateway"]]
    yahoo -->|yfinance| YF[["Yahoo Finance"]]
    flex -->|HTTPS| FX[["Flex Web Service"]]
    cons -->|HTTPS| FUNDS[["ETF holdings files"]]
    mopsc -->|HTTPS| MOPS[["Taiwan MOPS"]]
    asxc -->|HTTPS| ASXW[["asx.com.au"]]
    scg -->|HTTPS| LISTS[["Company websites<br/>(supplier lists)"]]
    ai -->|anthropic SDK| AN[["Anthropic API"]]
    dirs -->|anthropic SDK| AN
    senti -->|anthropic SDK| AN
    scg -->|anthropic SDK| AN
    scg --> usage
    senti --> usage
```

**How to read it:** arrows point from the file that uses something to the file it uses. The important rule in the AI part: `summary_facts.py` and `portfolio_facts.py` calculate every number, and Claude (via `ai_summary.py`) is only allowed to explain them and must cite which fact each point comes from. That is how the summaries avoid made up numbers.

**Background tasks** (started by `main.py` when the server starts):
* `keep_connected`: keeps trying to connect to IB Gateway every 5 seconds, so the backend starts fine even when Gateway isn't running and reconnects after drops.
* `keep_refreshed` (lots.py): downloads the Flex purchase report once a day.
* `keep_checked` (directors.py): every 6 hours, looks for a newer proxy statement or annual report for each board already read (each company at most weekly; no AI) and marks it "newer document available". The bundled `seed/directors.json` (US index members) is merged in at startup.
* `keep_refreshed` (constituents.py): on a fresh install first loads the bundled `seed/indices.json`; then checks every 3 hours: reloads each index's members when its copy is a week old (a failed download keeps the last copy), market cap, P/E and 1-year change daily (Yahoo's screener), then looks up missing sectors and industries on Yahoo one company at a time.

---

## 4. Inside the frontend

`App.jsx` holds the shared data (account, positions, quotes, connection state) and shows one page at a time.

```mermaid
flowchart TB
    main["main.jsx"] --> App["App.jsx<br/>loads account, positions, quotes,<br/>trading status; picks the page"]

    Sidebar --> SidebarWatchlists["SidebarWatchlists.jsx<br/>+ button, rows with counts,<br/>naming, Rename / Delete,<br/>drop stock rows here"]
    App --> Sidebar & Toolbar & SessionBanner & UpdatePrompt & ConnectionMessage & LinkNotice["LinkNotice.jsx<br/>'Couldn't open the link'"]
    App --> Setup["pages/setup/<br/>first run + sign in (Mac app):<br/>Setup.jsx flow, one file per screen"]
    App --> Overview["pages/Overview.jsx"]
    App --> Positions["pages/Positions.jsx"]
    App --> Markets["pages/Markets.jsx"]
    App --> Exchange["pages/Exchange.jsx<br/>cash per currency, rates,<br/>rate chart, What you hold"]
    Exchange --> Convert["ConvertSheet.jsx<br/>from / to, amount, rate, fee,<br/>balances before and after"] --> Confirm
    Exchange --> PriceChart
    Ticket -.->|"Convert AUD to USD<br/>(shortfall)"| Exchange
    App --> Orders["pages/Orders.jsx"]
    App --> Watchlist["pages/Watchlist.jsx<br/>one watchlist: its stocks,<br/>add from search, empty state"]
    App --> Risk["pages/Risk.jsx<br/>command bar, headline tiles,<br/>12 panels, data notes"]
    Risk --> RiskTile["risk/RiskTile.jsx"] & RiskPanel["risk/RiskPanel.jsx<br/>frame: RSK tag, title, ⓘ;<br/>loads its own section"]
    Risk & PipelineSheet --> ShowAllRow["ShowAllRow.jsx + lib/rows.js<br/>first rows, then Show all N;<br/>sort orders"]
    RiskTile & RiskPanel --> InfoButton["risk/InfoButton.jsx<br/>ⓘ + explainer popover"]
    App --> ConPage["pages/ConnectionsPage.jsx<br/>full map, inspector, list<br/>(from 'Open full map')"]
    ConPage --> detail
    ConPage & detail --> PersonPage["pages/PersonPage.jsx<br/>a director's or executive's page:<br/>hero, tiles, roles, other connections<br/>(click a person on the map)"]
    PersonPage --> InfoButton
    App --> Settings["SettingsSheet.jsx + pages/Settings.jsx<br/>(opened from the account menu)"]
    Settings --> PipelineSheet["PipelineSheet.jsx + pipeline/<br/>supply chain pipeline: tiles,<br/>companies, live log<br/>(opened from Settings)"]
    App --> Ticket["OrderTicket.jsx<br/>buy/sell form, live preview"] --> Confirm["OrderConfirm.jsx<br/>review sheet, then 'Order filled'"]

    Overview --> StatCard & PositionsTable & AllocationCard & PortfolioSummaryCard["PortfolioSummaryCard.jsx<br/>AI portfolio summary"]
    PortfolioSummaryCard & detail --> SummaryPanel["detail/SummaryPanel.jsx<br/>AI summary panel shared by<br/>stocks and the portfolio"]
    Positions --> HoldingsList & HoldingDetail
    Markets --> HoldingDetail
    Watchlist --> HoldingDetail
    Markets & Watchlist --> StockRow["StockRow.jsx"]
    Markets & Watchlist & Positions --> MarketFilter["MarketFilter.jsx<br/>All / ASX / US"]
    HoldingDetail --> WatchButton["WatchButton.jsx<br/>Watch menu (PopupMenu)"]

    HoldingDetail["HoldingDetail.jsx<br/>price, chart, your position<br/>(incl. purchase and CGT dates)"] --> PriceChart
    HoldingDetail --> detail["components/detail/<br/>KeyStats, About, News<br/>(with sentiment arrows),<br/>Performance, AI summary,<br/>Connections map<br/>(collapsible sections)"]

    subgraph lib["lib/ + hooks/"]
        api["lib/api.js<br/>every backend call"]
        helpers["lib/format.js, holdings.js,<br/>summaryDiff.js, summarySections.js,<br/>lotCards.js, listPanes.js,<br/>watchlists.js (localStorage store),<br/>orderTicket.js (ticket maths),<br/>exchange.js (conversion maths),<br/>g2.js (continuous corners where<br/>CSS corner-shape is missing)"]
        riskhelpers["lib/riskData.js (one GET /risk<br/>shared by every panel),<br/>riskLayout.js, riskFormat.js,<br/>riskExplainers.js (ⓘ copy)"]
        conhelpers["lib/connections.js (map layout,<br/>filters, tooltips; pure),<br/>connectionsPage.js (inspector, list,<br/>find; pure), connectionTexts.js (ⓘ),<br/>stockNav.js (open a stock or person),<br/>hooks/useConnections.js (data + map),<br/>personPage.js (person page; pure),<br/>personTexts.js (ⓘ)"]
        hooks["hooks/useFetch, useLogin,<br/>useResizableWidth, useStockDrop,<br/>usePrices, useStockSearch,<br/>useMenu, appearance, textSize"]
    end

    subgraph desktop["desktop/ (Mac app only)"]
        tauri["appSession, appGateway,<br/>appApiKey, appSettings,<br/>appUpdater, appWindow,<br/>appLinks, appMaterial"]
    end

    App & Markets & Exchange & Convert & Watchlist & Orders & HoldingDetail & Ticket & Confirm & Settings --> api
    RiskTile & RiskPanel & Risk --> riskhelpers --> api
    detail & ConPage & PersonPage --> conhelpers --> api
    api -->|"HTTP / streams"| BE[["Python backend"]]
    Setup & Settings & UpdatePrompt & LinkNotice --> tauri
    tauri -->|Tauri commands| RS[["Rust shell"]]
```

**How to read it:** pages are the screens in the sidebar; components are the pieces inside them. Every call to the backend goes through `lib/api.js`, so that is the one file to read to see what the frontend asks for. The `desktop/` files only do anything in the Mac app; in the browser they are switched off.

---

## 5. Key flows

Sequence diagrams: read top to bottom. Each arrow is one program asking another for something.

### 5.1 Opening the Mac app and signing in

```mermaid
sequenceDiagram
    actor You
    participant Rust as Tauri shell (Rust)
    participant UI as React frontend
    participant BE as Python backend
    participant IBC as IBC + Gateway
    participant IBKR as IBKR servers

    You->>Rust: open the app
    Rust->>BE: start backend on a free port, send token (stdin)
    Rust->>UI: open window with backend URL + token
    UI->>BE: GET /health (until it answers)
    BE-->>UI: connected: false
    UI->>You: sign in screen (pages/setup/SignInForm.jsx)
    You->>UI: username, password, Paper/Live
    UI->>Rust: sign_in command
    Rust->>IBC: start Gateway, send login (stdin)
    IBC->>IBKR: log in
    IBKR-->>You: approve on IBKR Mobile (live accounts)
    IBKR-->>IBC: logged in
    loop every 5 s (keep_connected)
        BE->>IBC: connect (ib_async)
    end
    IBC-->>BE: connected
    UI->>BE: GET /health
    BE-->>UI: connected: true
    UI->>BE: /account, /positions, /quotes
    UI->>You: Overview
```

### 5.2 Loading a page (e.g. Positions)

```mermaid
sequenceDiagram
    participant UI as React (api.js)
    participant R as routers/positions.py
    participant C as cache.py
    participant IB as ib_core.py → Gateway
    participant Y as yahoo.py → Yahoo

    UI->>R: GET /positions
    R->>IB: ib.portfolio() + contract names
    IB-->>R: holdings
    R-->>UI: JSON list
    UI->>R: GET /history/{id}?range=1M
    R->>C: cached for 60 s?
    alt cached
        C-->>R: bars
    else not cached
        R->>IB: reqHistoricalData
        IB-->>R: bars
    end
    R-->>UI: bars → PriceChart
    UI->>R: GET /stats/{id}, /news/{id} (only open sections)
    R->>Y: yfinance (one call at a time)
    Y-->>R: data (or 502 → that section shows "unavailable")
    R-->>UI: JSON
```

### 5.3 Generating an AI stock summary

```mermaid
sequenceDiagram
    actor You
    participant UI as AiSummarySection
    participant R as routers/summaries.py
    participant F as summary_facts.py
    participant AI as ai_summary.py
    participant Claude as Anthropic API
    participant S as summary_store.py

    You->>UI: Generate
    UI->>R: POST /summary/{id} (stream)
    R->>F: build facts sheet
    F->>F: price, valuation, events, news,<br/>your position + lots (holdings only),<br/>change since last
    F-->>R: facts with ids (D:..., N1...)
    R-->>UI: event: facts
    R->>AI: facts + 10 section prompt<br/>(9, without Your position, for a stock<br/>you don't own, e.g. from Markets)
    AI->>Claude: request (structured output)
    loop each section as it finishes
        Claude-->>AI: partial JSON
        AI->>AI: check citations, flag advice wording
        AI-->>R: section
        R-->>UI: event: section (appears on screen)
    end
    R->>S: save summary (keep last 20)
    R-->>UI: event: done
```

The portfolio summary works the same way, using `portfolio_facts.py` and `portfolio_summary.py` with 8 sections.

### 5.4 Placing an order

```mermaid
sequenceDiagram
    actor You
    participant T as OrderTicket
    participant C as OrderConfirm
    participant R as routers/trading.py
    participant G as trading.py (guardrails)
    participant IB as Gateway

    You->>T: Buy, quantity, price
    T->>R: POST /orders/preview (500 ms after typing stops)
    R->>G: check: whole shares, value ≤ MAX_ORDER_VALUE,<br/>no short selling, connected,<br/>no borrowing (cash in the stock's currency)
    R->>IB: what-if order (nothing is sent)
    IB-->>R: cost, commission, margin
    R->>G: issue single use token<br/>(120 s, these exact numbers)
    R-->>T: preview + token
    You->>T: Review Order
    T->>C: preview + token
    You->>C: Place
    C->>R: POST /orders + token
    R->>G: redeem token, re-check guardrails
    R->>IB: placeOrder
    C->>R: GET /orders/stream
    loop until filled / cancelled
        IB-->>R: status update
        R-->>C: event: order
    end
    C->>You: "Order filled"
```

**Converting currency (the IDEALPRO path):** a conversion is an order on a currency pair, so it goes through the same steps. `GET /exchange/pair` finds IBKR's IDEALPRO contract (IBKR lists each pair one way round, e.g. AUD.USD but USD.SGD, so `fx.idealpro_pair` tries the usual order and then the other) and `exchange.conversion_order` turns "AUD to USD" into SELL AUD or BUY the first currency, in whole units of it. `POST /orders/preview` sees the pair's `CASH` contract and calls `checked_conversion` instead of the stock checks: the rate is IB's MIDPOINT, the order limit is checked in the base currency, and `exchange.check_conversion` refuses anything the cash in the "from" currency can't cover (after open orders, a fee allowance and a 0.5% rate buffer for market buys), whatever Block borrowing says. The what-if, the token, placing, the stream and the Orders page are the stock ones.

**Why the token:** it ties "Place" to the exact preview you saw. A double click, an old preview or changed numbers all fail, because each token works once, for 2 minutes, for one set of numbers.

### 5.5 Auto update

```mermaid
sequenceDiagram
    actor You
    participant Rust as Tauri shell (updater.rs)
    participant UI as UpdatePrompt
    participant GH as GitHub Releases
    participant BE as Backend + Gateway

    Rust->>GH: latest.json (3 s after launch, or menu "Check for Updates…")
    GH-->>Rust: version 0.2.1 available
    Rust->>UI: show prompt + release notes
    You->>UI: Update Now
    Rust->>GH: download .app.tar.gz + .sig
    Rust->>Rust: check signature against built in public key
    Rust->>BE: shutdown_for_update (Gateway, then backend)
    Rust->>Rust: replace app
    Rust->>You: restart into new version
```

### 5.6 Daily purchase history refresh

```mermaid
sequenceDiagram
    participant L as lots.py (keep_refreshed)
    participant F as flex_report.py
    participant Flex as Flex Web Service
    participant DB as lots.sqlite

    loop every 3 h
        L->>L: last success over a day old?
        L->>F: fetch report
        F->>Flex: SendRequest (token, query id)
        loop while "in progress"
            F->>Flex: GetStatement
        end
        Flex-->>F: XML
        F-->>L: lots + trades
        L->>DB: replace stored lots and trades
    end
```

When a stock is opened, `lots_for()` matches these lots to the shares you hold now and works out each lot's CGT discount date (the day after the first anniversary of purchase). The **Purchase date** and **12-month CGT date** cards in Your position fetch them with `GET /lots/{con_id}` (and `GET /lots/status`, to suggest setting up Flex when it isn't), and `lib/lotCards.js` turns them into what the cards say: one purchase, several purchases (lots bought the same day count as one), the next date still to come with the days left, or Unknown.

---

## 6. Where data lives

| Data | Where | Kept |
|---|---|---|
| Account, positions, prices, orders | IBKR, read live through Gateway | never stored by the app |
| Price history, quotes, Yahoo data | backend memory (`cache.py`) | seconds to a day, lost on quit |
| Purchase lots and trades | `lots.sqlite` | refreshed daily |
| Saved AI summaries | `summaries.sqlite` | last 20 per stock, last 20 portfolio |
| News sentiment per article | `news_sentiment.sqlite` | 90 days |
| Claude API usage: tokens and estimated cost per call | `usage.sqlite` | kept (`GET /usage` totals a month) |
| People facts: Wikipedia link, summary, photo and licence, birth year, education, positions and boards, and how each match was made (`person_data.sqlite`; the bundled `seed/persons.json`) | `person_data.sqlite` | new people weekly; skipped people retried after 30 days |
| Supply chain graph (companies, identifiers, documents, relationships, evidence, rejected, jobs, runs, themes, chunk_reads, Reader candidates; [the schema](supply-chain-graph.md)) | `supply_chain.sqlite` | every relationship keeps the evidence it came from; ended links are kept |
| Supply chain pipeline switches (run, paused, monthly budget) | `pipeline_settings.json` next to the database | until changed |
| Downloaded filings the pipeline reads: SEC filings, Taiwan annual reports, ASX announcements (ASX's only after you accept its terms, never in a seed) | `filings/<cik>/<accession>/`, `filings/mops/<code>/`, `filings/asx/<code>/` | kept |
| Boards of directors (each seat with its document, page and quote; Wikidata IDs) and whether you accepted ASX's terms | `directors.sqlite` (US index members from the bundled `seed/directors.json`; ASX boards only when you ask) | until a newer document is read |
| Index members (S&P 500, Nasdaq 100, Dow, ASX 20 / 50 / 200) with weights, market cap, P/E, 1-year change, sectors and industries | `indices.sqlite` (a fresh install starts from the bundled `seed/indices.json`) | members weekly per index, market data daily; the last good copy stays if a download fails |
| Daily closes for the risk analysis (holdings, indexes, exchange rate pairs against the account's currency) | `risk_prices.sqlite` | about 3 years, updated once a day per symbol |
| Returns over past crashes (2008, 2020, 2022) for the stress tests | `risk_prices.sqlite` (table `risk_scenarios`) | kept (fetched once per symbol) |
| App settings (Gateway port, AI model, username) | `settings.json` | until changed |
| Anthropic API key | backend memory (Mac app), plus an encrypted copy (`api_key.enc` + `api_key.secret`, mode 600) only if "Remember key on this Mac" is on; `.env` in dev | until the app quits, or until removed when remembered |
| Flex token | `.env` (dev; no way to enter it in the app yet) | until changed |
| IBKR password | sent to Gateway once, never stored | not kept |
| UI preferences (theme, text size, open sections, recent stocks) | browser localStorage | until cleared |
| Watchlists (names and stocks) | browser localStorage (`watchlists`) | until deleted |

In the Mac app the files live in `~/Library/Application Support/` under the app's id; in dev they live in `data/` at the top of the repo.
