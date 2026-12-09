/**
 * cg.js — CoinGecko client with a provenance ledger.
 *
 * Design rule for this project:
 *   A number without a receipt is not allowed to enter a report.
 *
 * Every HTTP call is recorded in the ledger with:
 *   receipt id, endpoint, params, fetched_at, sha256 of the raw body,
 *   the exact JSON path each value was read from.
 *
 * Downstream code can only consume values through `read()`, which returns a
 * Receipted value: { value, receipt }. The renderer prints those receipts.
 * If a number has no receipt, `read()` throws. That makes "invented numbers"
 * structurally impossible rather than merely discouraged.
 */

import crypto from 'node:crypto';

const DEMO_BASE = 'https://api.coingecko.com/api/v3';
const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';

export class ReceiptLedger {
  constructor() {
    this.receipts = new Map();
    this.seq = 0;
  }

  add(entry) {
    const id = `r${String(++this.seq).padStart(3, '0')}`;
    const receipt = { id, ...entry };
    this.receipts.set(id, receipt);
    return receipt;
  }

  get(id) {
    const r = this.receipts.get(id);
    if (!r) throw new Error(`unknown receipt ${id}`);
    return r;
  }

  all() {
    return [...this.receipts.values()];
  }

  /** Human-readable audit trail — this is what gets appended to every memo. */
  toMarkdown() {
    const rows = this.all().map((r) => {
      const qs = Object.entries(r.params || {})
        .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
        .join('&');
      return `| ${r.id} | \`GET ${r.path}${qs ? '?' + qs : ''}\` | ${r.status} | \`${r.body_sha256.slice(0, 16)}…\` | ${r.fetched_at} |`;
    });
    return [
      '| receipt | request | status | body sha256 | fetched at |',
      '|---|---|---|---|---|',
      ...rows,
    ].join('\n');
  }
}

export class CoinGecko {
  constructor({ apiKey, plan = 'demo', ledger = new ReceiptLedger(), mock = false } = {}) {
    this.apiKey = apiKey || process.env.CG_API_KEY || '';
    this.plan = (process.env.CG_PLAN || plan).toLowerCase();
    this.base = this.plan === 'pro' || this.plan === 'analyst' ? PRO_BASE : DEMO_BASE;
    this.ledger = ledger;
    this.mock = mock || process.env.TRACE_MOCK === '1';
    this.cache = new Map();
  }

  /**
   * Solana mints are base58 and 32–44 chars. Anything else is treated as a
   * CoinGecko coin id or ticker, which the free tier supports without a key.
   * This is what lets the project demo real data with zero configuration.
   */
  static isSolanaAddress(s) {
    return typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
  }

  /** Free-tier friendly: full market snapshot by coin id. */
  async markets(ids) {
    return this.raw('/coins/markets', {
      vs_currency: 'usd',
      ids: Array.isArray(ids) ? ids.join(',') : ids,
      price_change_percentage: '1h,24h,7d',
    });
  }

  /** Free-tier friendly: historical series. */
  async marketChart(id, days = 30) {
    return this.raw(`/coins/${id}/market_chart`, { vs_currency: 'usd', days });
  }

  headers() {
    const h = { accept: 'application/json' };
    if (this.apiKey) {
      if (this.plan === 'demo') h['x-cg-demo-api-key'] = this.apiKey;
      else h['x-cg-pro-api-key'] = this.apiKey;
    }
    return h;
  }

  /** Raw fetch + receipt. Returns { body, receipt }. */
  async raw(path, params = {}) {
    const cacheKey = path + JSON.stringify(params);
    if (this.cache.has(cacheKey)) return this.cache.get(cacheKey);

    if (this.mock) {
      const body = mockFor(path, params);
      const text = JSON.stringify(body);
      const receipt = this.ledger.add({
        path,
        params,
        status: 200,
        body_sha256: crypto.createHash('sha256').update(text).digest('hex'),
        fetched_at: new Date().toISOString(),
        source: 'MOCK',
        bytes: Buffer.byteLength(text),
      });
      const out = { body, receipt };
      this.cache.set(cacheKey, out);
      return out;
    }

    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }

    // Free-tier CoinGecko rate-limits hard (HTTP 429). Two mitigations:
    //   1. a minimum gap between requests (short when keyed, longer when not)
    //   2. aggressive backoff — a throttled run should still finish, just slower
    const minGap = this.mock ? 0 : (this.apiKey ? 300 : 1600);
    const sinceLast = Date.now() - (this._lastAt || 0);
    if (sinceLast < minGap) await sleep(minGap - sinceLast);

    const backoff = [0, 2000, 5000, 12000, 25000];
    let res, text;
    for (let attempt = 0; attempt < backoff.length; attempt++) {
      if (backoff[attempt]) await sleep(backoff[attempt]);
      this._lastAt = Date.now();
      res = await fetch(url, { headers: this.headers() });
      text = await res.text();
      if (res.status !== 429 && res.status < 500) break;
    }

    if (res.status === 429) {
      const err = new Error(
        `CoinGecko rate limit hit on ${path}.\n` +
        `  The free tier allows only a handful of calls per minute.\n` +
        `  Options: wait ~60s and retry, or set CG_API_KEY (Analyst plan raises limits a lot).`
      );
      err.receipt = this.ledger.add({
        path, params, status: 429,
        body_sha256: crypto.createHash('sha256').update(text).digest('hex'),
        fetched_at: new Date().toISOString(),
        source: url.toString(), bytes: Buffer.byteLength(text),
      });
      throw err;
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = { parse_error: true, raw: text.slice(0, 500) };
    }

    const receipt = this.ledger.add({
      path,
      params,
      status: res.status,
      body_sha256: crypto.createHash('sha256').update(text).digest('hex'),
      fetched_at: new Date().toISOString(),
      source: res.url,
      bytes: Buffer.byteLength(text),
    });

    if (!res.ok) {
      const err = new Error(`CoinGecko ${res.status} on ${path}: ${text.slice(0, 200)}`);
      err.receipt = receipt;
      err.body = body;
      throw err;
    }

    const out = { body, receipt };
    this.cache.set(cacheKey, out);
    return out;
  }

  /**
   * Read a value and bind it to its receipt.
   * Throws when the path is missing — silence is worse than failure here,
   * because a missing number rendered as "0" would be an invented number.
   */
  async read(path, params, jsonPath, { required = true, label } = {}) {
    const { body, receipt } = await this.raw(path, params);
    const value = dig(body, jsonPath);
    if (value === undefined || value === null) {
      if (required) {
        throw new Error(
          `required value missing: ${label || jsonPath} at ${path} (receipt ${receipt.id})`
        );
      }
      return null;
    }
    return {
      value,
      receipt: receipt.id,
      path: jsonPath,
      label: label || jsonPath,
    };
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Tiny JSON path resolver: "data.items.0.attributes.price_usd" */
function dig(obj, path) {  if (!path) return obj;
  return path.split('.').reduce((acc, key) => {
    if (acc === undefined || acc === null) return undefined;
    return acc[key];
  }, obj);
}

/* ------------------------------------------------------------------ */
/* Mock fixtures — only used with --mock, so the project runs with no  */
/* API key at all. Shapes mirror the real CoinGecko onchain responses. */
/* ------------------------------------------------------------------ */
function mockFor(path, params) {
  if (path.includes('/onchain/networks/solana/tokens/') && path.endsWith('/info')) {
    return {
      data: {
        id: 'solana_' + (params.address || 'x'),
        type: 'token',
        attributes: {
          address: params.address || 'So11111111111111111111111111111111111111112',
          name: 'Mock Token',
          symbol: 'MOCK',
          decimals: 9,
          image_url: null,
          coingecko_coin_id: 'mock-token',
          total_supply: '1000000000000000',
          price_usd: '0.0421',
          fdv_usd: '42100000',
          total_reserve_in_usd: '1850000',
          volume_usd: { h24: '912000' },
          market_cap_usd: '39800000',
        },
      },
    };
  }
  if (path.includes('/onchain/networks/solana/pools/') && !path.endsWith('/ohlcv')) {
    return {
      data: {
        id: 'solana_mockpool',
        type: 'pool',
        attributes: {
          address: 'MockPool1111111111111111111111111111111111',
          name: 'MOCK / SOL',
          base_token_price_usd: '0.0421',
          reserve_in_usd: '1850000',
          volume_usd: { h24: '912000' },
          price_change_percentage: { h24: '12.4', h6: '-3.1', h1: '0.8' },
          pool_created_at: '2026-11-02T09:14:00Z',
        },
      },
    };
  }
  if (path.includes('/onchain/networks/solana/tokens/') && path.endsWith('/top_holders')) {
    return {
      data: {
        id: 'solana_mocktoken',
        type: 'top_holders',
        attributes: {
          holders: [
            { address: 'HolderA', share: 0.184 },
            { address: 'HolderB', share: 0.097 },
            { address: 'HolderC', share: 0.061 },
          ],
          holders_count: 4821,
          total_holders_percentage: { top10: '0.412' },
        },
      },
    };
  }
  if (path.includes('/onchain/networks/solana/tokens/') && path.endsWith('/pools')) {
    return {
      data: [
        {
          id: 'solana_mockpool',
          type: 'pool',
          attributes: {
            address: 'MockPool1111111111111111111111111111111111',
            name: 'MOCK / SOL',
            reserve_in_usd: '1850000',
            pool_created_at: '2026-11-02T09:14:00Z',
          },
        },
      ],
    };
  }
  if (path.includes('/onchain/search/pools')) {
    return {
      data: [
        {
          id: 'solana_newpool',
          type: 'pool',
          attributes: {
            address: 'NewPool11111111111111111111111111111111111',
            name: 'NEW / SOL',
            reserve_in_usd: '14200',
            pool_created_at: '2026-12-08T04:00:00Z',
            base_token_price_usd: '0.00041',
            volume_usd: { h24: '8700' },
          },
        },
      ],
    };
  }
  if (path.includes('/simple/price')) {
    return { solana: { usd: 187.42, usd_24h_change: 3.11 } };
  }
  if (path.includes('/coins/markets')) {
    return [
      {
        id: 'solana',
        symbol: 'sol',
        current_price: 187.42,
        price_change_percentage_24h: 3.11,
        market_cap: 89340000000,
        total_volume: 3120000000,
      },
    ];
  }
  if (path.includes('/coins/') && path.endsWith('/market_chart')) {
    const now = Date.now();
    const prices = Array.from({ length: 30 }, (_, i) => [
      now - (29 - i) * 86400000,
      180 + Math.sin(i / 5) * 9 + i * 0.24,
    ]);
    return { prices, market_caps: [], total_volumes: [] };
  }
  if (path.includes('/onchain/networks/trending_pools') || path.includes('/onchain/networks/solana/pools/megafilter')) {
    return {
      data: [
        { id: 'p1', type: 'pool', attributes: { name: 'AAA / SOL', reserve_in_usd: '920000', volume_usd: { h24: '410000' } } },
        { id: 'p2', type: 'pool', attributes: { name: 'BBB / SOL', reserve_in_usd: '310000', volume_usd: { h24: '180000' } } },
      ],
    };
  }
  return { data: {} };
}
