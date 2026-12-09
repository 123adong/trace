# RECORDING CHEATSHEET — 录制时摊在第二个屏幕照着做

总时长 **2:37**（上限 3:00，留 22 秒余量）
配音：`examples/voice/00-full-narration.mp3`（完整版，157 秒）

---

## 录制前 60 秒检查

```
[ ] 终端字号 ≥ 16pt
[ ] 关掉所有显示 .env 的窗口 / 编辑器
[ ] 浏览器已打开 examples/jup-report.html（提前加载好）
[ ] 编辑器已打开 src/render.js（滚到 throw new Error 那行）
[ ] OBS 配好：显示器采集 + 音频输出采集（麦克风禁用）
[ ] 空跑一次 memo 和 scout，确认能出结果
```

---

## 操作顺序（跟着 mp3 走）

### ① 00:00–00:19 · 停在终端
**旁白**："Ask an AI agent whether a token is safe..."
**你做**：什么都不用做，让终端空着。鼠标别乱动。

---

### ② 00:19–00:53 · 打开 render.js
**旁白**："TRACE makes grounding structural. Three points..."
**你做**：
1. 切到编辑器
2. 滚到这一行附近（Ctrl+F 搜 `refusing to render`）：
```js
throw new Error(`refusing to render unreceipted signal: ${s.claim}`);
```
3. 用鼠标**高亮这一行**，停住别动

---

### ③ 00:53–01:35 · 跑 JUP（最长的一段，别急）
**旁白**："This is live. Real Jupiter on Solana..."
**你做**：
1. 切回终端
2. 敲（或粘贴）：
```
node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN
```
3. 回车，**让输出自己滚完**
4. 旁白说到 "Verdict: PROCEED" 时，鼠标指一下那一行
5. 旁白说到 "Top ten holders at sixty four percent" 时，指一下 `top-10 holder share 64.70%`

⚠️ 这段 42 秒，输出大概 2 秒就跑完了，剩下时间让画面停在结果上，**不要乱滚**。

---

### ④ 01:35–01:53 · 跑 scout
**旁白**："A tool that says PROCEED about everything is worthless..."
**你做**：
1. 敲：
```
node src/index.js scout
```
2. 回车
3. 旁白说到 "practically untradeable" 时，**指一下 flags 那一列的红字**

---

### ⑤ 01:53–02:11 · 展示溯源
**旁白**："Every figure in that report links back to this table..."
**你做**：
1. 切到浏览器 `examples/jup-report.html`
2. 滚到 **SOURCE AUDIT TRAIL** 表格
3. 鼠标**划过 r001 / r002 / r003 那几个蓝色徽章**
4. 旁白说到 "fails if any cited receipt is missing" 时，画面停住

---

### ⑥ 02:11–02:37 · 收尾
**旁白**："Why this is Solana native and not Solana themed..."
**你做**：
1. 切回终端（或 README 的 "How Solana is used" 段）
2. 什么都不用操作，让画面静止
3. 旁白说完 "Repo's in the description" 后，**等 2 秒**再停止录制

---

## 停止录制后

```
[ ] 检查 mp4 时长 ≤ 3:00
[ ] 从头看一遍：有没有 .env 露出来
[ ] 有没有把 API key 念出来
[ ] 声音和画面同步吗
```

上传到 **Loom**（录完直接给链接）或 YouTube（**unlisted 也行，但必须链接可看**）。

---

## 视频描述框（上传时粘这个）

```
TRACE — a Solana token due-diligence agent where every number carries a receipt
pointing at the exact CoinGecko call that produced it.

Built for Long Tail: AI Agents with Coingecko Data.

Repo: https://github.com/123adong/trace
```

---

## 万一录砸了

| 问题 | 处理 |
|---|---|
| 时长超 3:00 | 剪掉 ⑤ 的最后几秒，或把 ⑥ 的结尾静止剪短 |
| 画面卡顿 | 关掉其他程序重录，JUP 那段是 API 请求，网络慢会卡 |
| 声音太小 | OBS 里把"音频输出采集"的音量拉到 0 dB |
| 说错话 | **不用重录**，评委看内容不看口误 |
