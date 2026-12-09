# TRACE

**Grounded token intelligence for Solana. Every number carries a receipt.**

Built for the [Long Tail: AI Agents with Coingecko Data](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data) track.

---

## The problem this solves

An LLM asked "is this token safe?" will happily invent a liquidity figure, a holder percentage, a market cap. The output reads confidently and is worthless — or worse, it moves money.

The Long Tail brief is explicit:

> The best agents are grounded, with **every number traceable to data rather than invented**.

Most agent submissions satisfy that with a system prompt saying "do not hallucinate", then a model call, then a formatted answer nobody can audit. That is a request, not a mechanism.

TRACE makes it **structural instead of aspirational**.

## How grounding is enforced

**1. Every HTTP call lands in a receipt ledger.**

```js
{
  id: 'r001',
  path: '/onchain/networks/solana/tokens/{mint}/info',
  params: {},
  status: 200,
  body_sha256: '0b8683400412494b…',   // sha256 of the raw response body
  fetched_at: '2026-12-09T03:23:26.952Z'
}
```

**2. Values are only readable through a receipt-bound wrapper.** Nothing reads `body.data.attributes.price_usd` directly; code calls `cg.read(path, params, jsonPath)` and receives `{ value, receipt }`. A value without a receipt does not exist in this codebase.

**3. The renderer refuses to print an unreceipted signal.**

```js
if (!s.receipts.length && s.severity !== 'unknown') {
  throw new Error(`refusing to render unreceipted signal: ${s.claim}`);
}
```

**4. Missing data never becomes zero.**

```js
if (value === undefined || value === null) {
  if (required) throw new Error(`required value missing: ${label} at ${path}`);
  return null;   // renders as n/a or UNKNOWN
}
```

Point 4 has teeth: `UNKNOWN` on a decisive field produces its own verdict (`INCOMPLETE`), so **a failed API call can never be misread as a clean bill of health**.

This rule caught a real bug during development — a derived turnover ratio was computed but never registered in the ledger, and rather than printing a plausible-looking number the renderer left the receipt column blank.

## Two data planes

| plane | input | data | needs key |
|---|---|---|---|
| **free** | coin id / ticker (`solana`, `jup`) | `/coins/markets`, `/coins/{id}/market_chart` | no |
| **onchain** | Solana mint address | `/onchain/networks/solana/tokens/{mint}/info` + `/pools` | yes |

The free plane is real data, not fixtures. Verified on SOL: price $59.13, 24h volume $2.63B, 7d −18.09%, 90d drawdown −52.46%, annualised volatility 68.0% at 1.0h sampling.

`--mock` exists so the repo clones and runs with zero network; it is **not** what the submission demonstrates.

## Three agents

### `memo` — due diligence

Onchain-tier signals, all read from `/info` (security) and `/pools` (market):

| signal | field | trigger | severity |
|---|---|---|---|
| **Mint authority live** | `mint_authority` | `"yes"` — supply can be inflated | **high** |
| **Freeze authority live** | `freeze_authority` | `"yes"` — balances can be frozen | **high** |
| **Honeypot** | `is_honeypot` | `"true"` | **high** |
| Liquidity floor | Σ `reserve_in_usd` | < $10K aggregate | **high** |
| Liquidity thin | Σ liquidity / FDV | < 2% **and** FDV < $50M | **high** |
| Concentration | `holders.distribution_percentage.top_10` | > 70%, or > 50% with no >15% single holder | **high** |
| Thin liquidity | Σ `reserve_in_usd` | < $50K | medium |
| Young pool | `pool_created_at` | oldest < 7 days | medium |
| Abnormal turnover | Σ vol / Σ liquidity | > 10× | medium |
| Low trust score | `gt_score` | < 50 | medium |
| Developer holding | `developer_holding_percentage` | > 10% | medium |
| Authority unknown | `mint_authority` | not `yes`/`no` | **UNKNOWN** |

Two calibration decisions that matter more than they look:

**Liquidity is summed across all pools.** Judging a token by its single deepest pool understates it badly — JUP has 20 indexed pools, and single-pool liquidity read as $1.36M against a $1.36B FDV (0.10%), which looked alarming and was wrong. Summed, it is $3.00M.

**Concentration is graded by custody shape.** JUP's top-10 hold 64.70%, but two addresses hold >15% each — exchange or treasury custody, not one actor dumping on you. The high-concentration *high* is reserved for 70%+ or for 50%+ with no large single holder. Without this, almost every major token reads as a false positive.

### `move` — why did it move

Takes the windowed change and attributes it narrowly:

- 24h large but last hour flat → *"the move happened earlier in the window; look at pool activity from that block range, not at current flow"*
- last hour > 5% → *"it is happening right now; check live trades before acting"*
- 24h > 30% → *"large enough to be event-driven; verify a catalyst before treating it as trend"*
- otherwise → *"ordinary drift, not an event"*

It says plainly when timing data is unavailable instead of guessing at news.

### `scout` — new-pool screening

Reads `/onchain/networks/solana/new_pools`, flags pools below a liquidity floor, younger than an hour, or with volume/liquidity above 20× (churn signal).

## Verified behaviour

| token | verdict | why |
|---|---|---|
| JUP | `PROCEED` | mint/freeze revoked, GT 89.6, liquidity $3.00M, concentration explained by custody |
| BONK | `PROCEED` | mint/freeze revoked, top-10 40.97%, liquidity $646.72K |
| WIF | `PROCEED` | mint/freeze revoked, top-10 44.88%, liquidity $3.50M |
| PYTH | `PROCEED` | mint/freeze revoked, top-10 45.61%, liquidity $388.87K |
| 6 freshly-created pools | `CAUTION` | `aggregate DEX liquidity below $10K — practically untradeable` |

Major tokens are not flagged; brand-new ones are. That separation is the whole point — a tool that returns the same verdict for everything is useless.

## Run it

```bash
node src/index.js demo                  # fixtures, zero setup
node src/index.js memo solana           # real free-tier data, no key
node src/index.js memo <solana_mint>    # onchain plane (key required)
node src/index.js move <solana_mint>
node src/index.js scout

node src/index.js verify out/memo-xxx.md   # fails if a cited receipt is missing
```

```bash
cat > .env <<'EOF'
CG_API_KEY=your_key
CG_PLAN=analyst
EOF
```

`.env` is gitignored. The Coingecko hackathon terms forbid publishing the key, so it must never appear in a public repo.

No dependencies. Node 18+ (`fetch` built in).

## How Coingecko API is used

TRACE is a thin, auditable layer over the CoinGecko onchain API — the data *is* the product, not decoration. Every conclusion maps to a specific endpoint:

| what the agent concludes | CoinGecko endpoint that proves it |
|---|---|
| mint / freeze authority still live | `/onchain/networks/solana/tokens/{mint}/info` |
| honeypot flag | same |
| GeckoTerminal trust score | same |
| developer holding % | same |
| top-10 holder concentration | same (`holders.distribution_percentage.top_10`) |
| price, FDV, market cap | `/onchain/networks/solana/tokens/{mint}/pools` |
| liquidity, summed over **all** pools | same (`reserve_in_usd`) |
| volume and windowed price change | same (`volume_usd`, `price_change_percentage`) |
| pool age | same (`pool_created_at`) |
| top holder addresses | `/onchain/networks/solana/tokens/{mint}/top_holders` |
| new-pool screening | `/onchain/networks/solana/new_pools` |
| free-tier fallback | `/coins/markets`, `/coins/{id}/market_chart` |

Every call is recorded with endpoint, params, response sha256 and timestamp; every figure in a report cites its receipt id. Nothing in the output is typed by hand or produced by a language model.

**Attribution.** CoinGecko data is credited in the footer of every generated page, and the endpoint plus response hash is printed beside each figure and repeated in full in the audit table.

## How Solana is used

The product is Solana-native, not Solana-themed:

- **Input is a Solana mint address** (base58, validated before any request is made). EVM addresses and malformed input are rejected with a clear message rather than silently failing.
- **Data comes from Solana's onchain endpoints** — `network: solana` across token info, pools, holders and new-pool discovery.
- **The decisive signals are Solana-specific.** SPL token **mint authority** and **freeze authority** are checked as their own high-severity findings. A live mint authority means supply can be inflated at will; a live freeze authority means holders can be locked out of their own balances. Both are read from chain state via the API, and both are absent on most other chains.
- **Holder distribution** is read from Solana's on-chain holder set, with exchange-custody shape inferred from the top-address percentages rather than assumed.
- **Liquidity and pool age are DEX-level**, read per Solana pool and summed, instead of trusting a single aggregate price.

It does not sign transactions or hold keys — this is a research/decision agent, which the track FAQ explicitly allows: *"Research, monitoring and reporting agents are just as welcome."*

## Coingecko endpoints used

| purpose | endpoint |
|---|---|
| security flags, holder distribution | `/onchain/networks/solana/tokens/{mint}/info` |
| price, FDV, liquidity, volume, pool age | `/onchain/networks/solana/tokens/{mint}/pools` |
| top holder addresses | `/onchain/networks/solana/tokens/{mint}/top_holders` |
| new-pool screening | `/onchain/networks/solana/new_pools` |
| free tier: market snapshot | `/coins/markets`, `/coins/{id}/market_chart` |

## Layout

```
src/
  cg.js        CoinGecko client + receipt ledger + rate-limit handling + fixtures
  agent.js     dueDiligence() · explainMove() · scoutNewPools()
  render.js    markdown memo + self-contained HTML, enforces receipts
  index.js     CLI + .env loader
```

## Honest limits

- Not financial advice, not a price predictor.
- Never touches keys or signs transactions.
- `is_honeypot` is `"unknown"` for most tokens; that is recorded as an absent check, not as a pass, and only authority flags escalate to `INCOMPLETE`.
- DEX liquidity excludes CEX order books, so liquidity/FDV is only scored for sub-$50M FDV tokens.
- Very new mints may be unindexed; the agent reports that rather than extrapolating.
- Free tier rate-limits hard (~30 req/min); the client spaces requests and backs off, and an Analyst key removes most of that pain.

## Why it fits this track

| brief asks for | where |
|---|---|
| agents doing real work with **live market and onchain data** | three agents, both planes live |
| **every number traceable** rather than invented | receipt ledger + receipt-bound reads + render-time refusal + `verify` |
| research · monitoring · decisions · actions | `memo` (research + decision), `move` (attribution), `scout` (monitoring) |
| Analytics: "the bar is insight, not just the numbers" | every signal states a threshold and what crossing it means; the verdict aggregates signals instead of dumping metrics |

---

MIT.
