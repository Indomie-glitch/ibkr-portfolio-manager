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
| 9 | Open the ticket, wait over 2 minutes on the review sheet, then Place | Error: the confirmation expired; Edit → Review again works |
| 10 | Double-click **Place Buy Order** | Only one order is placed |
| 11 | Repeat 1–2 in the **Mac app** | Same results (its Gateway now allows API orders) |
| 12 | Quit IB Gateway | Buy/Sell/Modify/Cancel are disabled with "Trading is unavailable until IB Gateway is connected" |

## After the run

Note anything that behaved differently in issue #33, with the order ids from the Orders page.
