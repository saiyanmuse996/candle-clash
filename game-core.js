// Candle Clash core logic — pure, testable in Node and browser.
// Onchain mapping (MagicBlock Ephemeral Rollup): a GameState account is
// delegated to an ER validator for the round; ticks/positions settle with
// 10ms, zero-fee session-key transactions; final state commits back to
// Solana base layer. Pack rarity is drawn with MagicBlock VRF onchain;
// locally we mirror it with a commit-reveal hash so the demo is verifiable.
(function (root) {
  "use strict";
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Geometric Brownian motion tick with occasional volatility burst.
  function nextPrice(price, rng, vol) {
    const burst = rng() < 0.04 ? 3.2 : 1;
    const shock = (rng() * 2 - 1) * (vol || 0.0016) * burst;
    return Math.max(0.01, price * (1 + shock));
  }
  // Round settlement: direction bet, payout scales with move size, capped.
  function settleRound(entry, exit, side, stake, streak) {
    const move = (exit - entry) / entry;
    const won = side === "long" ? move > 0 : move < 0;
    const streakMult = 1 + Math.min(streak, 5) * 0.2;
    if (!won || move === 0) return { won: false, move, pnl: -stake, streakMult };
    const edge = Math.min(Math.abs(move) * 220, 1.6); // cap 1.6x stake profit
    const pnl = Math.round(stake * (0.35 + edge) * streakMult);
    return { won: true, move, pnl, streakMult };
  }
  const RARITIES = [
    { name: "Common", weight: 62, color: "#9aa4b2" },
    { name: "Rare", weight: 24, color: "#4da3ff" },
    { name: "Epic", weight: 10, color: "#b06bff" },
    { name: "Legendary", weight: 3.2, color: "#ffb340" },
    { name: "Mythic", weight: 0.8, color: "#ff4d6d" },
  ];
  const CARDS = ["SOL Sniper", "Candle Whale", "Dip Goblin", "Moon Cartographer",
    "Liquidation Bard", "Validator Knight", "Mempool Fox", "Stablecoin Monk"];
  // Deterministic draw from a VRF word (onchain: MagicBlock VRF callback).
  function drawCard(vrfWord) {
    const rng = mulberry32(vrfWord >>> 0);
    const roll = rng() * 100;
    let acc = 0, rarity = RARITIES[0];
    for (const r of RARITIES) { acc += r.weight; if (roll < acc) { rarity = r; break; } }
    return { name: CARDS[Math.floor(rng() * CARDS.length)], rarity: rarity.name,
             color: rarity.color, power: 10 + Math.floor(rng() * 90) };
  }
  const api = { mulberry32, nextPrice, settleRound, drawCard, RARITIES };
  if (typeof module !== "undefined") module.exports = api;
  root.CandleClash = api;
})(typeof window !== "undefined" ? window : globalThis);
