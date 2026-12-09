#!/usr/bin/env node
/**
 * index.js — CLI
 *
 *   node src/index.js memo <coinId|solanaAddress>   due-diligence memo
 *   node src/index.js move <coinId|solanaAddress>   why-did-it-move attribution
 *   node src/index.js scout                          new-pool scout (needs key)
 *   node src/index.js demo [--mock]                  sample run
 *   node src/index.js verify <outFile.md>            re-check a memo's receipts
 *
 * Inputs:
 *   - a CoinGecko coin id or ticker ("solana", "jup") -> FREE tier, no key needed
 *   - a Solana mint address                            -> onchain tier, needs CG_API_KEY
 *
 * Flags:
 *   --mock    use built-in fixtures, no network at all
 *   --json    print machine-readable JSON instead of the memo
 */

import fs from 'node:fs';
import path from 'node:path';
import { CoinGecko, ReceiptLedger } from './cg.js';
import { dueDiligence, explainMove, scoutNewPools } from './agent.js';
import { renderMemo, renderHtml } from './render.js';

const SAMPLE_COIN_ID = 'solana';
const SAMPLE_MINT = 'So11111111111111111111111111111111111111112';
const OUT = path.resolve('out');

/**
 * Minimal .env loader — keeps the project at zero dependencies.
 * Real environment variables win over the file, so CI overrides still work.
 */
function loadDotEnv(file = path.resolve('.env')) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadDotEnv();

function parseArgs(argv) {
  const args = [...argv];
  const mock = args.includes('--mock');
  const json = args.includes('--json');
  const clean = args.filter((a) => !a.startsWith('--'));
  const [cmd, target] = clean;
  return { cmd, target, mock, json };
}

const HELP = `TRACE — grounded token intelligence

  node src/index.js memo <coinId|mint>     due-diligence memo (markdown + html)
  node src/index.js move <coinId|mint>     why-did-it-move attribution
  node src/index.js scout                  new-pool scout (needs CG_API_KEY)
  node src/index.js demo                   sample run on "solana"
  node src/index.js verify <file.md>       list receipts referenced by a memo

Inputs
  coin id / ticker   e.g. "solana", "jup"     -> free tier, no key
  Solana mint        e.g. "So1111...112"      -> onchain tier, needs key

Flags
  --mock    built-in fixtures, no network
  --json    machine-readable output

Env
  CG_API_KEY   CoinGecko key (unlocks onchain endpoints)
  CG_PLAN      demo | pro | analyst   (default: demo)
  TRACE_MOCK   1 = fixtures
  TRACE_MODE   memo | move   (which agent 'demo' runs)

Examples
  node src/index.js memo solana
  node src/index.js move jupiter-exchange-solana
  node src/index.js demo --mock
  CG_API_KEY=xxx node src/index.js memo So11111111111111111111111111111111111111112
`;

async function run() {
  const { cmd, target, mock, json } = parseArgs(process.argv.slice(2));

  if (!cmd || ['help', '--help', '-h'].includes(cmd)) {
    console.log(HELP);
    return;
  }

  if (cmd === 'verify') return verify(target);

  if (!['memo', 'move', 'demo', 'scout'].includes(cmd)) {
    console.error(`unknown command: ${cmd}\n`);
    console.log(HELP);
    process.exit(2);
  }

  const ledger = new ReceiptLedger();
  const cg = new CoinGecko({ ledger, mock: mock || cmd === 'demo' && mock });

  if (cmd === 'scout') {
    if (!cg.apiKey && !cg.mock) {
      console.error('scout needs CG_API_KEY (onchain megafilter endpoint).');
      process.exit(2);
    }
    const result = await scoutNewPools(cg);
    return emit(cmd, result, ledger, json, 'scout');
  }

  const input =
    cmd === 'demo' ? (cg.apiKey ? SAMPLE_MINT : SAMPLE_COIN_ID) : target;

  if (!input) {
    console.error('missing target (coin id, ticker, or Solana mint address)');
    process.exit(2);
  }

  const mode = cmd === 'demo' ? (process.env.TRACE_MODE || 'memo') : cmd;
  console.error(`trace: ${mode} ${input}${cg.mock ? ' [mock]' : ''}`);

  let result;
  try {
    result = mode === 'move' ? await explainMove(cg, input) : await dueDiligence(cg, input);
  } catch (e) {
    console.error(`agent failed: ${e.message}`);
    if (e.receipt) console.error(`  at receipt ${e.receipt.id} (status ${e.receipt.status})`);
    process.exit(1);
  }

  return emit(mode, result, ledger, json, mode);
}

function emit(cmd, result, ledger, json, slug) {
  if (json) {
    console.log(JSON.stringify({
      result,
      receipts: ledger.all(),
    }, null, 2));
    return;
  }

  fs.mkdirSync(OUT, { recursive: true });
  const base = `${cmd}-${(result.symbol || slug || 'token').toString().toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now()}`;
  const mdPath = path.join(OUT, base + '.md');
  const htmlPath = path.join(OUT, base + '.html');

  const md = renderMemo(result, ledger);
  const html = renderHtml(result, ledger);

  fs.writeFileSync(mdPath, md, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');

  console.log('');
  console.log(md);
  console.log('');
  console.log('---');
  console.log(`memo:     ${mdPath}`);
  console.log(`html:     ${htmlPath}`);
  console.log(`receipts: ${ledger.all().length}`);
}

function verify(file) {
  if (!file || !fs.existsSync(file)) {
    console.error(`no such memo: ${file}`);
    process.exit(2);
  }
  const text = fs.readFileSync(file, 'utf8');
  const cited = [...text.matchAll(/\[(r\d{3})\]/g)].map((m) => m[1]);
  const table = [...text.matchAll(/^\| (r\d{3}) \|/gm)].map((m) => m[1]);
  const uniqueCited = [...new Set(cited)];
  const missing = uniqueCited.filter((id) => !table.includes(id));
  console.log(`cited receipts: ${uniqueCited.length}`);
  console.log(`audit rows:     ${table.length}`);
  if (missing.length) {
    console.error(`MISSING receipts in audit table: ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log('OK — every cited receipt has an audit row');
}

run().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
