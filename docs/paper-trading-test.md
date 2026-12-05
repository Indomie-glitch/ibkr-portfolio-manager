# Paper trading test run (Milestone 6, issue #33)

A checklist for testing every order flow end to end on a **paper** account before using a live
one. Trading is on whenever the app is connected, in the browser version and the Mac app, so the
only thing that keeps this test on paper money is logging in to the paper account.

## Before you start

1. Log IB Gateway (or the Mac app) in to the **paper** account. Check the toolbar badge says
   **Paper account** (blue). If it says **Live account** (red), stop and sign in to paper instead.
2. For the limit test in the browser version, set `MAX_ORDER_VALUE=10000` in `.env` (the default)
   and restart the backend. The Mac app sets it in Settings > Trading > Order limit (default 10,000).
3. Pick a cheap, liquid stock during market hours (e.g. an ASX 200 stock in the morning, or a
   US large cap at night).

## Flows

| # | Do this | Expect |
|---|---|---|
| 1 | Markets → search a stock → **Buy** → limit order 1 share well **below** the price → Review Order | Estimates show IBKR's commission; review sheet shows the limit callout |
| 1b | New ticket → Time in force **Good till cancelled** → Review Order | Review sheet says "Good till cancelled" and that the order stays open until you cancel it; after placing, Orders shows "Limit · GTC" |
| 1c | New ticket → **Amount** → e.g. 500 → Review Order | The ticket shows the whole number of shares it works out to (rounded down) and the estimated cost; the review sheet buys that many shares |
| 2 | **Place Buy Order** | Result sheet "Order placed"; Orders → Open lists it as Working |
| 3 | Orders → **Modify** → change the quantity to 2 and the time in force to Good till cancelled → Review → **Change Order** | Order now shows 2 shares and GTC; still Working |
| 3b | Modify a **market** order → change it to **Limit** → Review → **Change Order** | IBKR refuses this change in place: the result sheet says the original was cancelled and placed again as a new order; Orders shows the new limit order |
| 4 | Orders → **Cancel** | Moves to the Cancelled tab |
| 5 | Buy 1 share with a **market** order | Result sheet goes to "Order filled" with the average price and total incl. commission; Positions shows the holding after Done |
| 6 | Positions → that holding → **Sell** 1 share (market) | Fills; holding disappears or drops by 1 |
| 7 | Sell more shares than you hold | Ticket lists "You can sell at most …"; Review Order disabled |
| 8 | Buy an order worth more than the order limit | Ticket says "… over your A$10,000 order limit (Settings > Trading)" (browser: MAX_ORDER_VALUE in .env); Review Order disabled |
| 8e | Mac app: Settings → Trading → **Order limit** → lower it (e.g. 500) → Save, then preview a 1,000 order | Saves without a prompt; the ticket refuses the order and names the 500 limit |
| 8f | Raise it back to 10,000 → Save → **cancel** Touch ID; then Save again and confirm | Cancel: "Not changed", the limit stays 500. Confirm: saved, the 1,000 order now previews |
| 8g | Type `10000001`, `2.5` or `1e4` → Save | Refused with a message; nothing saved |
| 8h | Quit and reopen the app, sign in to the same account, open the ticket at once | The lowered limit applies from the first preview (never the 10,000 default) |
| 8b | With no USD cash (e.g. an AUD or SGD paper account), **Buy** a US stock | Ticket says how many USD the order would borrow and to convert first; Review Order disabled |
| 8c | Settings → Trading → turn **Block borrowing** off → **Cancel**, then again → **Allow borrowing** → cancel Touch ID | Switch stays on (green) both times |
| 8d | Turn it off and confirm with Touch ID or your Mac password (browser: type BORROW) → repeat 8b | Switch is red; the ticket and review sheet show the borrow warning but the order can be placed. Turn it back on afterwards |
| 8i | Repeat 8b (Block borrowing on, AUD cash but no USD) | Under the problem: **Convert AUD to USD**. Click it: the ticket closes, Exchange opens on USD with the Convert sheet set to AUD → USD and the shortfall as the USD to receive (rounded up to whole AUD) |
| 9 | Open the ticket, wait over 2 minutes on the review sheet, then Place | Error: the confirmation expired; Edit → Review again works |
| 10 | Double-click **Place Buy Order** | Only one order is placed |
| 11 | Repeat 1–2 in the **Mac app** | Same results (its Gateway now allows API orders) |
| 12 | Quit IB Gateway | Buy/Sell/Modify/Cancel are disabled with "Trading is unavailable until IB Gateway is connected" |

## Currency conversion (Exchange, #332)

IDEALPRO trades from Sunday 5:15 pm to Friday 5:00 pm New York time. At the weekend the rate is the last close and a conversion stays Working until the market opens. Use small amounts: under about US$25,000 IBKR fills away from IDEALPRO, which is expected.

| # | Do this | Expect |
|---|---|---|
| X1 | Sidebar → **Exchange** | Your cash per currency (with its value in your base currency), then USD, AUD, SGD, HKD, CNH, GBP, EUR, JPY, CAD, CHF, NZD with a rate and day change; the first currency's chart and What you hold |
| X2 | Choose a currency → chart ranges 1D to 1Y | The chart loads for each range; the hover shows the rate with 4 decimals (2 for yen) |
| X3 | **Convert** → AUD → USD, 100 AUD to convert | Rate line "1 AUD = … USD", you receive (est.), commission (est.) and both balances before → after; after the preview, Review Conversion is enabled |
| X4 | Switch to **USD to receive**, type 50 | You convert works out the AUD (whole AUD on AUD.USD, rounded down); Swap turns it round |
| X5 | **Review Conversion** → **Convert** | Review shows the rate, commission, both balances after and the account. Result goes to "Currency converted" (or "Conversion placed" outside IDEALPRO hours); Orders shows "AUD → USD", "Convert AUD to USD", the amount with its currency and the rate |
| X6 | Convert more AUD than you hold (Block borrowing **on**, then **off**) | Both times: "… would borrow from IBKR, and conversions never borrow. Lower the amount."; Review Conversion disabled |
| X7 | **Use the most** | The amount fits after the fee (and 0.5% rate allowance when buying the pair's first currency); the preview has no problems |
| X8 | Convert an amount worth more than the order limit | "The conversion is worth about …, over your … order limit"; disabled |
| X9 | With a conversion Working (weekend), Orders → **Modify** / **Cancel** | Modify is disabled (cancel and convert again); Cancel moves it to Cancelled |
| X10 | With that conversion still open, convert the rest of the same currency | Refused: the open conversion's amount is taken off the cash first |

## After the run

Note anything that behaved differently in issue #33, with the order ids from the Orders page.
