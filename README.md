# Candle Clash — Solana Blitz v11 (Play the Market: Entertainment Finance)

30-second market duels: call LONG/SHORT on the next candle, build a streak
multiplier, rip a collectible card pack (VRF rarity) every 3 wins.

## Play the demo
Open `index.html` in any browser (no build, no wallet, no funds).
Points are demo-only; the price feed is simulated locally and labeled as such.

## Why MagicBlock
Real-time duels die on 400ms blocks + per-move fees. Candle Clash delegates
the game-state account to a MagicBlock Ephemeral Rollup for the round:
session-key, zero-fee, ~10ms moves; pack rarity from MagicBlock VRF;
results commit back to Solana base layer where cards can be minted as
owned assets. See `magicblock-integration.ts` for the exact flow.

## Status / roadmap to submission (deadline 2026-12-22 18:00 UTC+8)
- [x] Playable MVP demo + tested core logic (`node test-core.js`)
- [ ] Anchor program (GameState PDA, place_position, settle, VRF callback)
- [ ] Deploy to Solana devnet + MagicBlock ER devnet, wire session keys
- [ ] Public demo URL + 2-min video + submit at build.magicblock.app
Blocker for onchain steps: no Anchor/Solana toolchain or funded devnet
wallet in this workspace yet (install + faucet, zero real funds).

## Tests
`node test-core.js` → settlement, streak cap, price engine, card rarity.
