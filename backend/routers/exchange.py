"""Exchange page (#332): currency pairs on IBKR's IDEALPRO, their rates and history (MIDPOINT: a
pair has no trades) and the cash held in each currency.

Conversions themselves are orders on the pair, so they go through POST /orders/preview and
POST /orders in routers/trading.py, with every guardrail a stock order has, and never borrow.
"""
import asyncio
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException

import exchange
import fx
from cache import cached
from ib_core import get_bars, require_ib
from routers.positions import account
from routers.trading import open_buy_commitments

router = APIRouter()

RATES_TTL = 30  # seconds the rates list is reused (each currency costs IB a quote and a history request)
# Like stock history (GET /history), without "All": IB keeps a few years of forex midpoints
RANGES = {
    "1D": ("1 D", "5 mins"),
    "1W": ("1 W", "30 mins"),
    "1M": ("1 M", "1 day"),
    "3M": ("3 M", "1 day"),
    "1Y": ("1 Y", "1 day"),
}


def supported(currency):
    if currency not in exchange.CURRENCIES:
        raise HTTPException(status_code=404, detail=f"{currency} isn't one of the currencies offered here")
    return currency


async def pair_or_404(a, b):
    if a == b:
        raise HTTPException(status_code=400, detail="Choose two different currencies")
    try:
        contract = await fx.idealpro_pair(a, b)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=502, detail="IBKR didn't answer the currency pair lookup in time. Try again.")
    if contract is None:
        raise HTTPException(status_code=404, detail=f"IBKR has no {a}/{b} pair on IDEALPRO")
    return contract


async def currency_row(currency, base):
    """One currency against the base: {currency, pair, con_id, rate (base per 1 unit), prev_close,
    day_change, day_change_pct, source}, or {currency, available: false}."""
    try:
        contract = await fx.idealpro_pair(currency, base)
        if contract is None:
            return {"currency": currency, "available": False}
        rate, source = await fx.pair_rate(contract)
        bars = await fx.daily_midpoints(contract)
    except Exception:  # one currency failing shouldn't empty the list
        return {"currency": currency, "available": False}
    first = contract.symbol
    # Today's bar is still forming, so the previous close is the one before it
    prev = bars[-2].close if len(bars) >= 2 else None
    rate_base = exchange.rate_in_base(currency, first, rate)
    prev_base = exchange.rate_in_base(currency, first, prev)
    change, change_pct = exchange.day_change(rate_base, prev_base)
    return {
        "currency": currency, "available": rate_base is not None, "pair": f"{first}.{contract.currency}",
        "con_id": contract.conId, "rate": rate_base, "prev_close": prev_base,
        "day_change": change, "day_change_pct": change_pct, "source": source,
    }


@router.get("/exchange/rates", dependencies=[Depends(require_ib)])
async def rates():
    """The Exchange page's list: the cash held per currency (with its base value) and each
    offered currency's rate against the base currency and the day's change."""
    account_data = await account()
    base = account_data["currency"]
    cash = account_data.get("cash_by_currency", {})
    currencies = [c for c in exchange.CURRENCIES if c != base]

    async def look_up():
        return list(await asyncio.gather(*(currency_row(c, base) for c in currencies)))
    rows = await cached(("exchange_rates", base), RATES_TTL, look_up)
    rate_of = {row["currency"]: row.get("rate") for row in rows}
    held = []
    for currency, amount in cash.items():
        to_base = 1.0 if currency == base else (account_data["fx_rates"].get(currency) or rate_of.get(currency))
        held.append({"currency": currency, "amount": amount,
                     "value_base": amount * to_base if to_base else None})
    held.sort(key=lambda row: (row["currency"] != base, -(row["value_base"] or 0)))
    return {"base_currency": base, "cash": held, "currencies": rows}


@router.get("/exchange/pair", dependencies=[Depends(require_ib)])
async def pair(from_currency: str, to_currency: str):
    """What the Convert sheet needs for one conversion: the IDEALPRO contract (con_id; first and
    second currency: the order's quantity is in the first), the rate (second per first), the cash
    in both currencies and what open orders will take from it, and the fee in US dollars' worth."""
    contract = await pair_or_404(supported(from_currency), supported(to_currency))
    account_data = await account()
    base = account_data["currency"]
    cash = account_data.get("cash_by_currency", {})
    (rate, source), reserved = await asyncio.gather(fx.pair_rate(contract), open_buy_commitments())
    # Units of each currency per US dollar, for the fee (charged in USD terms)
    usd_to_base = await fx.rate_to_base("USD", base, account_data["fx_rates"])
    per_usd = {}
    for currency in (from_currency, to_currency):
        to_base = await fx.rate_to_base(currency, base, account_data["fx_rates"])
        per_usd[currency] = usd_to_base / to_base if usd_to_base and to_base else None
    return {
        "con_id": contract.conId, "pair": f"{contract.symbol}.{contract.currency}",
        "first": contract.symbol, "second": contract.currency,
        "from_currency": from_currency, "to_currency": to_currency, "base_currency": base,
        "rate": rate, "rate_source": source,
        "cash": {c: cash.get(c, 0.0) for c in (from_currency, to_currency)},
        "reserved": {c: round(reserved.get(c, 0.0), 2) for c in (from_currency, to_currency)},
        "per_usd": per_usd,
        "fee": {"rate": exchange.FEE_RATE, "min_usd": exchange.FEE_MIN_USD},
        "rate_buffer": exchange.RATE_BUFFER, "idealpro_min_usd": exchange.IDEALPRO_MIN_USD,
    }


@router.get("/exchange/history/{currency}", dependencies=[Depends(require_ib)])
async def history(currency: str, quote: str, range: Literal["1D", "1W", "1M", "3M", "1Y"] = "1M"):
    """Rate history of one currency in another (quote per 1 currency), from IB's MIDPOINT bars,
    cached 60 s like stock history. A pair IB lists the other way round is turned upside down."""
    contract = await pair_or_404(supported(currency), supported(quote))
    duration, bar_size = RANGES[range]
    bars = await get_bars(contract.conId, duration, bar_size, max_age=60, what="MIDPOINT")
    if not bars:
        raise HTTPException(status_code=502, detail="IB returned no rate history for this pair")
    first = contract.symbol
    return {
        "currency": currency, "quote": quote, "range": range, "pair": f"{first}.{contract.currency}",
        "bars": [{"time": b.date.isoformat(), "close": exchange.rate_in_base(currency, first, b.close)}
                 for b in bars if b.close],
    }
