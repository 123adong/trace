# TRACE — submission notes

**Track(s):** Long Tail — AI Agents with Coingecko Data · Analytics, Data & Media with Coingecko Data

**Repo:** https://github.com/123adong/trace
**One line:** a token due-diligence agent where every number carries a receipt pointing at the exact CoinGecko call that produced it.

---

## The problem

Ask an LLM "is this token safe?" and it answers confidently with a liquidity figure it made up. The output is fluent, plausible, and worthless — or expensive.

The Long Tail brief names this directly:

> The best agents are grounded, with every number traceable to data rather than invented.

Most agent submissions handle this with a system prompt that says "do not hallucinate". That is a request, not a mechanism. The reader still has no way to check.

## What TRACE does differently

Grounding is **structural, not aspirational**. Three enforcement points:

**1. Every call is recorded.** The CoinGecko client wraps each HTTP request and appends a receipt:

```js
{
  id: 'r003',
  path: '/onchain/networks/solana/tokens/{mint}/pools',
  params: { page: 1 },
  status: 200,
  body_sha256: 'f32e2698bc7854df…',   // sha256 of the raw response body
  fetched_at: '2026-12-09T03:06:24.737Z'
}
```

**2. Values can only be read through a receipt-bound wrapper.** Nothing reads `body.data.attributes.price_usd` directly. Code calls `cg.read(path, params, jsonPath)` and gets back `{ value, receipt }`. A number without a receipt does not exist as a value in this codebase.

**3. The renderer refuses to print unreceipted signals.**

```js
if (!s.receipts.length && s.severity !== 'unknown') {
  throw new Error(`refusing to render unreceipted signal: ${s.claim}`);
}
```

And missing data is never coerced to zero:

```js
if (value === undefined || value === null) {
  if (required) throw new Error(`required value missing: ${label} at ${path}`);
  return null;   // renders as n/a or UNKNOWN
}
```

That last rule has teeth. `UNKNOWN` produces its own verdict (`INCOMPLETE`), so **a failed API call can never be misread as a clean bill of health**.

This was not theoretical: during development the rule caught a real bug — a derived turnover ratio was computed but never registered in the ledger, and instead of printing a plausible-looking figure the renderer left the receipt column blank.

## The two agents

### `memo` — due diligence

Verdict plus the signals behind it, each scored against a stated threshold.

| signal | trigger | severity |
|---|---|---|
| Thin liquidity | liquidity / FDV < 2% | high |
| Extreme concentration | top-10 holder share > 50% | high |
| Deep drawdown | 90d drawdown < −70% | high |
| Very young pool | oldest pool < 7 days | medium |
| Abnormal turnover | 24h volume / liquidity > 10× | medium |
| Large daily move | \|24h change\| > 15% | medium |
| Holder data missing | endpoint returned nothing | **unknown** |

### `move` — why did it move

Takes the windowed price change and attributes it, narrowly:

- 24h move large but last hour flat → *"the move happened earlier in the window; look at pool activity from that block range, not at current flow"*
- last hour moving > 5% → *"it is happening right now; check live pool trades before acting"*
- otherwise → *"ordinary drift, not an event"*

It states plainly when timing data is unavailable rather than guessing at news.

## Two data planes

The project runs at two levels, so a reviewer can see it work without configuring anything:

| plane | input | data | needs key |
|---|---|---|---|
| **free** | coin id / ticker (`solana`, `jup`) | `/coins/markets`, `/coins/{id}/market_chart` → price, mcap, volume, turnover, drawdown, annualised volatility | no |
| **onchain** | Solana mint address | `/onchain/networks/solana/...` → adds DEX liquidity, holder concentration, pool age | yes |

The free plane is real data, not fixtures. Verified output on SOL: price $59.13, 24h volume $2.63B, 7d −18.09%, 90d drawdown −52.46%, annualised volatility 68.0% at 1.0h sampling.

`--mock` exists so the repo clones and runs with no network at all; it is **not** what the submission demonstrates. Every figure in the submission run carries a receipt.

## Run it

```bash
node src/index.js demo              # fixtures, zero setup
node src/index.js memo solana       # real free-tier data
CG_API_KEY=… node src/index.js memo <solana_mint>   # onchain plane

node src/index.js verify out/memo-xxx.md   # fails if a cited receipt is missing
```

No dependencies. Node 18+.

## Honest limits

- Not financial advice, not a price predictor.
- Never touches keys or signs transactions.
- On the free plane, DEX liquidity and holder concentration are **unmeasured, not zero** — and the report says so in the verdict (`INCOMPLETE`).
- CoinGecko's coverage of very new Solana pools can lag; the agent reports missing data rather than extrapolating.

## Which rubric lines this targets

| brief asks for | where it is answered |
|---|---|
| agents doing real work with live market **and onchain** data | two planes, both live |
| every number traceable to data rather than invented | receipt ledger + receipt-bound reads + render-time refusal + `verify` |
| research · monitoring · decisions · **actions** | `memo` (research + decision), `move` (attribution), `scout` (monitoring new pools) |
| Analytics: "the bar is insight, not just the numbers" | every signal states a threshold and what crossing it *means*, and the verdict aggregates signals instead of dumping metrics |

## Budget note

Every number in a generated memo is reproducible from its audit table: endpoint, params, response sha256, timestamp. Nothing in this project was typed in by hand — including the examples in `examples/`.
