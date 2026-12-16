# Candle Clash — Solana Blitz v11 (Play the Market: Entertainment Finance)

30-second market duels: call LONG/SHORT on the next candle, build a streak
multiplier, rip a collectible card pack (VRF rarity) every 3 wins.

## Play the demo
Live: https://saiyanmuse996.github.io/candle-clash/ — or open `index.html`
in any browser (no build, no wallet, no funds).
Points are demo-only; the price feed is simulated locally and labeled as such.

## Why MagicBlock
Real-time duels die on 400ms blocks + per-move fees. Candle Clash delegates
the game-state account to a MagicBlock Ephemeral Rollup for the round:
session-key, zero-fee, ~10ms moves; pack rarity from MagicBlock VRF;
results commit back to Solana base layer where cards can be minted as
owned assets. See `magicblock-integration.ts` for the exact flow.

## Status (submission deadline 2026-12-20 per build.magicblock.app, $2,000 pool)
- [x] Playable MVP demo + tested core logic (`node test-core.js`)
- [x] Anchor program (GameState PDA, place_position, settle, VRF callback)
- [x] Deployed to Solana devnet: `BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu`
  https://explorer.solana.com/address/BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu?cluster=devnet
- [x] Full devnet e2e: delegate -> 3 ER rounds (3 wins) -> VRF card pack
  -> commit/undelegate -> base-layer state verified. Signatures in
  `anchor/devnet-proof.json` (rerun: `cd anchor && node scripts/devnet-e2e.mjs`)
- [ ] 2-min video + submit at build.magicblock.app

## Tests
`node test-core.js` → settlement, streak cap, price engine, card rarity.
