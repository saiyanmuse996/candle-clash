// MagicBlock integration for Candle Clash (devnet) — implemented in
// anchor/programs/candle-clash (Anchor 1.2.2 + ephemeral-rollups-sdk 0.20.1)
// and exercised end-to-end by anchor/scripts/devnet-e2e.mjs.
// Docs: https://docs.magicblock.gg (Ephemeral Rollups, VRF, session keys)
//
// Flow per round:
// 1. Player signs ONE base-layer tx: initialize GameState PDA + delegate it
//    to the Ephemeral Rollup validator (#[delegate] / DelegateConfig).
// 2. Session-key friendly, gasless ER txs during the 30s round:
//    place_position(side, stake, entry_price), then settle(exit_price).
//    ER block time ~10ms, zero fee.
// 3. Every 3 wins: request_card_pack() asks MagicBlock VRF (ephemeral
//    oracle queue inside the ER); callback_card_pack(randomness) draws
//    rarity/card/power with the same weights as game-core.js drawCard().
// 4. undelegate() = MagicIntentBundleBuilder commit-and-undelegate writes
//    balance/streak/cards back to Solana base layer, where the card can be
//    minted as an owned asset (roadmap).

export const SOLANA_DEVNET = "https://rpc.magicblock.app/devnet"; // base layer
export const MAGICBLOCK_ROUTER_DEVNET = "https://devnet-router.magicblock.app/";
// ER endpoint is per-delegation: router getDelegationStatus(gamePda).fqdn
export const VRF_EPHEMERAL_QUEUE = "5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc";
export const VRF_BASE_QUEUE = "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh";
export const PROGRAM_ID = "BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu";

export interface RoundConfig {
  player: string;
  stakePoints: number;
  side: "long" | "short";
  entryPriceMicroUsd: number;
}
