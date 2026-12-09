"""Generate the TRACE demo narration as segmented mp3s.

Uses Microsoft Edge TTS (free, online). Each segment matches a beat of
VIDEO-SCRIPT.md so the recording can be cut against them.
"""
import asyncio
import os
import edge_tts

VOICE = "en-US-AndrewNeural"   # natural male; alternatives: BrianNeural, GuyNeural
RATE = "+8%"                    # slightly brisk so the whole thing fits under 3:00
OUT = "examples/voice"

SEGMENTS = [
    (
        "01-hook",
        "Ask an AI agent whether a token is safe, and it will answer with a liquidity number it made up. "
        "That number looks exactly as confident as a real one. "
        "The Long Tail brief names this problem directly: every number has to be traceable to data, not invented. "
        "Most agents solve it with a prompt that says, don't hallucinate. That's a request. Not a mechanism.",
    ),
    (
        "02-mechanism",
        "TRACE makes grounding structural. Three points. "
        "One: every CoinGecko call gets a receipt. Endpoint, params, response sha256, timestamp. "
        "Two: values are only readable through a wrapper that binds them to that receipt. "
        "Three, and this is the one that matters: the renderer refuses to print a signal whose numbers have no receipt. "
        "It throws. The report cannot be generated. "
        "And missing data never becomes zero. It renders as U N K N O W N, which produces its own verdict, "
        "so a failed API call can never be misread as a clean bill of health.",
    ),
    (
        "03-live-jup",
        "This is live. Real Jupiter on Solana, real CoinGecko onchain API. "
        "Watch what it checks. Mint authority, revoked, so supply is fixed. "
        "Freeze authority, revoked, so nobody can freeze your balance. "
        "Top ten holders at sixty four percent, but it notices two addresses hold over fifteen percent each, "
        "so it tells you that's probably exchange custody rather than one actor about to dump. "
        "Liquidity, aggregated across all twenty of Jupiter's pools: three million dollars against a one point three six billion dollar F D V. "
        "And it says plainly, that ratio is low, but expected for a large cap, because most volume sits on C E X. "
        "Verdict: PROCEED. Not because it's bullish. Because no high or medium signal fired.",
    ),
    (
        "04-catches-risk",
        "A tool that says PROCEED about everything is worthless. "
        "So, freshly created pools on Solana, right now. "
        "Aggregate liquidity under ten thousand dollars. Practically untradeable. Those get flagged. "
        "Same agent, same thresholds. Major tokens clear. New ones don't. "
        "That separation is the entire point.",
    ),
    (
        "05-provenance",
        "Every figure in that report links back to this table. Three API calls: token info, pools, top holders. "
        "Each with the sha256 of the raw response body and the exact fetch time. "
        "There's also a command line check. It re-reads a generated memo, "
        "and fails if any cited receipt is missing from the audit table.",
    ),
    (
        "06-solana-close",
        "Why this is Solana native and not Solana themed: the input is a Solana mint, validated before any request. "
        "The decisive signals, mint authority and freeze authority, are S P L token properties that don't exist on most chains. "
        "And it's a research and decision agent. It never touches keys, never signs. "
        "It runs with zero API key on the free tier, and unlocks the full onchain plane with an Analyst key. "
        "No dependencies. Repo's in the description.",
    ),
]


async def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for name, text in SEGMENTS:
        path = os.path.join(OUT, f"{name}.mp3")
        communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
        await communicate.save(path)
        size = os.path.getsize(path)
        total += size
        words = len(text.split())
        print(f"{name:18} {words:4} words  {size:7} bytes  -> {path}")

    # one continuous take as well, for anyone who prefers that
    joined = "\n".join(t for _, t in SEGMENTS)
    full = os.path.join(OUT, "00-full-narration.mp3")
    await edge_tts.Communicate(joined, VOICE, rate=RATE).save(full)
    print(f"{'00-full':18} {'':4}        {os.path.getsize(full):7} bytes  -> {full}")

    print(f"\ntotal segments: {len(SEGMENTS)} | bytes: {total}")


if __name__ == "__main__":
    asyncio.run(main())
