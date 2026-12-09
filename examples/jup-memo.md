# Jupiter (JUP) — due-diligence memo

`JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`

**Verdict: PROCEED** — no high or medium signals

_Data plane: **onchain**_

## Facts

| metric | value | source |
|---|---|---|
| Price | $0.1981 | r001 |
| FDV | $1.36B | r001 |
| 24h volume | $2.42M | r001 |
| Turnover | 0.81x | r002 |
| Liquidity | $2.99M | r001 |
| Liquidity / FDV | 0.22% | r002 |
| Top-10 holder share | 64.70% | r001 |
| Oldest pool age | 1035.1d | r002 |
| mint authority | no | r001 |
| freeze authority | no | r001 |
| honeypot flag | unknown | r001 |
| GT trust score | 89.6 | r001 |
| developer holding | 0.00% | r001 |
| holders | 824824 | r001 |
| pools indexed | 20 | r001 |
| 1h change | 0.00% | r001 |
| 24h change | -0.56% | r001 |


## Signals

- **[INFO]** Mint authority has been revoked — supply is fixed
  - mint_authority = "no" [r001]
- **[INFO]** Freeze authority has been revoked
  - freeze_authority = "no" [r001]
- **[INFO]** Honeypot status not asserted by the data provider
  - is_honeypot = "unknown" — recorded as an absent check, not a pass [r001]
- **[INFO]** DEX liquidity is a small share of valuation — expected for a large cap, most volume sits on CEX
  - aggregate liquidity/FDV = 0.22% on FDV $1.36B [r002]
- **[INFO]** Top-10 concentration is high but consistent with exchange custody
  - top-10 share = 64.70% — 2 address(es) hold >15% each, which usually means exchange or treasury custody rather than one actor [r001]

## Notes

- Name: **Jupiter** (JUP), decimals 6
- Mint: `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`
- CoinGecko id: `jupiter-exchange-solana`
- Categories: Perpetuals Platforms
- Holder snapshot: 2026-12-09T03:24:16Z
- Data plane: **onchain** (API key) — security flags + DEX liquidity + holder distribution

## Source audit trail

| receipt | request | status | body sha256 | fetched at |
|---|---|---|---|---|
| r001 | `GET /onchain/networks/solana/tokens/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN/info` | 200 | `111fcbe6505c28cf…` | 2026-12-09T03:26:00.863Z |
| r002 | `GET /onchain/networks/solana/tokens/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN/pools?page=1` | 200 | `600d5d14ff70b467…` | 2026-12-09T03:26:01.474Z |
| r003 | `GET /onchain/networks/solana/tokens/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN/top_holders` | 200 | `9cb594ab3a73ff34…` | 2026-12-09T03:26:01.673Z |

_Every number above is bound to a receipt id in this table. Missing data is reported as `n/a` or `UNKNOWN`, never as zero._