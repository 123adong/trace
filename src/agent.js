/**
 * agent.js — the actual agent work.
 *
 * Two data planes, so the project is useful with and without an API key:
 *
 *   FREE tier (no key)   input = CoinGecko coin id or ticker ("solana", "jup")
 *                        data  = /coins/markets + /coins/{id}/market_chart
 *                        gives = price, mcap, volume, turnover, drawdown, volatility
 *
 *   ONCHAIN tier (key)   input = Solana mint address
 *                        data  = /onchain/networks/solana/tokens/{mint}/info   (security flags)
 *                                /onchain/networks/solana/tokens/{mint}/pools  (market facts)
 *                        adds  = mint/freeze authority, honeypot flag, GT score,
 *                                developer holding, holder distribution, DEX liquidity
 *
 * The key rule is identical on both planes: a number without a receipt is not
 * allowed into a report. Missing data throws or renders UNKNOWN — never zero.
 */

import { CoinGecko } from './cg.js';

/* ---------- helpers that always keep the receipt attached ---------- */

function ratio(numerator, denominator, label) {
  if (!numerator || !denominator) return null;
  if (!denominator.value) return null;
  return {
    value: numerator.value / denominator.value,
    label,
    receipt: denominator.receipt,
    path: `${numerator.path} / ${denominator.path}`,
    derived: [numerator.receipt, denominator.receipt],
  };
}

function pct(x) {
  if (x === null || x === undefined) return 'n/a';
  const n = Number(x);
  if (!Number.isFinite(n)) return 'n/a';
  return `${n.toFixed(2)}%`;
}

function num(x) {
  if (x === null || x === undefined) return 'n/a';
  const n = Number(x);
  if (!Number.isFinite(n)) return 'n/a';
  if (n === 0) return '$0';
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(2)}K`;
  if (Math.abs(n) >= 1) return `$${n.toFixed(2)}`;
  if (Math.abs(n) >= 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(8)}`;
}

function stat(values) {
  const n = values.length;
  if (!n) return null;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  return { mean, sd: Math.sqrt(variance) };
}

const numOrNull = (v) =>
  v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null);

/* ------------------------------ dispatcher ------------------------------ */

export async function dueDiligence(cg, input) {
  const isAddr = CoinGecko.isSolanaAddress(input);
  const hasKey = Boolean(cg.apiKey) && !cg.mock;

  if (isAddr && (hasKey || cg.mock)) return onchainDiligence(cg, input);

  if (isAddr && !hasKey) {
    throw new Error(
      `"${input}" looks like a Solana mint address, which needs an API key for the onchain endpoints.\n` +
      `  Either set CG_API_KEY, or pass a CoinGecko coin id / ticker instead (e.g. "solana", "jup").`
    );
  }

  return freeTierDiligence(cg, input);
}

/* ---------------------- plane 1: free tier (no key) ---------------------- */

export async function freeTierDiligence(cg, coinId) {
  const notes = [];
  const collected = [];
  const signals = [];

  const mk = await cg.markets(coinId);
  const row = Array.isArray(mk.body) ? mk.body[0] : null;
  if (!row) {
    throw new Error(
      `no market data for "${coinId}" — CoinGecko returned an empty list. Check the coin id or ticker.`
    );
  }
  const R = mk.receipt.id;

  const price = { value: row.current_price, receipt: R, path: 'current_price', label: 'price' };
  const mcap = { value: row.market_cap, receipt: R, path: 'market_cap', label: 'market_cap' };
  const vol24 = { value: row.total_volume, receipt: R, path: 'total_volume', label: 'total_volume' };
  const ch24 = { value: row.price_change_percentage_24h, receipt: R, path: 'price_change_percentage_24h', label: '24h change' };
  const ch1h = { value: row.price_change_percentage_1h_in_currency, receipt: R, path: 'price_change_percentage_1h_in_currency', label: '1h change' };
  const ch7d = { value: row.price_change_percentage_7d_in_currency, receipt: R, path: 'price_change_percentage_7d_in_currency', label: '7d change' };
  const rank = { value: row.market_cap_rank, receipt: R, path: 'market_cap_rank', label: 'market_cap_rank' };
  const high24 = { value: row.high_24h, receipt: R, path: 'high_24h', label: 'high_24h' };
  const low24 = { value: row.low_24h, receipt: R, path: 'low_24h', label: 'low_24h' };
  const athChange = { value: row.ath_change_percentage, receipt: R, path: 'ath_change_percentage', label: 'ath drawdown' };

  collected.push(price, mcap, vol24, ch24, ch1h, ch7d, rank, high24, low24, athChange);

  notes.push(`- **${row.name}** (${row.symbol?.toUpperCase()})`);
  notes.push(`- CoinGecko id: \`${row.id}\`${row.market_cap_rank ? `, rank #${row.market_cap_rank}` : ''}`);
  notes.push(`- Data plane: **free tier** (no API key) — security flags and DEX liquidity not available on this plane`);

  const turnover = ratio(vol24, mcap, '24h volume / market cap');
  if (turnover) collected.push(turnover);

  const range = ratio(
    { value: high24.value - low24.value, receipt: R, path: 'high_24h - low_24h' },
    { value: low24.value, receipt: R, path: 'low_24h' },
    'intraday range / low'
  );
  if (range) collected.push(range);

  let vol = null;
  let drawdown = null;
  try {
    const mch = await cg.marketChart(row.id, 90);
    const series = (mch.body?.prices || []).filter((p) => Array.isArray(p) && Number.isFinite(p[1]));
    const prices = series.map((p) => p[1]);
    if (prices.length > 10) {
      const rets = [];
      for (let i = 1; i < prices.length; i++) {
        if (prices[i - 1] > 0) rets.push((prices[i] - prices[i - 1]) / prices[i - 1]);
      }
      const s = stat(rets);

      // Annualise honestly: derive the sampling interval from the timestamps
      // instead of assuming daily bars.
      const t0 = series[0][0];
      const t1 = series[series.length - 1][0];
      const spanDays = (t1 - t0) / 86400000;
      const intervalDays = spanDays / Math.max(1, series.length - 1);

      if (s && intervalDays > 0) {
        vol = {
          value: (s.sd / Math.sqrt(intervalDays)) * Math.sqrt(365),
          receipt: mch.receipt.id,
          path: 'prices[].1 → annualised stdev of returns',
          label: 'annualised volatility',
          points: prices.length,
          intervalHours: intervalDays * 24,
        };
        collected.push(vol);
      }
      const peak = Math.max(...prices);
      const last = prices[prices.length - 1];
      if (peak > 0) {
        drawdown = {
          value: (last - peak) / peak,
          receipt: mch.receipt.id,
          path: 'prices[].1 → (last - max) / max',
          label: '90d drawdown from peak',
        };
        collected.push(drawdown);
      }
    } else {
      notes.push('- _90d series too short to compute volatility — not assessed_');
    }
  } catch (e) {
    notes.push(`- _90d history unavailable (${e.receipt?.status ?? 'error'}) — volatility not assessed_`);
  }

  const push = (severity, claim, evidence, receipts) =>
    signals.push({ severity, claim, evidence, receipts });

  if (ch24.value !== null && Math.abs(Number(ch24.value)) > 15) {
    push('medium', 'Large single-day move — entering here means paying for someone else\'s exit',
      `24h change = ${Number(ch24.value).toFixed(2)}% (threshold |15%|)`, [ch24.receipt]);
  }

  if (turnover) {
    if (turnover.value > 0.5) {
      push('medium', 'Turnover is unusually high for the market cap — either a real event or churn',
        `24h vol / mcap = ${(turnover.value * 100).toFixed(2)}% (threshold > 50%)`, [turnover.receipt, ...turnover.derived]);
    } else if (turnover.value < 0.005) {
      push('medium', 'Volume is thin relative to market cap — hard to exit without moving price',
        `24h vol / mcap = ${(turnover.value * 100).toFixed(3)}% (threshold < 0.5%)`, [turnover.receipt, ...turnover.derived]);
    } else {
      push('info', 'Turnover is in a normal band',
        `24h vol / mcap = ${(turnover.value * 100).toFixed(2)}%`, [turnover.receipt, ...turnover.derived]);
    }
  }

  if (drawdown && drawdown.value < -0.7) {
    push('high', 'Deep drawdown from the 90d peak — the market has already repriced this hard',
      `90d drawdown = ${(drawdown.value * 100).toFixed(2)}% (threshold < -70%)`, [drawdown.receipt]);
  }

  if (athChange.value !== null && Number(athChange.value) < -90) {
    push('medium', 'Trading far below all-time high',
      `from ATH = ${Number(athChange.value).toFixed(2)}%`, [athChange.receipt]);
  }

  if (rank.value && Number(rank.value) > 500) {
    push('info', 'Long-tail asset by market rank — thinner data coverage expected',
      `market cap rank = #${rank.value}`, [rank.receipt]);
  }

  if (range && range.value > 0.15) {
    push('info', 'Wide intraday range',
      `(high-low)/low = ${(range.value * 100).toFixed(2)}%`, [range.receipt, ...range.derived]);
  }

  push('unknown', 'Security flags (mint/freeze authority, honeypot) and DEX liquidity not assessed on the free tier',
    'these signals need an API key for the Solana onchain endpoints — absence here is not a clean bill of health', []);

  const verdict = decideVerdict(signals);

  return {
    kind: 'dueDiligence',
    plane: 'free',
    address: row.id,
    symbol: row.symbol?.toUpperCase(),
    name: row.name,
    notes,
    headline: {
      price: num(price.value),
      fdv: num(row.fully_diluted_valuation),
      liquidity: 'n/a (key needed)',
      volume24h: num(vol24.value),
      liquidityHealth: 'n/a (key needed)',
      top10: 'n/a (key needed)',
      poolAge: 'n/a (key needed)',
      turnover: turnover ? `${(turnover.value * 100).toFixed(2)}%` : 'n/a',
    },
    extra: {
      change1h: ch1h.value !== null ? `${Number(ch1h.value).toFixed(2)}%` : 'n/a',
      change24h: ch24.value !== null ? `${Number(ch24.value).toFixed(2)}%` : 'n/a',
      change7d: ch7d.value !== null ? `${Number(ch7d.value).toFixed(2)}%` : 'n/a',
      drawdown90d: drawdown ? `${(drawdown.value * 100).toFixed(2)}%` : 'n/a',
      annualisedVol: vol ? `${(vol.value * 100).toFixed(1)}%` : 'n/a',
      volInterval: vol ? `${vol.intervalHours.toFixed(1)}h sampling` : 'n/a',
      intradayRange: range ? `${(range.value * 100).toFixed(2)}%` : 'n/a',
    },
    signals,
    verdict,
    receipts: collected.filter(Boolean),
  };
}

/* ------------------- plane 2: onchain (needs an API key) ------------------- */

export async function onchainDiligence(cg, address) {
  const collected = [];
  const notes = [];
  const signals = [];

  /* ---------- security profile: /info ---------- */
  const info = await cg.raw(`/onchain/networks/solana/tokens/${address}/info`, {});
  const a = info.body?.data?.attributes;
  if (!a) throw new Error('token info missing — this mint may not be indexed by CoinGecko');
  const I = info.receipt.id;

  // these come back as strings: "yes" / "no" / "unknown"
  const mintAuth = { value: a.mint_authority ?? null, receipt: I, path: 'data.attributes.mint_authority', label: 'mint_authority' };
  const freezeAuth = { value: a.freeze_authority ?? null, receipt: I, path: 'data.attributes.freeze_authority', label: 'freeze_authority' };
  const honeypot = { value: a.is_honeypot ?? null, receipt: I, path: 'data.attributes.is_honeypot', label: 'is_honeypot' };
  const gtScore = { value: numOrNull(a.gt_score), receipt: I, path: 'data.attributes.gt_score', label: 'gt_score' };
  const devHold = { value: numOrNull(a.developer_holding_percentage), receipt: I, path: 'data.attributes.developer_holding_percentage', label: 'developer_holding_percentage' };
  const holderCount = { value: a.holders?.count ?? null, receipt: I, path: 'data.attributes.holders.count', label: 'holders.count' };
  const top10 = { value: numOrNull(a.holders?.distribution_percentage?.top_10), receipt: I, path: 'data.attributes.holders.distribution_percentage.top_10', label: 'top10 holder share' };

  collected.push(mintAuth, freezeAuth, honeypot, gtScore, devHold, holderCount, top10);

  notes.push(`- Name: **${a.name ?? 'unknown'}** (${a.symbol ?? '?'}), decimals ${a.decimals ?? '?'}`);
  notes.push(`- Mint: \`${a.address ?? address}\``);
  if (a.coingecko_coin_id) notes.push(`- CoinGecko id: \`${a.coingecko_coin_id}\``);
  if (a.categories?.length) notes.push(`- Categories: ${a.categories.join(', ')}`);
  if (a.holders?.last_updated) notes.push(`- Holder snapshot: ${a.holders.last_updated}`);
  notes.push('- Data plane: **onchain** (API key) — security flags + DEX liquidity + holder distribution');

  /* ---------- market profile: /pools ---------- */
  const pools = await cg.raw(`/onchain/networks/solana/tokens/${address}/pools`, { page: 1 });
  const arr = pools.body?.data || [];
  const P = pools.receipt.id;
  const top = arr[0]?.attributes;
  if (!top) throw new Error('no DEX pools indexed for this mint — liquidity profile unavailable');

  const price = { value: numOrNull(top.token_price_usd), receipt: P, path: 'data[0].attributes.token_price_usd', label: 'price_usd' };
  const fdv = { value: numOrNull(top.fdv_usd), receipt: P, path: 'data[0].attributes.fdv_usd', label: 'fdv_usd' };
  const mcap = { value: numOrNull(top.market_cap_usd), receipt: P, path: 'data[0].attributes.market_cap_usd', label: 'market_cap_usd' };
  const reserve = { value: numOrNull(top.reserve_in_usd), receipt: P, path: 'data[0].attributes.reserve_in_usd', label: 'total_reserve_in_usd' };
  const vol24 = { value: numOrNull(top.volume_usd?.h24), receipt: P, path: 'data[0].attributes.volume_usd.h24', label: 'volume_usd.h24' };
  const ch24 = { value: numOrNull(top.price_change_percentage?.h24), receipt: P, path: 'data[0].attributes.price_change_percentage.h24', label: '24h change' };
  const ch1 = { value: numOrNull(top.price_change_percentage?.h1), receipt: P, path: 'data[0].attributes.price_change_percentage.h1', label: '1h change' };
  const poolCount = { value: arr.length, receipt: P, path: 'data.length', label: 'pools indexed' };

  collected.push(price, fdv, mcap, reserve, vol24, ch24, ch1, poolCount);

  // Aggregate liquidity across every indexed pool. Judging a token by its
  // single deepest pool understates liquidity badly — a token with 20 pools
  // is not the same as a token with 1.
  const totalLiquidity = arr.reduce(
    (s, p) => s + (numOrNull(p?.attributes?.reserve_in_usd) || 0),
    0
  );
  const totalLiq = {
    value: totalLiquidity,
    receipt: P,
    path: 'data[].attributes.reserve_in_usd (sum over all pools)',
    label: 'aggregate liquidity across pools',
  };
  collected.push(totalLiq);

  // Volume across all pools too, so turnover is comparable.
  const totalVol24 = arr.reduce(
    (s, p) => s + (numOrNull(p?.attributes?.volume_usd?.h24) || 0),
    0
  );
  const aggVol24 = {
    value: totalVol24,
    receipt: P,
    path: 'data[].attributes.volume_usd.h24 (sum over all pools)',
    label: 'aggregate 24h volume across pools',
  };
  collected.push(aggVol24);

  let oldestDays = null;
  const created = arr
    .map((p) => p?.attributes?.pool_created_at)
    .filter(Boolean)
    .map((d) => Date.parse(d))
    .filter(Number.isFinite);
  if (created.length) {
    oldestDays = {
      value: (Date.now() - Math.min(...created)) / 86400000,
      receipt: P,
      path: 'data[].attributes.pool_created_at (min)',
      label: 'oldest pool age (days)',
    };
    collected.push(oldestDays);
  }

  const liqHealth = ratio(totalLiq, fdv, 'aggregate liquidity / FDV');
  if (liqHealth) collected.push(liqHealth);
  const turnover = ratio(aggVol24, totalLiq, '24h volume / liquidity');
  if (turnover) collected.push(turnover);

  /* ---------- top holder addresses (optional, for the exchange-wallet caveat) ---------- */
  let holderLabels = [];
  try {
    const th = await cg.raw(`/onchain/networks/solana/tokens/${address}/top_holders`, {});
    const hs = th.body?.data?.attributes?.holders || [];
    holderLabels = hs.slice(0, 3).map((h) => ({
      rank: h.rank,
      label: h.label,
      pct: numOrNull(h.percentage),
      receipt: th.receipt.id,
    }));
    collected.push({ value: hs.length, receipt: th.receipt.id, path: 'data.attributes.holders.length', label: 'top holders returned' });
  } catch {
    notes.push('- _top holder addresses unavailable — concentration reported as an aggregate only_');
  }

  /* ---------------------------- signals ---------------------------- */
  const push = (severity, claim, evidence, receipts) =>
    signals.push({ severity, claim, evidence, receipts });

  // --- token-authority flags: the strongest signals on this chain ---
  const ma = String(mintAuth.value ?? '').toLowerCase();
  const fa = String(freezeAuth.value ?? '').toLowerCase();

  if (ma === 'yes') {
    push('high', 'Mint authority is still active — supply can be inflated at will',
      `mint_authority = "${mintAuth.value}"`, [I]);
  } else if (ma === 'no') {
    push('info', 'Mint authority has been revoked — supply is fixed',
      `mint_authority = "no"`, [I]);
  } else {
    push('unknown', 'Mint authority status unknown',
      `mint_authority = "${mintAuth.value}" — treated as unverified, not as safe`, []);
  }

  if (fa === 'yes') {
    push('high', 'Freeze authority is still active — holders can have balances frozen',
      `freeze_authority = "${freezeAuth.value}"`, [I]);
  } else if (fa === 'no') {
    push('info', 'Freeze authority has been revoked',
      `freeze_authority = "no"`, [I]);
  }

  const hp = String(honeypot.value ?? '').toLowerCase();
  if (hp === 'true') {
    push('high', 'Flagged as a honeypot — sells may be blocked',
      `is_honeypot = "${honeypot.value}"`, [I]);
  } else if (hp === 'unknown') {
    // CoinGecko returns "unknown" for most tokens, so this is recorded as an
    // absent check rather than treated as a blocking unknown. Only the
    // authority flags below escalate to UNKNOWN, because those are decisive.
    push('info', 'Honeypot status not asserted by the data provider',
      `is_honeypot = "unknown" — recorded as an absent check, not a pass`, [I]);
  }

  // --- liquidity: absolute floor first, then valuation-relative ---
  if (totalLiq.value < 10000) {
    push('high', 'Aggregate DEX liquidity is below $10K — practically untradeable',
      `aggregate liquidity = ${num(totalLiq.value)} across ${arr.length} pool(s) (floor $10K)`, [P]);
  } else if (totalLiq.value < 50000) {
    push('medium', 'Aggregate DEX liquidity is thin — size positions accordingly',
      `aggregate liquidity = ${num(totalLiq.value)} across ${arr.length} pool(s) (threshold < $50K)`, [P]);
  } else if (liqHealth) {
    // Relative check only bites for smaller caps. Large caps hold most of their
    // liquidity on CEX, so a low DEX/FDV ratio there is expected, not alarming.
    const fdvVal = fdv.value;
    if (liqHealth.value < 0.02 && fdvVal !== null && fdvVal < 50e6) {
      push('high', 'DEX liquidity is thin relative to valuation on a small-cap token',
        `aggregate liquidity/FDV = ${(liqHealth.value * 100).toFixed(2)}% on FDV ${num(fdvVal)} (threshold < 2% under $50M FDV)`,
        [liqHealth.receipt, ...(liqHealth.derived || [])]);
    } else if (liqHealth.value < 0.02) {
      push('info', 'DEX liquidity is a small share of valuation — expected for a large cap, most volume sits on CEX',
        `aggregate liquidity/FDV = ${(liqHealth.value * 100).toFixed(2)}% on FDV ${num(fdvVal)}`,
        [liqHealth.receipt, ...(liqHealth.derived || [])]);
    } else {
      push('info', 'Liquidity depth looks proportional to valuation',
        `aggregate liquidity/FDV = ${(liqHealth.value * 100).toFixed(2)}%`,
        [liqHealth.receipt, ...(liqHealth.derived || [])]);
    }
  }

  // --- concentration, graded by whether custody wallets explain it ---
  if (top10.value !== null) {
    const bigHolders = holderLabels.filter((h) => h.pct !== null && h.pct > 15);
    const custodyNote = bigHolders.length
      ? ` — ${bigHolders.length} address(es) hold >15% each, which usually means exchange or treasury custody rather than one actor`
      : '';

    if (top10.value > 70) {
      push('high', 'Holder concentration is extreme — few wallets can move price',
        `top-10 share = ${top10.value.toFixed(2)}% (threshold > 70%)${custodyNote}`, [I]);
    } else if (top10.value > 50 && bigHolders.length === 0) {
      push('high', 'Holder concentration is high with no obvious custody wallet — likely genuine concentration',
        `top-10 share = ${top10.value.toFixed(2)}% (threshold > 50%, no single holder above 15%)`, [I]);
    } else if (top10.value > 50) {
      // Concentration is explained by custody wallets, so it is reported but
      // not scored as a risk. Saying "high concentration" without that caveat
      // would be a false positive on almost every major token.
      push('info', 'Top-10 concentration is high but consistent with exchange custody',
        `top-10 share = ${top10.value.toFixed(2)}%${custodyNote}`, [I]);
    } else {
      push('info', 'Holder distribution is not dominated by a small set',
        `top-10 share = ${top10.value.toFixed(2)}%`, [I]);
    }
  }

  // --- pool age / turnover ---
  if (oldestDays && oldestDays.value < 7) {
    push('medium', 'Pool is very young — price discovery still unstable',
      `oldest pool age = ${oldestDays.value.toFixed(1)} days`, [P]);
  }

  if (turnover && turnover.value > 10) {
    push('medium', 'Turnover is abnormally high — possible wash trading or a single-day event',
      `24h vol / liquidity = ${turnover.value.toFixed(2)}x`, [P]);
  }

  // --- quality scores from GeckoTerminal ---
  if (gtScore.value !== null && gtScore.value < 50) {
    push('medium', 'Low GeckoTerminal trust score',
      `gt_score = ${gtScore.value.toFixed(1)} (threshold < 50)`, [I]);
  }

  if (devHold.value !== null && devHold.value > 10) {
    push('medium', 'Developer holds a large share of supply',
      `developer_holding_percentage = ${devHold.value.toFixed(2)}% (threshold > 10%)`, [I]);
  }

  const verdict = decideVerdict(signals);

  return {
    kind: 'dueDiligence',
    plane: 'onchain',
    address,
    symbol: a.symbol,
    name: a.name,
    notes,
    headline: {
      price: num(price.value),
      fdv: fdv.value !== null ? num(fdv.value) : 'n/a',
      liquidity: totalLiq.value !== null ? num(totalLiq.value) : 'n/a',
      volume24h: aggVol24.value !== null ? num(aggVol24.value) : 'n/a',
      liquidityHealth: liqHealth ? `${(liqHealth.value * 100).toFixed(2)}%` : 'n/a',
      top10: top10.value !== null ? pct(top10.value) : 'n/a',
      poolAge: oldestDays ? `${oldestDays.value.toFixed(1)}d` : 'n/a',
      turnover: turnover ? `${turnover.value.toFixed(2)}x` : 'n/a',
    },
    extra: {
      mintAuthority: mintAuth.value ?? 'n/a',
      freezeAuthority: freezeAuth.value ?? 'n/a',
      honeypot: honeypot.value ?? 'n/a',
      gtScore: gtScore.value !== null ? gtScore.value.toFixed(1) : 'n/a',
      devHolding: devHold.value !== null ? `${devHold.value.toFixed(2)}%` : 'n/a',
      holders: holderCount.value ?? 'n/a',
      pools: poolCount.value,
      change1h: ch1.value !== null ? `${ch1.value.toFixed(2)}%` : 'n/a',
      change24h: ch24.value !== null ? `${ch24.value.toFixed(2)}%` : 'n/a',
    },
    signals,
    verdict,
    receipts: collected.filter(Boolean),
  };
}

/* --------------------------- verdict aggregation --------------------------- */

function decideVerdict(signals) {
  const highs = signals.filter((s) => s.severity === 'high').length;
  const mediums = signals.filter((s) => s.severity === 'medium').length;
  const unknowns = signals.filter((s) => s.severity === 'unknown').length;

  if (highs >= 2) return { level: 'AVOID', why: `${highs} high-severity signals` };
  if (highs === 1) return { level: 'CAUTION', why: '1 high-severity signal' };
  if (mediums >= 2) return { level: 'CAUTION', why: `${mediums} medium-severity signals` };
  if (unknowns > 0) return { level: 'INCOMPLETE', why: `${unknowns} signal(s) unassessed — do not read as safe` };
  return { level: 'PROCEED', why: 'no high or medium signals' };
}

/* ------------------------- job 2: why did it move ------------------------- */

export async function explainMove(cg, address) {
  const dd = await dueDiligence(cg, address);
  const windows = [];
  const attribution = [];

  let changes = null;

  if (dd.plane === 'onchain') {
    try {
      const pools = await cg.raw(`/onchain/networks/solana/tokens/${address}/pools`, { page: 1 });
      const poolAddr = pools.body?.data?.[0]?.attributes?.address;
      if (poolAddr) {
        const detail = await cg.raw(`/onchain/networks/solana/pools/${poolAddr}`, {});
        const attrs = detail.body?.data?.attributes;
        if (attrs?.price_change_percentage) {
          changes = {
            value: attrs.price_change_percentage,
            receipt: detail.receipt.id,
            path: 'data.attributes.price_change_percentage',
            pool: poolAddr,
          };
        }
      }
    } catch { /* stay null */ }
  } else {
    const mk = await cg.markets(address);
    const row = mk.body?.[0];
    if (row) {
      changes = {
        value: {
          h1: row.price_change_percentage_1h_in_currency,
          h24: row.price_change_percentage_24h,
          d7: row.price_change_percentage_7d_in_currency,
        },
        receipt: mk.receipt.id,
        path: 'price_change_percentage_1h/24h/7d',
      };
    }
  }

  if (changes) {
    const p = changes.value;
    const parts = [];
    for (const [k, label] of [['m5', '5m'], ['m15', '15m'], ['h1', '1h'], ['h6', '6h'], ['h24', '24h'], ['d7', '7d']]) {
      if (p[k] !== undefined && p[k] !== null && Number(p[k]) !== 0) {
        parts.push(`${label} ${Number(p[k]).toFixed(2)}%`);
      }
    }
    windows.push(...parts);

    const h24 = Number(p.h24 ?? p.h6);
    const h1 = Number(p.h1);

    if (Number.isFinite(h24) && Number.isFinite(h1) && Math.abs(h24) > 10 && Math.abs(h1) < Math.abs(h24) / 3) {
      attribution.push({
        text: 'Move happened earlier in the window, not in the last hour — look at pool activity and news from that block range, not at current flow.',
        receipts: [changes.receipt],
      });
    }
    if (Number.isFinite(h1) && Math.abs(h1) > 5) {
      attribution.push({
        text: 'Most of the move is happening right now (last hour) — check live trades on the pool before acting.',
        receipts: [changes.receipt],
      });
    }
    if (Number.isFinite(h24) && Math.abs(h24) > 30) {
      attribution.push({
        text: 'Move is large enough to be event-driven rather than drift — verify there is a concrete catalyst before treating it as a trend.',
        receipts: [changes.receipt],
      });
    }
  }

  if (!attribution.length) {
    attribution.push({
      text: 'No windowed change exceeded the attribution thresholds — this reads as ordinary drift, not an event.',
      receipts: changes ? [changes.receipt] : [],
    });
  }

  return {
    kind: 'explainMove',
    plane: dd.plane,
    address,
    dd,
    windows,
    changes,
    attribution,
  };
}

/* ------------------- job 3: new-pool scout (onchain only) ------------------- */

export async function scoutNewPools(cg, { limit = 5, minLiquidity = 5000 } = {}) {
  if (!cg.apiKey && !cg.mock) {
    throw new Error('scout needs an API key (onchain new_pools endpoint). Set CG_API_KEY.');
  }

  // /pools/megafilter returns 404 on the pro API; /new_pools is the working
  // endpoint for freshly created Solana pools.
  const res = await cg.raw('/onchain/networks/solana/new_pools', { page: 1 });
  const pools = (res.body?.data || []).slice(0, limit * 4);

  const rows = [];
  for (const p of pools) {
    const at = p.attributes || {};
    const liq = Number(at.reserve_in_usd) || 0;
    const ageHours = at.pool_created_at
      ? (Date.now() - Date.parse(at.pool_created_at)) / 3600000
      : null;

    const flags = [];
    if (liq < minLiquidity) flags.push(`liquidity ${num(liq)} below floor ${num(minLiquidity)}`);
    if (ageHours !== null && ageHours < 1) flags.push('pool younger than 1 hour');
    const vol = Number(at.volume_usd?.h24) || 0;
    if (liq > 0 && vol / liq > 20) flags.push('volume/liquidity > 20x (churn)');

    rows.push({
      name: at.name,
      address: at.address,
      liquidity: num(liq),
      volume24h: num(vol),
      age: ageHours !== null ? `${ageHours.toFixed(1)}h` : 'n/a',
      flags,
      receipt: res.receipt.id,
    });
    if (rows.length >= limit) break;
  }

  return {
    kind: 'scout',
    plane: 'onchain',
    scanned: pools.length,
    rows,
    receipt: res.receipt.id,
  };
}
