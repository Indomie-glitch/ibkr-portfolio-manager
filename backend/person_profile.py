"""One person's profile page (#281): what the app already knows about them, put together.

Nothing is fetched here. The pieces come from:
- directors.sqlite (#113): their board seats among the boards read so far (role, start year, committees,
  the other boards the document lists), and the people who sit beside them on those boards;
- person_data.sqlite (#280): the Wikidata match for them (or why they were skipped) and its facts
  (Wikipedia summary, birth year, education, positions, employers, photo with its licence);
- person_data.sqlite's executives table (#112, Yahoo): executive titles and year born.

A person is asked for by the company they were found at (market, symbol) and their name, as the
Connections map has them. Seats at other companies are only added on a real link: the same Wikidata ID,
or one document naming the other company (directors.also_on), never the same name alone.
A photo is only passed on when its licence is free (CC or public domain).
"""
import json

import directors
import people
import person_data

CO_DIRECTOR_LIMIT = 12


def _person_row(conn, market, symbol, name, key):
    """The person_data result for this person at this company. collect_people keeps the first spelling it
    met ("Timothy D. Cook" from Yahoo or "Tim Cook" from the proxy), so the key can differ: then the
    loose name match at the same company decides."""
    row = conn.execute("SELECT * FROM persons WHERE market = ? AND symbol = ? AND match_key = ?", (market, symbol, key)).fetchone()
    if row:
        return row
    for other in conn.execute("SELECT * FROM persons WHERE market = ? AND symbol = ?", (market, symbol)).fetchall():
        if people.same_name_loosely(name, other["name"]):
            return other
    return None


def _executive(conn, market, symbol, name):
    """{title, year_born, company} when Yahoo lists this person as an executive of the company."""
    row = conn.execute("SELECT company, people FROM executives WHERE market = ? AND symbol = ?", (market, symbol)).fetchone()
    if row is None:
        return None
    for e in json.loads(row["people"] or "[]"):
        if people.match_key(e["name"]) == people.match_key(name) or people.same_name_loosely(name, e["name"]):
            return {"title": e.get("title"), "year_born": e.get("year_born"), "company": row["company"], "name": e["name"]}
    return None


def _seat_role(seat, row):
    return {
        "market": row["market"], "symbol": row["symbol"], "company_name": row["company_name"], "kind": "director",
        "role": seat["role"], "independent": seat["independent"], "leaving": seat["leaving"],
        "appointed_year": seat["appointed_year"], "age": seat["age"], "committees": seat["committees"],
        "document": {"title": row["title"], "filed": row["filed"], "url": directors.link_for(dict(row), seat["location"])},
    }


SEAT_SQL = """SELECT s.*, d.company_name, d.title, d.filed, d.url, d.pdf_url FROM seats s
              JOIN documents d ON d.market = s.market AND d.symbol = s.symbol"""


def _seats(conn, market, symbol, key, wikidata_id):
    """Their seats: at this company, plus other companies linked by Wikidata ID or by a document naming them."""
    rows = conn.execute(SEAT_SQL + " WHERE s.market = ? AND s.symbol = ? AND s.match_key = ?", (market, symbol, key)).fetchall() if key else []
    found = {(r["market"], r["symbol"]): r for r in rows}
    if rows:
        first = directors._seat(rows[0])
        links, _ = directors.also_on(first, market, symbol, rows[0]["company_name"], conn)
        for link in links:
            more = conn.execute(SEAT_SQL + " WHERE s.market = ? AND s.symbol = ? AND (s.match_key = ? OR s.wikidata_id = ?)",
                                (link["market"], link["symbol"], key, first["wikidata_id"] or "")).fetchone()
            if more:
                found.setdefault((more["market"], more["symbol"]), more)
    if wikidata_id:
        for r in conn.execute(SEAT_SQL + " WHERE s.wikidata_id = ?", (wikidata_id,)).fetchall():
            found.setdefault((r["market"], r["symbol"]), r)
    return list(found.values())


def _co_directors(conn, seat_rows, key):
    """People beside them on a board who also sit on another board read so far:
    [{name, person_id, at: {market, symbol, company_name}, also: {market, symbol, company_name, role}}]."""
    own = {(r["market"], r["symbol"]) for r in seat_rows}
    found = []
    for r in seat_rows:
        for other in conn.execute(SEAT_SQL + " WHERE s.market = ? AND s.symbol = ? AND s.match_key IS NOT ?",
                                  (r["market"], r["symbol"], key)).fetchall():
            seat = directors._seat(other)
            links, _ = directors.also_on(seat, r["market"], r["symbol"], r["company_name"], conn)
            for link in links:
                if (link["market"], link["symbol"]) in own:
                    continue  # a board this person sits on too: already in their roles
                found.append({
                    "name": seat["name"], "person_id": seat["wikidata_id"] or f"{r['market']}:{r['symbol']}:{seat['match_key']}",
                    "role": seat["role"],
                    "at": {"market": r["market"], "symbol": r["symbol"], "company_name": r["company_name"]},
                    "also": {k: link[k] for k in ("market", "symbol", "company_name", "role")},
                })
                if len(found) >= CO_DIRECTOR_LIMIT:
                    return found
    return found


def _facts(row):
    """The stored facts, with the photo only when its licence lets it be shown."""
    if row is None:
        return None
    f = person_data._facts_row(row)
    photo = ({"url": f["photo_url"], "page": f["photo_page"], "licence": f["photo_licence"], "artist": f["photo_artist"]}
             if f["photo_free"] and f["photo_url"] else None)
    return {k: f[k] for k in ("wikipedia_url", "summary", "birth_year", "education", "positions", "employers", "boards")} | {"photo": photo}


def profile(market, symbol, name):
    """Everything known about a person found at (market, symbol) under `name`. Always answers: a person
    nobody has looked up yet still gets their name (lookup status not_checked) and whatever roles we have."""
    key = people.match_key(name)
    with person_data._connect() as pconn:
        row = _person_row(pconn, market, symbol, name, key) if key else None
        wikidata_id = row["wikidata_id"] if row else None
        with directors._connect() as dconn:
            seat_rows = _seats(dconn, market, symbol, key, wikidata_id)
            if not wikidata_id:
                wikidata_id = next((r["wikidata_id"] for r in seat_rows if r["wikidata_id"]), None)
                if wikidata_id:  # the board data knows them: their other seats by that ID too
                    seat_rows = _seats(dconn, market, symbol, key, wikidata_id)
            seats = [directors._seat(r) for r in seat_rows]
            co = _co_directors(dconn, seat_rows, key) if key else []
        facts = pconn.execute("SELECT * FROM facts WHERE wikidata_id = ?", (wikidata_id,)).fetchone() if wikidata_id else None

        # Executive titles: at this company, and wherever else the same Wikidata ID was matched
        companies = {(market, symbol)} | {(r["market"], r["symbol"]) for r in seat_rows}
        if wikidata_id:
            companies |= {(r["market"], r["symbol"]) for r in pconn.execute("SELECT market, symbol FROM persons WHERE wikidata_id = ?", (wikidata_id,))}
        executive_roles = []
        for m, s in sorted(companies):
            found = _executive(pconn, m, s, name)
            if found:
                executive_roles.append({"market": m, "symbol": s, "company_name": found["company"], "kind": "executive",
                                        "title": found["title"], "year_born": found["year_born"]})

    roles = [_seat_role(seat, r) for seat, r in zip(seats, seat_rows)]
    other_boards = []
    for seat, r in zip(seats, seat_rows):
        for text in seat["other_boards"]:
            if text not in (b["text"] for b in other_boards):
                other_boards.append({"text": text, "listed_by": {"market": r["market"], "symbol": r["symbol"]}})
    lookup = ({"status": row["status"], "reason": row["reason"], "method": row["method"]} if row
              else {"status": "not_checked", "reason": None, "method": None})
    return {
        "name": seats[0]["name"] if seats else name, "market": market, "symbol": symbol, "wikidata_id": wikidata_id,
        "person_id": wikidata_id or f"{market}:{symbol}:{key}" if key else None,
        "lookup": lookup, "facts": _facts(facts),
        "roles": roles + executive_roles, "other_boards": other_boards, "co_directors": co,
    }
