"""Exchange rates for the account (#270): units of the account's base currency per 1 unit of
another currency, e.g. 1.35 for USD on an SGD account.

IB's account ledger only has a rate for currencies the account holds cash in, so an SGD account
with no USD balance has none for USD. This finds one anyway, in this order:
  1. the ledger rate, if the caller has it
  2. an IB forex quote for the pair
  3. Yahoo Finance (e.g. USDSGD=X)
and keeps a looked-up rate for a few minutes. None means no source had a rate.

Daily rate series (#271, the Risk page) use Pair: which Yahoo symbol to store for a currency pair
(the market's way round, e.g. AUDUSD=X but USDSGD=X) and how to turn its closes into base currency
values and returns. The closes themselves are stored by risk_data.update.
"""
import asyncio
import math
from dataclasses import dataclass

import numpy as np

from ib_async import Forex

import yahoo
from cache import cached
from ib_core import contract_cache, get_bars, ib

TTL = 5 * 60  # seconds a looked-up rate is reused
IB_TIMEOUT = 4  # seconds to wait for IB's forex quote


class FxUnavailable(Exception):
    pass


def pair_symbol(currency, base):
    """Yahoo's symbol for 'base currency per 1 currency': USDSGD=X is SGD per US dollar."""
    return f"{currency}{base}=X"


# How the market quotes a pair: the currency earlier in this list comes first (EURUSD, AUDUSD,
# USDSGD, USDJPY). Currencies not listed come after these, in alphabetical order.
QUOTE_ORDER = ("EUR", "GBP", "AUD", "NZD", "USD", "CAD", "CHF", "JPY")


def _quote_rank(currency):
    return (QUOTE_ORDER.index(currency), "") if currency in QUOTE_ORDER else (len(QUOTE_ORDER), currency)


def pair_order(a, b):
    """(first, second) the way the market usually quotes a pair: AUD.USD, USD.SGD, EUR.GBP."""
    return (a, b) if _quote_rank(a) <= _quote_rank(b) else (b, a)


@dataclass(frozen=True)
class Pair:
    """A foreign currency against the account's base currency, for daily rate series.

    Yahoo is asked for the pair the way the market quotes it, so an AUD account's US dollars use
    AUDUSD=X (US dollars per Australian dollar, `inverted`: the quote is the wrong way up for "AUD
    per USD") and an SGD account's use USDSGD=X (Singapore dollars per US dollar). Inverted quotes
    are divided by rather than turned upside down first, so the numbers are exactly those of the
    AUD-only version this replaces.
    """
    currency: str  # the foreign currency, e.g. USD
    base: str  # the account's currency, e.g. SGD

    @property
    def inverted(self):
        return _quote_rank(self.base) < _quote_rank(self.currency)

    @property
    def symbol(self):
        first, second = (self.base, self.currency) if self.inverted else (self.currency, self.base)
        return pair_symbol(first, second)

    @property
    def label(self):
        """"AUD/USD": the pair as quoted."""
        return self.symbol[:3] + "/" + self.symbol[3:6]

    def to_base(self, amount, quote):
        """An amount in the foreign currency, in base currency at one quote of the pair."""
        return amount / quote if self.inverted else amount * quote

    def convert(self, closes, quotes):
        """A price series in the foreign currency, in base currency: {date: value}, using that day's
        quote; days without a quote are dropped."""
        return {day: self.to_base(price, quotes[day]) for day, price in closes.items() if day in quotes}

    def returns(self, quotes):
        """Daily return of one unit of the foreign currency measured in base currency, from aligned
        quotes. Inverted (AUDUSD for an AUD account): a US dollar is worth 1 / AUDUSD, so its return
        is AUDUSD(yesterday) / AUDUSD(today) − 1; when the base currency rises it's negative."""
        quotes = np.asarray(quotes, dtype=float)
        return quotes[:-1] / quotes[1:] - 1 if self.inverted else quotes[1:] / quotes[:-1] - 1

    def period_return(self, quote_return):
        """The return of one unit of the foreign currency in base currency when the quote changed by
        quote_return over a period: 1 / (1 + r) − 1 for an inverted quote."""
        return 1 / (1 + quote_return) - 1 if self.inverted else quote_return


def _price(ticker):
    """A usable rate from an IB forex ticker (midpoint of bid and ask, else last or close), or None."""
    if ticker is None:
        return None
    value = ticker.marketPrice()
    return value if isinstance(value, (int, float)) and math.isfinite(value) and value > 0 else None


async def ib_rate(currency, base):
    """IB's forex quote. IB lists each pair one way round (USD.SGD, but AUD.USD), so the other
    way round is tried too and turned upside down."""
    for pair, invert in ((currency + base, False), (base + currency, True)):
        contract = Forex(pair)
        qualified = await ib.qualifyContractsAsync(contract)
        if not qualified or qualified[0] is None:
            continue
        [ticker] = await asyncio.wait_for(ib.reqTickersAsync(contract), timeout=IB_TIMEOUT)
        price = _price(ticker)
        if price is not None:
            return 1 / price if invert else price
    return None


async def yahoo_rate(currency, base):
    return await yahoo.fetch_fx_rate(pair_symbol(currency, base))


async def _look_up(currency, base):
    for source in (ib_rate, yahoo_rate):
        try:
            rate = await source(currency, base)
        except Exception:
            continue  # this source failed; the next one may still have it
        if rate is not None and math.isfinite(rate) and rate > 0:
            return rate
    raise FxUnavailable(f"No exchange rate for {currency} to {base}")


async def rate_to_base(currency, base, ledger_rates=None):
    """Base currency per 1 unit of currency, or None when no source has it.
    ledger_rates: the {currency: rate} from IB's account ledger (GET /account's fx_rates)."""
    if currency == base:
        return 1.0
    ledger = (ledger_rates or {}).get(currency)
    if ledger:
        return ledger
    try:
        return await cached(("fx", currency, base), TTL, lambda: _look_up(currency, base))
    except FxUnavailable:
        return None


async def fill_missing(ledger_rates, currencies, base):
    """ledger_rates plus a rate for each of these currencies it lacks (when one can be found)."""
    rates = dict(ledger_rates)
    for currency in sorted({c for c in currencies if c}):
        if currency != base and not rates.get(currency):
            rate = await rate_to_base(currency, base)
            if rate is not None:
                rates[currency] = rate
    return rates


# ---------- IDEALPRO pairs for conversions (#332) ----------

# {frozenset({a, b}): qualified contract}, found once (a pair IB doesn't list isn't kept, so a
# lookup that failed while Gateway was down is tried again)
idealpro_pairs = {}
PAIR_RATE_TTL = 15  # seconds a pair's live rate is reused
CLOSE_RATE_AGE = 10 * 60  # seconds the daily MIDPOINT bars behind a fallback rate are reused


async def idealpro_pair(a, b):
    """IB's IDEALPRO contract for two currencies, whichever way round IB lists the pair (the
    market's usual order is tried first), or None. Its symbol is the first currency, its currency
    the second."""
    key = frozenset((a, b))
    if key not in idealpro_pairs:
        for first, second in (pair_order(a, b), pair_order(a, b)[::-1]):
            contract = Forex(first + second, exchange="IDEALPRO")
            qualified = await asyncio.wait_for(ib.qualifyContractsAsync(contract), timeout=10)
            if qualified and qualified[0] is not None and contract.conId:
                idealpro_pairs[key] = contract
                # get_contract_info (orders, history) then needs no extra request
                contract_cache.setdefault(contract.conId, (contract, None))
                break
    return idealpro_pairs.get(key)


async def pair_rate(contract):
    """(rate, source) for an IDEALPRO pair, in second currency per first: "live" = the midpoint of
    IB's quote, "close" = the last daily MIDPOINT close (no quote, e.g. at the weekend), or
    (None, None)."""
    async def look_up():
        try:
            [ticker] = await asyncio.wait_for(ib.reqTickersAsync(contract), timeout=IB_TIMEOUT)
            price = _price(ticker)
        except Exception:
            price = None
        if price is not None:
            return price, "live"
        bars = await daily_midpoints(contract)
        return (bars[-1].close, "close") if bars else (None, None)
    return await cached(("pair_rate", contract.conId), PAIR_RATE_TTL, look_up)


async def daily_midpoints(contract):
    """The last week's daily MIDPOINT bars (today's still forming), for the previous close."""
    return await get_bars(contract.conId, "1 W", "1 day", max_age=CLOSE_RATE_AGE, what="MIDPOINT")
