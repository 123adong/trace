# TRACE — demo video script (≤ 3:00)

**Upload to:** YouTube (unlisted 也必须有链接可看) / Loom / X
**Resolution:** 1280×720 以上
**Audio:** 必须有人声讲解（默片不算 demo）

录之前把终端字号调到 **16pt 以上**，窗口宽度不超过 1200px，否则文字看不清。

---

## 0:00 – 0:25 · 问题（hook，别铺垫）

**屏幕**：终端，空白。或者 `README.md` 顶部。

**旁白**：

> "Ask an AI agent whether a token is safe, and it will answer with a liquidity number it made up.
>
> That number looks exactly as confident as a real one. This is the problem this hackathon brief names directly — every number has to be traceable to data, not invented.
>
> Most agents solve it with a prompt that says 'don't hallucinate'. That's a request. Not a mechanism."

---

## 0:25 – 0:50 · 机制（讲清楚，这是核心）

**屏幕**：打开 `src/render.js`，滚到那段 `throw new Error`。

**旁白**：

> "TRACE makes grounding structural. Three points.
>
> One: every CoinGecko call gets a receipt — endpoint, params, response sha256, timestamp.
>
> Two: values are only readable through a wrapper that binds them to that receipt.
>
> Three — this is the one that matters — the renderer **refuses** to print a signal whose numbers have no receipt. It throws. The report cannot be generated.
>
> And missing data never becomes zero. It renders as UNKNOWN, which produces its own verdict, so a failed API call can never be misread as a clean bill of health."

---

## 0:50 – 1:35 · 现场跑真实代币（最重要的一段）

**屏幕**：终端，敲命令，让输出滚动。

```bash
node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN
```

**旁白**：

> "This is live. Real Jupiter on Solana, real CoinGecko onchain API.
>
> Watch what it checks. Mint authority — revoked, supply is fixed. Freeze authority — revoked, nobody can freeze your balance. Top ten holders at sixty-four percent, but it notices two addresses hold over fifteen percent each, so it tells you that's probably exchange custody rather than one actor about to dump.
>
> Liquidity, aggregated across all twenty of Jupiter's pools — three million dollars against a 1.36 billion FDV. It says plainly: that ratio is low, but expected for a large cap, because most volume sits on CEX.
>
> Verdict: PROCEED. Not because it's bullish. Because no high or medium signal fired."

---

## 1:35 – 2:05 · 证明它真的会报警（别跳过）

**屏幕**：跑一个新池子的币，或者直接跑 `node src/index.js scout`

**旁白**：

> "A tool that says PROCEED about everything is worthless. So — freshly created pools on Solana, right now."

**屏幕**：scout 输出，红字 flag。

> "Aggregate liquidity under ten thousand dollars. Practically untradeable. Those get flagged.
>
> Same agent, same thresholds. Major tokens clear. New ones don't. That separation is the entire point."

---

## 2:05 – 2:35 · 溯源（可视化证明）

**屏幕**：打开 `examples/jup-report.html`，滚动到 SOURCE AUDIT TRAIL，鼠标划过收据徽章。

**旁白**：

> "Every figure in that report links back to this table. Three API calls — token info, pools, top holders. Each with the sha256 of the raw response body and the exact fetch time.
>
> There's also a CLI check. It re-reads a generated memo, and fails if any cited receipt is missing from the audit table."

**屏幕**：`node src/index.js verify examples/jup-memo.md` → `OK — every cited receipt has an audit row`

---

## 2:35 – 3:00 · Solana + 收尾

**屏幕**：回到终端或 README 的 "How Solana is used"

**旁白**：

> "Why this is Solana-native and not Solana-themed: the input is a Solana mint, validated before any request. The decisive signals — mint authority and freeze authority — are SPL token properties that don't exist on most chains. And it's a research and decision agent: it never touches keys, never signs.
>
> It runs with zero API key on the free tier, and unlocks the full onchain plane with an Analyst key. Install in one command, no dependencies. Repo's in the description."

---

## 录制检查清单

- [ ] 时长 ≤ 3:00（超时会被判不合规）
- [ ] 有人声，能听清
- [ ] 终端字号够大，文字不糊
- [ ] 演示的是**真实 API 返回**，不是 mock
- [ ] 视频里**不出现 API key**（别把 `.env` 露出来）
- [ ] 上传后链接**任何人可看**（unlisted 可以，private 不行）
- [ ] 视频描述里贴 repo 链接

## 一句话定位（放视频简介）

> TRACE — a Solana token due-diligence agent where every number carries a receipt pointing at the exact CoinGecko call that produced it.
