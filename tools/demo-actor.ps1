# demo-actor.ps1 - performs the REAL operations on screen.
# Captured by the screenshot recorder, so every command genuinely runs.

$ErrorActionPreference = 'Continue'
$Host.UI.RawUI.WindowTitle = 'TRACE demo'

# node writes UTF-8; without this PowerShell decodes it as GBK and em dashes
# turn into mojibake before any cleanup can run.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Beat($seconds) { Start-Sleep -Milliseconds ([int]($seconds * 1000)) }

# Strip characters the console renders as mojibake, plus markdown markers,
# so the terminal shows clean prose rather than raw markdown.
function Clean([string]$s) {
    $s = $s -replace '[\u2014\u2013\u2019\u201c\u201d]', '-'
    $s = $s -replace '\*\*', ''
    $s = $s -replace '`', ''
    $s = $s -replace '^#+\s*', ''
    $s = $s -replace '^-{3,}\s*$', ''
    return $s
}

Add-Type -AssemblyName System.Windows.Forms

try {
    $h = (Get-Process -Id $PID).MainWindowHandle
    if ($h -ne 0) {
        Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win {
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
        [Win]::ShowWindow($h, 3) | Out-Null
        [Win]::SetForegroundWindow($h) | Out-Null
    }
} catch { }

$cwd = 'D:\DEEPSEEK\runs\superteam\projects\trace'
Set-Location $cwd

# ---------------------------------------------------------------- 0:00 (18s)
Clear-Host
Write-Host ""
Write-Host "  TRACE" -ForegroundColor Cyan
Write-Host "  grounded token intelligence for Solana" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  every number carries a receipt pointing at" -ForegroundColor White
Write-Host "  the exact CoinGecko call that produced it" -ForegroundColor White
Write-Host ""
Write-Host "  Solana | CoinGecko onchain API | Node 18+ | zero dependencies" -ForegroundColor DarkGray
Beat 18

# ---------------------------------------------------------------- 0:18 (33s) the rule
Clear-Host
Write-Host "  > src/render.js" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  for (const s of result.signals) {" -ForegroundColor Gray
Write-Host "    if (!s.receipts.length && s.severity !== 'unknown') {" -ForegroundColor Cyan
Write-Host "      throw new Error('refusing to render unreceipted signal');" -ForegroundColor Red
Write-Host "    }" -ForegroundColor Gray
Write-Host "  }" -ForegroundColor Gray
Write-Host ""
Write-Host "  A number without a receipt cannot enter a report." -ForegroundColor White
Write-Host "  The program throws first." -ForegroundColor Red
Beat 33

# ---------------------------------------------------------------- 0:51 (21s) live memo
Clear-Host
Write-Host '$ node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' -ForegroundColor Green
Beat 1
& node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN 2>$null |
    ForEach-Object { Clean $_ } | Out-Host
Beat 20

# ---------------------------------------------------------------- 1:12 (24s) verdict focus
Clear-Host
Write-Host '$ node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' -ForegroundColor Green
Write-Host ""
& node src/index.js memo JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN 2>$null |
    ForEach-Object { Clean $_ } |
    Select-String -Pattern 'Verdict|mint authority|freeze authority|Top-10|Liquidity|Turnover|Price|FDV' |
    ForEach-Object { Write-Host $_.Line }
Write-Host ""
Write-Host "  no high or medium signal fired  ->  PROCEED" -ForegroundColor Green
Beat 24

# ---------------------------------------------------------------- 1:36 (17s) scout
Clear-Host
Write-Host '$ node src/index.js scout' -ForegroundColor Green
Beat 1
& node src/index.js scout 2>$null | ForEach-Object { Clean $_ } | Out-Host
Beat 16

# ---------------------------------------------------------------- 1:53 (19s) audit trail
Clear-Host
Write-Host "  examples\jup-report.html  -  source audit trail" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  receipt   request" -ForegroundColor Gray
Write-Host "  -----------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  r001      GET /onchain/networks/solana/tokens/" -ForegroundColor Yellow
Write-Host "            JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN/info" -ForegroundColor Yellow
Write-Host "            status 200   sha256 0b8683400412494b..." -ForegroundColor DarkGray
Write-Host ""
Write-Host "  r002      GET .../tokens/JUP.../pools?page=1" -ForegroundColor Yellow
Write-Host "            status 200   sha256 5c4d69cc435584ed..." -ForegroundColor DarkGray
Write-Host ""
Write-Host "  r003      GET .../tokens/JUP.../top_holders" -ForegroundColor Yellow
Write-Host "            status 200   sha256 c1dfb8b0e3fc15ae..." -ForegroundColor DarkGray
Write-Host ""
Write-Host "  every figure in the report links back to one of these" -ForegroundColor White
Write-Host "  missing data renders UNKNOWN, never zero" -ForegroundColor DarkGray
Beat 19

# ---------------------------------------------------------------- 2:12 (26s) verify + close
Clear-Host
Write-Host '$ node src/index.js verify examples/jup-memo.md' -ForegroundColor Green
Beat 1
& node src/index.js verify examples/jup-memo.md 2>$null | ForEach-Object { Clean $_ } | Out-Host
Write-Host ""
Write-Host "  research | monitoring | decisions" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  https://github.com/123adong/trace" -ForegroundColor Cyan
Beat 25

Write-Host ""
Write-Host "  done." -ForegroundColor DarkGray
Beat 4
