# Candle Clash — Solana Blitz v11 submission pack

Deadline: 2026-12-20 (per build.magicblock.app submission site; $2,000 USDC pool). Submit at
https://build.magicblock.app/?event=18&stage=blitz (Proof of Work form).
Registration: https://luma.com/9psgd8hp (free General Admission).

## One-liner
30-second LONG/SHORT market duels on Solana: call the candle, build a
streak multiplier, rip a VRF card pack every 3 wins — game state delegated
to a MagicBlock Ephemeral Rollup for zero-fee ~10ms moves, settled back to
Solana base layer.

## Description (paste-ready)
Candle Clash turns Entertainment Finance into a 30-second duel. Pick a
stake in points, call LONG or SHORT on the next SOL candle, and get paid by
move size times your streak multiplier (up to x2). Every 3 wins you rip a
collectible card pack — Common to Mythic — drawn with MagicBlock VRF so
rarity is provably fair.

Why MagicBlock: real-time duels die on 400ms blocks and per-move fees.
Candle Clash delegates the per-player GameState PDA to an Ephemeral Rollup
for the round: session-key, zero-fee, ~10ms place/settle transactions, VRF
card draws inside the rollup, then commit-and-undelegate writes balance,
streak and cards back to Solana where cards can become owned assets.

Status: playable browser demo (simulated, labeled price feed; points have
no value) + Anchor program deployed to Solana devnet with the full
delegate -> play on ER -> VRF pack -> commit/undelegate loop exercised
end-to-end (see devnet proof links below). Next: MagicBlock Pricing
Oracle price attestation for settle, session keys in the web client,
Metaplex card minting on commit.

## Links to fill at submit time
- Demo URL: https://saiyanmuse996.github.io/candle-clash/
- GitHub repo: https://github.com/saiyanmuse996/candle-clash
- Video (<=2 min): <VIDEO_URL>
- Devnet program: BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu
  https://explorer.solana.com/address/BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu?cluster=devnet
- ER/VRF proof txs: see anchor/devnet-proof.json (delegate, ER rounds,
  VRF pack callback, commit/undelegate signatures + explorer links)
- Prize payout wallet (Solana): fill in the submission form only

## 2-minute video script
0:00 Hook: "30 seconds. Long or short. Call the candle."
0:10 Play one round in the demo: stake, LONG, streak multiplier, settle.
0:35 Rip a card pack after 3 wins; show rarity odds.
0:50 Why MagicBlock: delegate GameState PDA to ER, zero-fee 10ms moves,
     VRF rarity, commit back to Solana (show devnet explorer proof txs).
1:30 Roadmap: pricing-oracle settle, session keys, card minting, PvP duels.
1:50 Close: Candle Clash — Play the Market.

## Honesty notes (keep in submission)
- Demo price feed is simulated and labeled; points have no monetary value.
- MVP `settle` takes the candle close as an argument; oracle-attested
  pricing is the next step, not claimed as done.
- No real funds anywhere: devnet only, faucet SOL.
