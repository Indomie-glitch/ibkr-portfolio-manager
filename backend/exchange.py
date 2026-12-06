"""Currency conversion on IBKR's IDEALPRO (#332): the pure part, tested without IB.

IDEALPRO quotes each pair one way round only (AUD.USD exists, USD.AUD doesn't). The first currency
is the one an order buys or sells, and the quantity is in it; the price is how much of the second
currency one unit of the first costs. So turning "from" money into "to" money is:
- from is the pair's first currency (AUD -> USD on AUD.USD): SELL the first, quantity = from amount;
- from is the second currency (USD -> AUD on AUD.USD): BUY the first, quantity = to amount.
fx.idealpro_pair looks the pair up on IB both ways round (fx.pair_order is only the first guess).

A conversion never borrows, whatever the borrowing setting says (#289 is about stock buys): what it
takes from the "from" currency, plus a fee allowance and, when the cost moves with the rate, a rate
buffer, must fit in that currency's cash after open orders.
"""
import math

from summary_facts import money

# What the Exchange page offers (any pair of these IB quotes one way or the other)
CURRENCIES = ("USD", "AUD", "SGD", "HKD", "CNH", "GBP", "EUR", "JPY", "CAD", "CHF", "NZD")

# IBKR's spot currency commission (tier I, the highest): 0.20 basis points of the trade value,
# at least USD 2.00 an order
FEE_RATE = 0.00002
FEE_MIN_USD = 2.0
# A market order's rate can move between preview and fill. When the amount taken from cash depends
# on the rate (buying the first currency with the second), allow this much on top
RATE_BUFFER = 0.005
# Orders under about USD 25,000 are odd lots: IBKR fills them away from IDEALPRO, usually 1-2 basis
# points from its quote. Shown as a note, never a problem
IDEALPRO_MIN_USD = 25_000


def conversion_order(from_currency, to_currency, amount, amount_in, first, second, rate):
    """The order that turns from_currency into to_currency on the pair first.second at rate
    (second per first): {action, quantity, from_amount, to_amount}, or None when it rounds to
    nothing. amount_in: "from" (amount is what to convert) or "to" (what to receive). Quantity is
    whole units of the first currency, rounded down, so the amount typed is never exceeded."""
    if {from_currency, to_currency} != {first, second} or from_currency == to_currency:
        raise ValueError("The pair doesn't match the currencies")
    if amount_in not in ("from", "to"):
        raise ValueError("amount_in must be 'from' or 'to'")
    if not (amount and amount > 0 and rate and rate > 0):
        return None
    action = "SELL" if from_currency == first else "BUY"
    # The amount in the first currency, whichever side was typed
    in_first = amount if (amount_in == "from") == (action == "SELL") else amount / rate
    # 1e-6: 100 / 0.5 must stay 200, not 199.99999
    quantity = math.floor(in_first + 1e-6)
    if quantity < 1:
        return None
    return {"action": action, "quantity": quantity, **amounts(action, quantity, rate, first, second)}


def amounts(action, quantity, rate, first, second):
    """What an order on first.second takes and gives: {from_currency, to_currency, from_amount,
    to_amount}."""
    in_second = quantity * rate if rate else None
    if action == "SELL":
        return {"from_currency": first, "to_currency": second, "from_amount": quantity, "to_amount": in_second}
    return {"from_currency": second, "to_currency": first, "from_amount": in_second, "to_amount": quantity}


def fee_usd(value_usd):
    """IBKR's commission for a conversion worth value_usd US dollars."""
    return max(FEE_MIN_USD, (value_usd or 0) * FEE_RATE)


def spend(action, quantity, rate, first, second):
    """(currency, amount) an open conversion will take from cash when it fills, rate buffer
    included when the amount depends on the rate. None when the rate isn't known."""
    if action == "SELL":
        return first, quantity
    if not rate:
        return None
    return second, quantity * rate * (1 + RATE_BUFFER)


def check_conversion(order, rate, first, second, cash_by_currency, reserved, from_to_base, fee_from,
                     trading_status, base):
    """Problems that stop a conversion (empty when it may go ahead) and its value in the base
    currency (for the order limit). order: {action, quantity, order_type, limit_price}. rate: the
    limit price, or the current rate (second per first). cash_by_currency: GET /account's
    {currency: cash}. reserved: {currency: what open orders will take} (routers/trading
    open_buy_commitments). from_to_base: base per 1 unit of the from currency. fee_from: the fee
    allowance in the from currency (None when unknown: the check then can't pass)."""
    problems = []
    if not trading_status["can_trade"]:
        problems.append(trading_status["reason"])
    if order["action"] not in ("BUY", "SELL"):
        problems.append("Choose which currency to convert from.")
    if order["order_type"] not in ("MKT", "LMT"):
        problems.append("Choose a market or limit order.")
    if order["order_type"] == "LMT" and not (order.get("limit_price") or 0) > 0:
        problems.append("Enter a limit rate above zero.")
    quantity = order["quantity"]
    if not quantity or quantity <= 0 or quantity != int(quantity):
        problems.append(f"Conversions on {first}.{second} are in whole {first}: enter at least 1 {first}.")
        return problems, None
    if not rate:
        problems.append(f"There's no {first}.{second} rate right now, so the conversion can't be checked.")
        return problems, None

    given = amounts(order["action"], quantity, rate, first, second)
    source = given["from_currency"]
    value_base = given["from_amount"] * from_to_base if from_to_base else None
    limit = trading_status["max_order_value"]
    if value_base is None:
        problems.append("The conversion can't be checked against the limit without an exchange rate.")
    elif limit is not None and value_base > limit:
        where = trading_status.get("limit_setting", "MAX_ORDER_VALUE in .env")
        problems.append(f"The conversion is worth about {money(value_base, base)}, over your "
                        f"{_whole(money(limit, base))} order limit ({where}).")

    # Never borrows: the from currency's cash, after open orders, must cover it
    held = max(cash_by_currency.get(source, 0.0) or 0.0, 0.0)
    available = max(held - (reserved or {}).get(source, 0.0), 0.0)
    buffer = given["from_amount"] * RATE_BUFFER if order["action"] == "BUY" and order["order_type"] == "MKT" else 0.0
    if fee_from is None:
        problems.append("The fee can't be estimated without an exchange rate, so the cash can't be checked.")
    elif given["from_amount"] + buffer + fee_from > available:
        after = " after your open orders" if available < held else ""
        problems.append(
            f"You have {money(available, source)} in {source} cash{after}. Converting "
            f"{money(given['from_amount'], source)} plus about {money(fee_from + buffer, source)} for the "
            f"fee{' and rate changes' if buffer else ''} would borrow from IBKR, and conversions never borrow. "
            f"Lower the amount.")
    return problems, value_base


def _whole(text):
    return text[:-3] if text.endswith(".00") else text


def rate_in_base(currency, first, rate):
    """Base per 1 unit of currency from a pair's rate (second per first), when the base is the
    pair's other currency."""
    if not rate:
        return None
    return rate if currency == first else 1 / rate


def day_change(rate, prev_close):
    """(change, change %) of a rate since the previous close, or (None, None)."""
    if not rate or not prev_close:
        return None, None
    change = rate - prev_close
    return change, change / prev_close * 100

