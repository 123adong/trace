/**
 * render.js — turn an agent result into (a) a markdown memo and (b) a
 * self-contained HTML page.
 *
 * The renderer enforces one rule: a signal may only be printed if its numbers
 * carry receipts. If a signal has no receipts and is not explicitly tagged
 * "unknown", rendering fails loudly.
 */

const SEV_STYLE = {
  high: { label: 'HIGH', color: '#dc2626', bg: '#fef2f2' },
  medium: { label: 'MEDIUM', color: '#d97706', bg: '#fffbeb' },
  info: { label: 'INFO', color: '#2563eb', bg: '#eff6ff' },
  unknown: { label: 'UNKNOWN', color: '#6b7280', bg: '#f9fafb' },
};

const VERDICT_STYLE = {
  AVOID: '#dc2626',
  CAUTION: '#d97706',
  INCOMPLETE: '#6b7280',
  PROCEED: '#059669',
};

function cite(receipts) {
  if (!receipts || !receipts.length) return '';
  const uniq = [...new Set(receipts)];
  return uniq.map((r) => `[${r}]`).join('');
}

function fmtExtra(extra) {
  if (!extra) return [];
  const map = {
    mintAuthority: 'mint authority',
    freezeAuthority: 'freeze authority',
    honeypot: 'honeypot flag',
    gtScore: 'GT trust score',
    devHolding: 'developer holding',
    holders: 'holders',
    pools: 'pools indexed',
    change1h: '1h change',
    change24h: '24h change',
    change7d: '7d change',
    drawdown90d: '90d drawdown',
    annualisedVol: 'annualised vol',
    volInterval: 'vol sampling',
    intradayRange: 'intraday range',
  };
  return Object.entries(extra)
    .filter(([k, v]) => k in map && v !== undefined)
    .map(([k, v]) => [map[k], v]);
}

/* ------------------------------- markdown ------------------------------- */

export function renderMemo(result, ledger) {
  if (result.kind === 'explainMove') return renderMoveMemo(result, ledger);
  if (result.kind === 'scout') return renderScout(result, ledger);

  const h = result.headline;
  const rs = result.receipts;
  const lines = [];

  lines.push(`# ${result.name ?? 'Token'} (${result.symbol ?? '?'}) — due-diligence memo`);
  lines.push('');
  lines.push(`\`${result.address}\``);
  lines.push('');
  lines.push(`**Verdict: ${result.verdict.level}** — ${result.verdict.why}`);
  lines.push('');
  lines.push(`_Data plane: **${result.plane}**_`);
  lines.push('');

  lines.push('## Facts');
  lines.push('');
  lines.push('| metric | value | source |');
  lines.push('|---|---|---|');

  const findReceipt = (labelPart) => rs.find((r) => r.label?.includes(labelPart))?.receipt ?? '';
  const isFree = result.plane === 'free';

  lines.push(`| Price | ${h.price} | ${rs[0]?.receipt ?? ''} |`);
  lines.push(`| FDV | ${h.fdv} | ${rs[1]?.receipt ?? ''} |`);
  lines.push(`| 24h volume | ${h.volume24h} | ${rs[3]?.receipt ?? ''} |`);
  lines.push(`| Turnover | ${h.turnover} | ${findReceipt('24h volume / liquidity') || findReceipt('24h volume / market cap')} |`);

  if (!isFree) {
    lines.push(`| Liquidity | ${h.liquidity} | ${rs[2]?.receipt ?? ''} |`);
    lines.push(`| Liquidity / FDV | ${h.liquidityHealth} | ${findReceipt('liquidity / FDV')} |`);
    lines.push(`| Top-10 holder share | ${h.top10} | ${findReceipt('top10 holder share')} |`);
    lines.push(`| Oldest pool age | ${h.poolAge} | ${findReceipt('oldest pool')} |`);
  }

  for (const [k, v] of fmtExtra(result.extra)) {
    lines.push(`| ${k} | ${v} | ${rs[0]?.receipt ?? ''} |`);
  }
  lines.push('');

  if (isFree) {
    lines.push('_DEX liquidity, holder concentration and pool age are not shown: they need a CoinGecko key for the Solana onchain endpoints. They are not zero — they are unmeasured._');
    lines.push('');
  }
  lines.push('');

  lines.push('## Signals');
  lines.push('');
  for (const s of result.signals) {
    if (!s.receipts.length && s.severity !== 'unknown') {
      throw new Error(`refusing to render unreceipted signal: ${s.claim}`);
    }
    lines.push(`- **[${SEV_STYLE[s.severity].label}]** ${s.claim}`);
    lines.push(`  - ${s.evidence} ${cite(s.receipts)}`);
  }
  lines.push('');

  lines.push('## Notes');
  lines.push('');
  lines.push(...result.notes);
  lines.push('');

  lines.push('## Source audit trail');
  lines.push('');
  lines.push(ledger.toMarkdown());
  lines.push('');
  lines.push('_Every number above is bound to a receipt id in this table. Missing data is reported as `n/a` or `UNKNOWN`, never as zero._');

  return lines.join('\n');
}

function renderMoveMemo(result, ledger) {
  const dd = result.dd;
  const lines = [];
  lines.push(`# Why did ${dd.symbol ?? 'this token'} move?`);
  lines.push('');
  lines.push(`\`${result.address}\``);
  lines.push('');
  if (result.windows.length) {
    lines.push(`**Windowed change:** ${result.windows.join(' · ')} ${cite([result.changes?.receipt])}`);
  } else {
    lines.push('**Windowed change:** unavailable');
  }
  lines.push('');
  lines.push('## Attribution');
  lines.push('');
  for (const a of result.attribution) {
    lines.push(`- ${a.text} ${cite(a.receipts)}`);
  }
  lines.push('');
  lines.push('## Structure (from the same receipts)');
  lines.push('');
  lines.push(`- Verdict: **${dd.verdict.level}** — ${dd.verdict.why}`);
  for (const s of dd.signals) {
    if (s.severity === 'info') continue;
    if (!s.receipts.length && s.severity !== 'unknown') {
      throw new Error(`refusing to render unreceipted signal: ${s.claim}`);
    }
    lines.push(`- [${SEV_STYLE[s.severity].label}] ${s.claim} — ${s.evidence} ${cite(s.receipts)}`);
  }
  lines.push('');
  lines.push('## Source audit trail');
  lines.push('');
  lines.push(ledger.toMarkdown());
  return lines.join('\n');
}

function renderScout(result, ledger) {
  const lines = [];
  lines.push('# New-pool scout — Solana');
  lines.push('');
  lines.push(`Scanned **${result.scanned}** pools, showing **${result.rows.length}**.`);
  lines.push('');
  lines.push('| pool | liquidity | 24h vol | age | flags | receipt |');
  lines.push('|---|---|---|---|---|---|');
  for (const r of result.rows) {
    lines.push(`| ${r.name} | ${r.liquidity} | ${r.volume24h} | ${r.age} | ${r.flags.length ? r.flags.join('; ') : '—'} | ${r.receipt} |`);
  }
  lines.push('');
  lines.push('## Source audit trail');
  lines.push('');
  lines.push(ledger.toMarkdown());
  return lines.join('\n');
}

/* --------------------------------- html --------------------------------- */

export function renderHtml(result, ledger) {
  if (result.kind === 'scout') return renderScoutHtml(result, ledger);

  const isMove = result.kind === 'explainMove';
  const dd = isMove ? result.dd : result;
  const h = dd.headline;
  const verdictColor = VERDICT_STYLE[dd.verdict.level] || '#6b7280';

  const signalCards = dd.signals
    .map((s) => {
      if (!s.receipts.length && s.severity !== 'unknown') {
        throw new Error(`refusing to render unreceipted signal: ${s.claim}`);
      }
      const st = SEV_STYLE[s.severity];
      return `
      <div class="signal" style="border-left:4px solid ${st.color};background:${st.bg}">
        <div class="sev" style="color:${st.color}">${st.label}</div>
        <div class="claim">${esc(s.claim)}</div>
        <div class="ev">${esc(s.evidence)}</div>
        <div class="rc">${[...new Set(s.receipts)].map((r) => `<a href="#${r}">${r}</a>`).join(' ') || '<span class="muted">no receipt (explicitly unknown)</span>'}</div>
      </div>`;
    })
    .join('');

  const auditRows = ledger
    .all()
    .map((r) => {
      const qs = Object.entries(r.params || {})
        .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
        .join('&');
      return `<tr id="${r.id}">
        <td class="mono">${r.id}</td>
        <td class="mono">GET ${esc(r.path)}${qs ? '?' + esc(qs) : ''}</td>
        <td>${r.status}</td>
        <td class="mono" title="${r.body_sha256}">${r.body_sha256.slice(0, 16)}…</td>
        <td>${r.fetched_at}</td>
      </tr>`;
    })
    .join('');

  const isFreePlane = dd.plane === 'free';
  const factsArr = [
    ['Price', h.price],
    ['FDV', h.fdv],
    ['24h volume', h.volume24h],
    ['Turnover', h.turnover],
    ...(isFreePlane ? [] : [
      ['Liquidity', h.liquidity],
      ['Liquidity / FDV', h.liquidityHealth],
      ['Top-10 holders', h.top10],
      ['Oldest pool', h.poolAge],
    ]),
    ...fmtExtra(dd.extra),
  ];
  const facts = factsArr
    .map(([k, v]) => `<div class="fact"><div class="k">${esc(k)}</div><div class="v">${esc(String(v))}</div></div>`)
    .join('');

  const planeNote = isFreePlane
    ? `<p class="plane-note">DEX liquidity, holder concentration and pool age are not shown: they need a CoinGecko key for the Solana onchain endpoints. They are not zero — they are unmeasured.</p>`
    : '';

  const moveBlock = isMove
    ? `<section>
        <h2>Why it moved</h2>
        <p class="lead">${result.windows.length ? esc(result.windows.join(' · ')) : 'windowed change unavailable'}</p>
        <ul>${result.attribution.map((a) => `<li>${esc(a.text)} ${a.receipts.map((r) => `<a href="#${r}">${r}</a>`).join(' ')}</li>`).join('')}</ul>
      </section>`
    : '';

  const notesBlock = !isMove && dd.notes?.length
    ? `<section><h2>Notes</h2><ul class="notes">${dd.notes.map((n) => `<li>${inlineMd(n.replace(/^-\s*/, ''))}</li>`).join('')}</ul></section>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(dd.name ?? 'Token')} — TRACE</title>
<style>
  :root{--fg:#111827;--muted:#6b7280;--line:#e5e7eb;--bg:#ffffff;--soft:#f9fafb}
  *{box-sizing:border-box}
  body{margin:0;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:var(--fg);background:var(--bg)}
  .wrap{max-width:1000px;margin:0 auto;padding:32px 20px 80px}
  header{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:20px;margin-bottom:28px}
  h1{margin:0 0 4px;font-size:26px;letter-spacing:-.02em}
  .addr{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--muted);word-break:break-all}
  .plane{display:inline-block;font-size:11px;border:1px solid var(--line);border-radius:999px;padding:1px 9px;color:var(--muted);margin-top:6px}
  .verdict{text-align:right}
  .vl{font-size:26px;font-weight:700;letter-spacing:-.02em}
  .vw{font-size:13px;color:var(--muted)}
  .facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:32px}
  .fact{background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
  .fact .k{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:4px}
  .fact .v{font-size:18px;font-weight:600;font-variant-numeric:tabular-nums}
  h2{font-size:15px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:36px 0 14px}
  .signal{border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin-bottom:10px}
  .sev{font-size:11px;font-weight:700;letter-spacing:.08em}
  .claim{font-weight:600;margin:3px 0 4px}
  .ev{font-size:14px;color:#374151}
  .rc{margin-top:8px;font-size:12px}
  .rc a{display:inline-block;font-family:ui-monospace,Menlo,monospace;color:#2563eb;text-decoration:none;border:1px solid #dbeafe;background:#eff6ff;border-radius:5px;padding:1px 6px;margin-right:4px}
  .rc a:hover{background:#dbeafe}
  .muted{color:var(--muted)}
  ul.notes{margin:0;padding-left:18px;font-size:14px}
  ul.notes li{margin-bottom:5px}
  table{width:100%;border-collapse:collapse;font-size:12.5px}
  th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}
  th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);background:var(--soft)}
  .mono{font-family:ui-monospace,Menlo,monospace;word-break:break-all}
  .lead{font-size:15px;font-weight:600;margin:0 0 10px}
  .plane-note{font-size:13px;color:var(--muted);background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin:-16px 0 8px}
  footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
  .badge{display:inline-block;font-size:11px;background:#111827;color:#fff;border-radius:5px;padding:2px 8px;margin-left:8px;vertical-align:middle}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>${esc(dd.name ?? 'Token')} <span class="muted">${esc(dd.symbol ?? '')}</span><span class="badge">TRACE</span></h1>
      <div class="addr">${esc(dd.address)}</div>
      <div class="plane">data plane: ${esc(dd.plane)}</div>
    </div>
    <div class="verdict">
      <div class="vl" style="color:${verdictColor}">${esc(dd.verdict.level)}</div>
      <div class="vw">${esc(dd.verdict.why)}</div>
    </div>
  </header>

  <div class="facts">${facts}</div>
  ${planeNote}

  ${moveBlock}

  <section>
    <h2>Signals</h2>
    ${signalCards}
  </section>

  ${notesBlock}

  <section>
    <h2>Source audit trail</h2>
    <table>
      <thead><tr><th>receipt</th><th>request</th><th>status</th><th>body sha256</th><th>fetched</th></tr></thead>
      <tbody>${auditRows}</tbody>
    </table>
  </section>

  <footer>
    Every number in this report is bound to a receipt above. Data that could not be fetched is reported as
    <span class="mono">n/a</span> or <span class="mono">UNKNOWN</span> — never as zero.
    Source: CoinGecko API. Generated ${new Date().toISOString()}.
  </footer>
</div>
</body>
</html>`;
}

function renderScoutHtml(result, ledger) {
  const rows = result.rows
    .map((r) => `<tr>
      <td>${esc(r.name)}</td>
      <td class="mono">${esc(r.liquidity)}</td>
      <td class="mono">${esc(r.volume24h)}</td>
      <td class="mono">${esc(r.age)}</td>
      <td>${r.flags.length ? esc(r.flags.join('; ')) : '—'}</td>
      <td><a href="#${r.receipt}">${r.receipt}</a></td>
    </tr>`)
    .join('');

  const auditRows = ledger
    .all()
    .map((r) => `<tr id="${r.id}"><td class="mono">${r.id}</td><td class="mono">GET ${esc(r.path)}</td><td>${r.status}</td><td class="mono">${r.body_sha256.slice(0, 16)}…</td><td>${r.fetched_at}</td></tr>`)
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>Scout — TRACE</title>
<style>body{font:15px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;max-width:1000px;margin:0 auto;padding:32px 20px;color:#111827}
h1{font-size:24px;margin:0 0 6px}.badge{background:#111827;color:#fff;border-radius:5px;padding:2px 8px;font-size:11px;margin-left:8px}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:18px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e5e7eb}
th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;background:#f9fafb}
.mono{font-family:ui-monospace,Menlo,monospace}
a{color:#2563eb;text-decoration:none}</style></head>
<body>
<h1>New-pool scout <span class="badge">TRACE</span></h1>
<div style="color:#6b7280">Scanned ${result.scanned} pools, showing ${result.rows.length}.</div>
<table><thead><tr><th>pool</th><th>liquidity</th><th>24h vol</th><th>age</th><th>flags</th><th>receipt</th></tr></thead>
<tbody>${rows}</tbody></table>
<h2 style="font-size:15px;text-transform:uppercase;letter-spacing:.08em;color:#6b7280;margin-top:36px">Source audit trail</h2>
<table><thead><tr><th>receipt</th><th>request</th><th>status</th><th>body sha256</th><th>fetched</th></tr></thead>
<tbody>${auditRows}</tbody></table>
</body></html>`;
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Minimal inline markdown for notes: **bold** and `code`. Escapes first. */
function inlineMd(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}
