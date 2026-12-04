import asyncio
import json
import sys
import unittest
from unittest import mock

import config
from trading import account_kind, check_order, status


class AccountKindTest(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(account_kind(["DU1234567"]), "paper")
        self.assertEqual(account_kind(["DF100", "DU200"]), "paper")
        self.assertEqual(account_kind(["U1234567"]), "live")
        self.assertEqual(account_kind(["U1", "DU2"]), "live")  # any live account: treat as live
        self.assertEqual(account_kind([]), "unknown")
        self.assertEqual(account_kind(None), "unknown")


class StatusTest(unittest.TestCase):
    def setUp(self):
        # Development mode (MAX_ORDER_VALUE); the app's limits are in OrderLimitTest
        patcher = mock.patch.object(config, "IN_APP", False)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_paper_and_live_accounts_can_trade(self):
        for accounts, label in ((["DU1"], "Paper account"), (["U1"], "Live account")):
            result = status(accounts)
            self.assertTrue(result["can_trade"])
            self.assertIsNone(result["reason"])
            self.assertEqual(result["account_label"], label)

    def test_not_connected(self):
        result = status([])
        self.assertFalse(result["can_trade"])
        self.assertIn("connected", result["reason"])

    def test_reports_the_order_limit(self):
        self.assertGreater(status(["DU1"])["max_order_value"], 0)


def in_app(settings):
    """config as in the Mac app, with these settings received over stdin"""
    return mock.patch.multiple(config, IN_APP=True, SETTINGS=settings)


class OrderLimitTest(unittest.TestCase):
    """The order limit per IBKR account (#363)"""

    def test_valid_limits(self):
        for good, expected in ((1, 1), (10_000, 10_000), (10_000_000, 10_000_000), (25_000.0, 25_000)):
            self.assertEqual(config.valid_order_limit(good), expected, good)
        for bad in (0, -5, 10_000_001, 2.5, "10000", True, None, float("nan"), float("inf")):
            self.assertIsNone(config.valid_order_limit(bad), bad)

    def test_each_account_has_its_own_limit(self):
        with in_app({"order_limit": {"DU1": 2_000, "U9": 50_000}}):
            self.assertEqual(status(["DU1"])["max_order_value"], 2_000)
            self.assertEqual(status(["U9"])["max_order_value"], 50_000)
            # Another account, or a bad saved value, gets the default
            self.assertEqual(status(["DU2"])["max_order_value"], config.ORDER_LIMIT_DEFAULT)
        with in_app({"order_limit": {"DU1": 10_000_001}}):
            self.assertEqual(status(["DU1"])["max_order_value"], config.ORDER_LIMIT_DEFAULT)

    def test_check_order_uses_the_accounts_limit(self):
        order = {"action": "BUY", "quantity": 30, "order_type": "LMT", "limit_price": 100.0}
        with in_app({"order_limit": {"DU1": 2_000, "DU2": 5_000}}):
            low, high = status(["DU1"]), status(["DU2"])
        problems, _, _ = check_order(order, 100.0, 1.0, 0, low, base="SGD")
        self.assertEqual(problems, ["The order is worth about S$3,000.00, over your S$2,000 order limit (Settings > Trading)."])
        self.assertEqual(check_order(order, 100.0, 1.0, 0, high, base="SGD")[0], [])

    def test_app_refuses_orders_until_the_limits_arrive(self):
        # The backend serves requests before it has read the app's settings from stdin: the default
        # must never stand in for a lowered limit
        with in_app({}):
            result = status(["DU1"])
        self.assertFalse(result["can_trade"])
        self.assertIsNone(result["max_order_value"])
        self.assertIn("order limit", result["reason"])
        order = {"action": "BUY", "quantity": 1, "order_type": "LMT", "limit_price": 1.0}
        self.assertEqual(check_order(order, 1.0, 1.0, 0, result, base="AUD")[0], [result["reason"]])
        # An empty map (nothing saved yet) is an answer: the default applies
        with in_app({"order_limit": {}}):
            self.assertEqual(status(["DU1"])["max_order_value"], config.ORDER_LIMIT_DEFAULT)
            self.assertTrue(status(["DU1"])["can_trade"])

    def test_the_stdin_message_sets_the_limits(self):
        import app_main
        lines = [json.dumps({"set_setting": "order_limit", "value": {"DU1": 3_000}}) + "\n"]
        with in_app({}), mock.patch.object(sys, "stdin", lines), mock.patch.object(app_main.os, "_exit"):
            app_main.watch_parent()
            self.assertEqual(status(["DU1"])["max_order_value"], 3_000)

    def test_development_reads_env(self):
        with mock.patch.object(config, "IN_APP", False):
            for text, expected in (("", 10_000), ("2500", 2_500), ("10000000", 10_000_000),
                                   ("10000001", 10_000), ("0", 10_000), ("1e4", 10_000), ("5000.5", 10_000), ("-3", 10_000)):
                with mock.patch.dict("os.environ", {"MAX_ORDER_VALUE": text}):
                    self.assertEqual(config.max_order_value("DU1"), expected, text)
            self.assertEqual(status(["DU1"])["limit_setting"], "MAX_ORDER_VALUE in .env")


class CheckedOrderLimitTest(unittest.TestCase):
    """The route every preview, placement and modify goes through uses the account's limit."""

    def check(self, settings, account):
        from ib_async import Contract

        from routers import trading as routes
        contract = Contract(conId=1, symbol="BHP", secType="STK", currency="AUD")
        summary = {"currency": "AUD", "fx_rates": {"AUD": 1.0}, "cash_by_currency": {"AUD": 1e9}}
        request = routes.OrderRequest(con_id=1, action="BUY", quantity=30, order_type="LMT", limit_price=100)
        with in_app(settings), \
                mock.patch.object(routes, "get_contract_info", mock.AsyncMock(return_value=(contract, "BHP"))), \
                mock.patch.object(routes, "account", mock.AsyncMock(return_value=summary)), \
                mock.patch.object(routes.ib, "portfolio", return_value=[]), \
                mock.patch.object(routes.ib, "openTrades", return_value=[]), \
                mock.patch.object(routes.ib, "reqAllOpenOrdersAsync", mock.AsyncMock(return_value=[])), \
                mock.patch.object(routes.ib, "isConnected", return_value=True), \
                mock.patch.object(routes.ib, "managedAccounts", return_value=[account]):
            return asyncio.run(routes.checked_order(request))

    def test_lowered_limit(self):
        checked = self.check({"order_limit": {"DU1": 2_000}}, "DU1")
        self.assertEqual(checked["problems"], ["The order is worth about A$3,000.00, over your A$2,000 order limit (Settings > Trading)."])
        self.assertEqual(self.check({"order_limit": {"DU1": 2_000}}, "DU2")["problems"], [])

    def test_waits_for_the_limits(self):
        self.assertIn("order limit", self.check({}, "DU1")["problems"][0])


if __name__ == "__main__":
    unittest.main()
