"""Currency conversion on IDEALPRO (#332): pair direction, the order a conversion becomes, the
checks, and that a conversion never borrows."""
import asyncio
import unittest
from types import SimpleNamespace
from unittest import mock

import config
import exchange
import fx
import trading

PAPER = {"can_trade": True, "reason": None, "max_order_value": 10_000, "limit_setting": "Settings > Trading"}


class PairDirectionTest(unittest.TestCase):
    def test_market_order_of_pairs(self):
        for a, b, expected in (("AUD", "USD", ("AUD", "USD")), ("USD", "AUD", ("AUD", "USD")),
                               ("USD", "SGD", ("USD", "SGD")), ("SGD", "AUD", ("AUD", "SGD")),
                               ("JPY", "USD", ("USD", "JPY")), ("GBP", "EUR", ("EUR", "GBP")),
                               ("HKD", "CNH", ("CNH", "HKD"))):
            self.assertEqual(fx.pair_order(a, b), expected, (a, b))

    def test_selling_the_first_currency(self):
        # AUD -> USD on AUD.USD at 0.65: sell AUD; the quantity is the AUD amount
        order = exchange.conversion_order("AUD", "USD", 1000, "from", "AUD", "USD", 0.65)
        self.assertEqual(order, {"action": "SELL", "quantity": 1000, "from_currency": "AUD", "to_currency": "USD",
                                 "from_amount": 1000, "to_amount": 650.0})
        # Typing what to receive: 650 USD needs 1000 AUD (650 / 0.65 stays 1000, not 999)
        self.assertEqual(exchange.conversion_order("AUD", "USD", 650, "to", "AUD", "USD", 0.65)["quantity"], 1000)

    def test_buying_the_first_currency(self):
        # USD -> AUD on AUD.USD: buy AUD; the quantity is the AUD received
        order = exchange.conversion_order("USD", "AUD", 650, "from", "AUD", "USD", 0.65)
        self.assertEqual((order["action"], order["quantity"], order["from_currency"]), ("BUY", 1000, "USD"))
        self.assertAlmostEqual(order["from_amount"], 650)
        self.assertEqual(exchange.conversion_order("USD", "AUD", 1000, "to", "AUD", "USD", 0.65)["quantity"], 1000)
        # SGD -> USD on USD.SGD at 1.35: buy USD with SGD
        order = exchange.conversion_order("SGD", "USD", 1350, "from", "USD", "SGD", 1.35)
        self.assertEqual((order["action"], order["quantity"], order["to_currency"]), ("BUY", 1000, "USD"))

    def test_rounds_down_to_whole_units_of_the_first_currency(self):
        # 100.50 USD at 0.65 is 154.6 AUD: 154, so never more than typed
        order = exchange.conversion_order("AUD", "USD", 100.5, "to", "AUD", "USD", 0.65)
        self.assertEqual(order["quantity"], 154)
        self.assertLessEqual(order["to_amount"], 100.5)
        self.assertIsNone(exchange.conversion_order("USD", "AUD", 0.5, "from", "AUD", "USD", 0.65))
        self.assertIsNone(exchange.conversion_order("AUD", "USD", 0, "from", "AUD", "USD", 0.65))
        self.assertIsNone(exchange.conversion_order("AUD", "USD", 10, "from", "AUD", "USD", None))

    def test_pair_must_match(self):
        with self.assertRaises(ValueError):
            exchange.conversion_order("AUD", "SGD", 10, "from", "AUD", "USD", 0.65)
        with self.assertRaises(ValueError):
            exchange.conversion_order("AUD", "USD", 10, "both", "AUD", "USD", 0.65)

    def test_rates_in_the_base_currency(self):
        # An AUD account: USD is on AUD.USD (0.65 USD per AUD), so 1 USD = 1/0.65 AUD
        self.assertAlmostEqual(exchange.rate_in_base("USD", "AUD", 0.65), 1 / 0.65)
        # An AUD account: SGD is on AUD.SGD (0.88), 1 SGD = 1/0.88 AUD; GBP on GBP.AUD is as quoted
        self.assertAlmostEqual(exchange.rate_in_base("GBP", "GBP", 1.95), 1.95)
        self.assertIsNone(exchange.rate_in_base("USD", "AUD", None))
        change, pct = exchange.day_change(1.10, 1.00)
        self.assertAlmostEqual(change, 0.10)
        self.assertAlmostEqual(pct, 10.0)
        self.assertEqual(exchange.day_change(1.1, None), (None, None))


class FeeAndSpendTest(unittest.TestCase):
    def test_fee(self):
        self.assertEqual(exchange.fee_usd(1_000), 2.0)  # 0.20 bps of 1,000 is 0.02: the minimum
        self.assertAlmostEqual(exchange.fee_usd(10_000_000), 200.0)
        self.assertEqual(exchange.fee_usd(None), 2.0)

    def test_what_open_conversions_take(self):
        self.assertEqual(exchange.spend("SELL", 1000, 0.65, "AUD", "USD"), ("AUD", 1000))
        currency, amount = exchange.spend("BUY", 1000, 0.65, "AUD", "USD")
        self.assertEqual(currency, "USD")
        self.assertAlmostEqual(amount, 650 * 1.005)
        self.assertIsNone(exchange.spend("BUY", 1000, None, "AUD", "USD"))


def check(action="SELL", quantity=1000, cash=None, reserved=None, fee=3.0, status=PAPER, rate=0.65,
          order_type="MKT", from_to_base=1.0):
    order = {"action": action, "quantity": quantity, "order_type": order_type,
             "limit_price": rate if order_type == "LMT" else None}
    return exchange.check_conversion(order, rate, "AUD", "USD", cash if cash is not None else {"AUD": 5000, "USD": 5000},
                                     reserved or {}, from_to_base, fee, status, "AUD")


class CheckConversionTest(unittest.TestCase):
    def test_a_conversion_that_fits(self):
        problems, value_base = check()
        self.assertEqual(problems, [])
        self.assertEqual(value_base, 1000)

    def test_never_more_than_the_cash_in_the_from_currency(self):
        problems, _ = check(cash={"AUD": 1000, "USD": 99_999})
        # 1,000 + the fee doesn't fit in 1,000, however much else the account holds
        self.assertEqual(len(problems), 1)
        self.assertIn("You have A$1,000.00 in AUD cash", problems[0])
        self.assertIn("conversions never borrow", problems[0])
        self.assertEqual(check(cash={"AUD": 1003, "USD": 0})[0], [])  # exactly enough
        self.assertEqual(len(check(cash={"USD": 5000})[0]), 1)  # no AUD at all
        self.assertEqual(len(check(cash={"AUD": -50, "USD": 5000})[0]), 1)  # a negative balance is a loan already

    def test_open_orders_come_off_the_cash(self):
        problems, _ = check(cash={"AUD": 2000}, reserved={"AUD": 1500})
        self.assertIn("A$500.00 in AUD cash after your open orders", problems[0])

    def test_buying_the_first_currency_allows_for_the_rate_moving(self):
        # USD -> AUD: 1,000 AUD at 0.65 takes 650 USD; a market order allows 0.5% (3.25) on top
        self.assertEqual(check("BUY", cash={"USD": 650 + 3 + 3.25}, from_to_base=1 / 0.65)[0], [])
        problems, _ = check("BUY", cash={"USD": 650 + 3 + 3.24}, from_to_base=1 / 0.65)
        self.assertIn("for the fee and rate changes", problems[0])
        # A limit order can't fill at a worse rate, so no buffer
        self.assertEqual(check("BUY", cash={"USD": 653}, order_type="LMT", from_to_base=1 / 0.65)[0], [])

    def test_order_limit_in_the_base_currency(self):
        # 20,000 AUD is over a 10,000 AUD limit
        problems, value_base = check(quantity=20_000, cash={"AUD": 50_000})
        self.assertEqual(problems, ["The conversion is worth about A$20,000.00, over your A$10,000 order limit (Settings > Trading)."])
        # USD -> AUD: 10,000 AUD costs 6,500 USD = 10,000 AUD: at the limit is fine
        problems, value_base = check("BUY", quantity=10_000, cash={"USD": 7_000}, from_to_base=1 / 0.65)
        self.assertEqual(problems, [])
        self.assertAlmostEqual(value_base, 10_000)

    def test_other_problems(self):
        self.assertIn("whole AUD", check(quantity=10.5)[0][0])
        self.assertIn("no AUD.USD rate", check(rate=None)[0][0])
        self.assertIn("fee can't be estimated", check(fee=None)[0][0])
        refused = {**PAPER, "can_trade": False, "reason": "Not connected to IB Gateway."}
        self.assertEqual(check(status=refused)[0][0], "Not connected to IB Gateway.")
        waiting = {**PAPER, "max_order_value": None}  # the app before its limits arrive: status refuses
        self.assertEqual(check(status=waiting)[0], [])


class OrderRowsTest(unittest.TestCase):
    def test_pairs_read_like_ibkr_writes_them(self):
        pair = SimpleNamespace(secType="CASH", symbol="AUD", currency="USD")
        stock = SimpleNamespace(secType="STK", symbol="BHP", currency="AUD")
        self.assertEqual(trading.display_symbol(pair), "AUD.USD")
        self.assertEqual(trading.display_symbol(stock), "BHP")
        self.assertEqual(trading.conversion_of(pair, "SELL"), {"from_currency": "AUD", "to_currency": "USD"})
        self.assertEqual(trading.conversion_of(pair, "BUY"), {"from_currency": "USD", "to_currency": "AUD"})
        self.assertIsNone(trading.conversion_of(stock, "BUY"))


class CheckedConversionTest(unittest.TestCase):
    """The order route (preview, place, modify) with an IDEALPRO pair."""

    def run_check(self, action, quantity, cash, settings=None, open_trades=()):
        from ib_async import Contract

        from routers import trading as routes
        contract = Contract(conId=7, symbol="AUD", secType="CASH", currency="USD", exchange="IDEALPRO")
        summary = {"currency": "AUD", "fx_rates": {"AUD": 1.0, "USD": 1 / 0.65}, "cash_by_currency": cash}
        request = routes.OrderRequest(con_id=7, action=action, quantity=quantity, order_type="MKT")
        settings = settings if settings is not None else {"order_limit": {}, "allow_borrowing": {"DU1": True}}
        with mock.patch.multiple(config, IN_APP=True, SETTINGS=settings), \
                mock.patch.object(routes, "get_contract_info", mock.AsyncMock(return_value=(contract, None))), \
                mock.patch.object(routes, "account", mock.AsyncMock(return_value=summary)), \
                mock.patch.object(routes.fx, "pair_rate", mock.AsyncMock(return_value=(0.65, "live"))), \
                mock.patch.object(routes.ib, "openTrades", return_value=list(open_trades)), \
                mock.patch.object(routes.ib, "reqAllOpenOrdersAsync", mock.AsyncMock(return_value=[])), \
                mock.patch.object(routes.ib, "isConnected", return_value=True), \
                mock.patch.object(routes.ib, "managedAccounts", return_value=["DU1"]):
            return asyncio.run(routes.checked_order(request))

    def test_never_borrows_even_when_borrowing_is_allowed(self):
        checked = self.run_check("SELL", 1000, {"AUD": 500, "USD": 10_000})
        self.assertIn("conversions never borrow", checked["problems"][0])
        self.assertIsNone(checked["borrow"])

    def test_a_conversion_that_fits(self):
        checked = self.run_check("BUY", 1000, {"AUD": 0, "USD": 2_000})
        self.assertEqual(checked["problems"], [])
        conversion = checked["conversion"]
        self.assertEqual((conversion["from_currency"], conversion["to_currency"], conversion["pair"]), ("USD", "AUD", "AUD.USD"))
        self.assertAlmostEqual(conversion["from_amount"], 650)
        self.assertEqual(conversion["to_amount"], 1000)
        self.assertAlmostEqual(conversion["fee_estimate"], 2.0)  # USD 2 minimum, in USD
        self.assertTrue(conversion["odd_lot"])
        self.assertAlmostEqual(checked["value_base"], 1000)

    def test_open_conversions_hold_cash_back(self):
        open_sell = SimpleNamespace(
            contract=SimpleNamespace(secType="CASH", symbol="AUD", currency="USD", conId=7),
            order=SimpleNamespace(orderId=3, action="SELL", orderType="MKT", lmtPrice=0), remaining=lambda: 4_000)
        checked = self.run_check("SELL", 1000, {"AUD": 5_000}, open_trades=[open_sell])
        self.assertIn("after your open orders", checked["problems"][0])

    def test_order_limit(self):
        checked = self.run_check("SELL", 3000, {"AUD": 5_000}, settings={"order_limit": {"DU1": 2_000}})
        self.assertIn("over your A$2,000 order limit", checked["problems"][0])
        self.assertIn("order limit", self.run_check("SELL", 10, {"AUD": 5_000}, settings={})["problems"][0])


class RatesListTest(unittest.TestCase):
    def test_a_pair_listed_the_other_way_round_is_turned_over(self):
        from routers import exchange as routes
        pair = SimpleNamespace(symbol="AUD", currency="USD", conId=7)
        bars = [SimpleNamespace(close=0.64), SimpleNamespace(close=0.65)]
        with mock.patch.object(routes.fx, "idealpro_pair", mock.AsyncMock(return_value=pair)), \
                mock.patch.object(routes.fx, "pair_rate", mock.AsyncMock(return_value=(0.65, "live"))), \
                mock.patch.object(routes.fx, "daily_midpoints", mock.AsyncMock(return_value=bars)):
            row = asyncio.run(routes.currency_row("USD", "AUD"))
        # 1 USD in AUD fell from 1/0.64 to 1/0.65
        self.assertAlmostEqual(row["rate"], 1 / 0.65)
        self.assertAlmostEqual(row["prev_close"], 1 / 0.64)
        self.assertLess(row["day_change_pct"], 0)
        self.assertEqual(row["pair"], "AUD.USD")

    def test_a_pair_ib_doesnt_list(self):
        from routers import exchange as routes
        with mock.patch.object(routes.fx, "idealpro_pair", mock.AsyncMock(return_value=None)):
            self.assertEqual(asyncio.run(routes.currency_row("CNH", "AUD")), {"currency": "CNH", "available": False})


if __name__ == "__main__":
    unittest.main()
