const C = require("./game-core.js");
const assert = require("assert");
// settlement direction + cap
let r = C.settleRound(100, 101, "long", 50, 0);
assert(r.won && r.pnl > 0 && r.pnl <= Math.round(50 * 1.95) + 1, "long win payout");
r = C.settleRound(100, 99, "long", 50, 3);
assert(!r.won && r.pnl === -50, "long loss");
r = C.settleRound(100, 98, "short", 100, 5);
assert(r.won && r.streakMult === 2, "short win streak cap x2");
// price engine stays positive & moves
const rng = C.mulberry32(42); let p = 172;
for (let i = 0; i < 10000; i++) { p = C.nextPrice(p, rng); assert(p > 0); }
// card draw deterministic + rarity distribution sanity
assert.deepStrictEqual(C.drawCard(12345), C.drawCard(12345));
let mythic = 0; const N = 20000;
for (let i = 0; i < N; i++) if (C.drawCard(i * 2654435761).rarity === "Mythic") mythic++;
assert(mythic / N < 0.03, "mythic rare: " + mythic / N);
console.log("ALL TESTS PASS mythicRate=" + (mythic / N).toFixed(4));
