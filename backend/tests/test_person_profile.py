"""Tests for the person page's data (#281, person_profile.py): roles from the boards read and Yahoo's
executives, links to other boards only on real evidence, Wikidata facts with the photo only when its
licence is free, and a page for someone nobody has looked up. Every store is a temp file."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("PORTFOLIO_DATA_DIR", tempfile.mkdtemp())

from fastapi.testclient import TestClient  # noqa: E402

import directors  # noqa: E402
import people  # noqa: E402
import person_data as pdata  # noqa: E402
import person_profile  # noqa: E402

DOC = {"source": "asx", "kind": "Annual Report", "title": "Annual Report 2026", "url": "https://example.com/r", "filed": "2026-08-13"}


def seat(name, role="director", year=2019, committees=(), other_boards=(), wikidata_id=None, leaving=False):
    return {"name": name, "match_key": people.match_key(name), "role": role, "independent": True, "leaving": leaving,
            "appointed_year": year, "age": 64, "committees": list(committees), "other_boards": list(other_boards),
            "location": None, "quote": None, "wikidata_id": wikidata_id, "wikipedia_url": None}


FACTS = {"wikipedia_url": "https://en.wikipedia.org/wiki/Jane_Calder", "summary": "Australian company director.",
         "photo_url": "https://upload.wikimedia.org/jc.jpg", "photo_page": "https://commons.wikimedia.org/wiki/File:JC.jpg",
         "photo_licence": "CC BY-SA 4.0", "photo_artist": "A. Photographer", "photo_free": True, "birth_year": 1961,
         "education": ["University of Sydney"], "positions": [{"position": "chief operating officer", "of": "Rio Tinto", "start": 2005, "end": 2013}],
         "employers": ["Rio Tinto"], "boards": ["BHP Group"]}


class ProfileCase(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        for module, name in ((pdata, "person_data.sqlite"), (directors, "directors.sqlite")):
            patcher = mock.patch.object(module, "DB_PATH", Path(self.folder.name) / name)
            patcher.start()
            self.addCleanup(patcher.stop)

    def board(self, symbol, company, *seats):
        directors.save("ASX", symbol, {**DOC, "company_name": company}, list(seats))

    def matched(self, symbol, name, qid, facts=FACTS):
        with pdata._connect() as conn:
            pdata.save_person(conn, {"market": "ASX", "symbol": symbol, "match_key": people.match_key(name), "name": name, "kind": "director"},
                              {"status": "matched", "method": "company_link", "detail": "", "wikidata_id": qid})
            if facts:
                pdata.save_facts(conn, qid, facts)


class RolesTests(ProfileCase):
    def test_seats_linked_by_a_document_naming_the_other_company(self):
        self.board("CBA", "Commonwealth Bank of Australia", seat("Jane Calder", committees=["Remuneration"], other_boards=["BHP Group Limited", "Orica Limited (2014–2020)"]))
        self.board("BHP", "BHP Group Limited", seat("Jane Calder", role="chair", year=2021))
        p = person_profile.profile("ASX", "CBA", "Jane Calder")
        self.assertEqual([(r["symbol"], r["role"], r["appointed_year"]) for r in p["roles"]], [("CBA", "director", 2019), ("BHP", "chair", 2021)])
        self.assertEqual(p["roles"][0]["committees"], ["Remuneration"])
        self.assertEqual([b["text"] for b in p["other_boards"]], ["BHP Group Limited", "Orica Limited (2014–2020)"])
        self.assertEqual(p["person_id"], "ASX:CBA:jane calder")

    def test_the_same_name_alone_is_not_the_same_person(self):
        self.board("CBA", "Commonwealth Bank of Australia", seat("Jane Calder"))
        self.board("WBC", "Westpac Banking Corporation", seat("Jane Calder"))
        p = person_profile.profile("ASX", "CBA", "Jane Calder")
        self.assertEqual([r["symbol"] for r in p["roles"]], ["CBA"])

    def test_seats_linked_by_wikidata_and_the_executive_title(self):
        self.board("CBA", "Commonwealth Bank of Australia", seat("Matt Comyn", role="managing_director_ceo", wikidata_id="Q9"))
        self.board("AGL", "AGL Energy", seat("Matthew Comyn", wikidata_id="Q9"))
        pdata.record_executives("ASX", "CBA", "Commonwealth Bank of Australia",
                                [{"name": "Mr. Matthew Comyn", "title": "MD, CEO & Director", "year_born": 1976}])
        p = person_profile.profile("ASX", "CBA", "Matt Comyn")
        self.assertEqual(p["wikidata_id"], "Q9")
        self.assertEqual(sorted(r["symbol"] for r in p["roles"] if r["kind"] == "director"), ["AGL", "CBA"])
        [exec_role] = [r for r in p["roles"] if r["kind"] == "executive"]
        self.assertEqual((exec_role["symbol"], exec_role["title"], exec_role["year_born"]), ("CBA", "MD, CEO & Director", 1976))

    def test_an_executive_only_person(self):
        pdata.record_executives("US", "AAPL", "Apple Inc.", [{"name": "Kevan Parekh", "title": "CFO", "year_born": 1972}])
        p = person_profile.profile("US", "AAPL", "Kevan Parekh")
        self.assertEqual([(r["kind"], r["title"]) for r in p["roles"]], [("executive", "CFO")])
        self.assertEqual(p["lookup"]["status"], "not_checked")
        self.assertIsNone(p["facts"])

    def test_people_beside_them_who_sit_on_other_boards(self):
        self.board("CBA", "Commonwealth Bank of Australia", seat("Jane Calder"), seat("Helen Marsh", role="chair", other_boards=["Telstra Group Limited"]))
        self.board("TLS", "Telstra Group Limited", seat("Helen Marsh"))
        [co] = person_profile.profile("ASX", "CBA", "Jane Calder")["co_directors"]
        self.assertEqual((co["name"], co["at"]["symbol"], co["also"]["symbol"]), ("Helen Marsh", "CBA", "TLS"))


class FactsTests(ProfileCase):
    def test_facts_and_a_free_photo(self):
        self.board("CBA", "Commonwealth Bank of Australia", seat("Jane Calder"))
        self.matched("CBA", "Jane Calder", "Q1")
        p = person_profile.profile("ASX", "CBA", "Jane Calder")
        self.assertEqual(p["lookup"], {"status": "matched", "reason": None, "method": "company_link"})
        self.assertEqual(p["facts"]["birth_year"], 1961)
        self.assertEqual(p["facts"]["photo"], {"url": FACTS["photo_url"], "page": FACTS["photo_page"], "licence": "CC BY-SA 4.0", "artist": "A. Photographer"})

    def test_a_photo_without_a_free_licence_is_never_passed_on(self):
        self.board("CBA", "Commonwealth Bank of Australia", seat("Jane Calder"))
        self.matched("CBA", "Jane Calder", "Q1", {**FACTS, "photo_free": False, "photo_licence": "Fair use"})
        p = person_profile.profile("ASX", "CBA", "Jane Calder")
        self.assertIsNone(p["facts"]["photo"])
        self.assertNotIn("upload.wikimedia.org", str(p))

    def test_a_spelling_stored_by_the_other_source_still_finds_the_match(self):
        self.matched("CBA", "Matthew Comyn", "Q9")
        self.assertEqual(person_profile.profile("ASX", "CBA", "Matt Comyn")["wikidata_id"], "Q9")

    def test_skipped_people_say_why(self):
        with pdata._connect() as conn:
            pdata.save_person(conn, {"market": "ASX", "symbol": "CBA", "match_key": "jane calder", "name": "Jane Calder"},
                              {"status": "skipped", "reason": "ambiguous"})
        p = person_profile.profile("ASX", "CBA", "Jane Calder")
        self.assertEqual((p["lookup"]["status"], p["lookup"]["reason"], p["facts"]), ("skipped", "ambiguous", None))

    def test_nobody_known_still_gets_a_page(self):
        p = person_profile.profile("ASX", "CBA", "Cher")
        self.assertEqual((p["name"], p["roles"], p["person_id"], p["lookup"]["status"]), ("Cher", [], None, "not_checked"))


class RouteTests(ProfileCase):
    def test_route(self):
        import main
        self.board("CBA", "Commonwealth Bank of Australia", seat("Jane Calder"))
        client = TestClient(main.app)
        answer = client.get("/people/profile", params={"market": "ASX", "symbol": "cba", "name": "Jane Calder"})
        self.assertEqual(answer.status_code, 200)
        self.assertEqual(answer.json()["roles"][0]["symbol"], "CBA")
        self.assertEqual(client.get("/people/profile", params={"market": "LSE", "symbol": "X", "name": "A B"}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
