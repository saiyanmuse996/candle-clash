// Candle Clash devnet end-to-end proof (zero real funds, faucet SOL only).
// Flow: initialize (base) -> delegate to MagicBlock ER (base) ->
// 3 rounds place/settle on ER -> VRF card pack on ER -> commit+undelegate
// on ER -> verify final state back on Solana devnet base layer.
// Writes ../devnet-proof.json with every signature.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import * as mb from "@magicblock-labs/ephemeral-rollups-sdk";

const PROGRAM_ID = new PublicKey("BGDau2oSTwtWnAQDhUQAh4Tn79H5EK8aq97QMb2MJFtu");
const BASE_RPC = process.env.BASE_RPC || "https://api.devnet.solana.com";
const ROUTER = process.env.ROUTER || "https://devnet-router.magicblock.app/";
const VRF_EPHEMERAL_QUEUE = new PublicKey("5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc");
const VRF_PROGRAM = new PublicKey("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
const MAGIC_PROGRAM = new PublicKey("Magic11111111111111111111111111111111111111");
const MAGIC_CONTEXT = new PublicKey("MagicContext1111111111111111111111111111111");
const SLOT_HASHES = new PublicKey("SysvarS1otHashes111111111111111111111111111");

const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(
  readFileSync(process.env.WALLET || `${process.env.HOME}/.config/solana-blitz/devnet-wallet.json`, "utf8"))));
// HTTP-only connections: websocket subscriptions fail with EPROTO through
// the egress proxy, so confirmation is done by polling
// getSignatureStatuses (see send()). wsEndpoint is pinned to a dead local
// address so no wss subscription is ever attempted.
const makeConn = (url) => new Connection(url, {
  commitment: "confirmed", wsEndpoint: "ws://127.0.0.1:1",
});
const base = makeConn(BASE_RPC);
const [game] = PublicKey.findProgramAddressSync(
  [Buffer.from("candle-clash"), wallet.publicKey.toBuffer()], PROGRAM_ID);
// Caller identity PDA the program signs the VRF request with:
// PDA(["identity"], PROGRAM_ID). The callback signer is a different PDA
// (["identity", PROGRAM_ID] under the VRF program), passed by the oracle.
const [programIdentity] = PublicKey.findProgramAddressSync(
  [Buffer.from("identity")], PROGRAM_ID);

const disc = (name) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
const ix = (name, keys, args = Buffer.alloc(0)) => new TransactionInstruction({
  programId: PROGRAM_ID, keys, data: Buffer.concat([disc(name), args]),
});
const meta = (pubkey, isSigner = false, isWritable = true) => ({ pubkey, isSigner, isWritable });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proof = { program: PROGRAM_ID.toBase58(), wallet: wallet.publicKey.toBase58(),
  gamePda: game.toBase58(), baseRpc: BASE_RPC, steps: {} };

async function send(conn, label, instruction) {
  // Polling confirmation (no websocket): sign + sendRawTransaction, then
  // poll getSignatureStatuses until confirmed/finalized, error, or the
  // blockhash expires (then rebuild with a fresh blockhash, max 3 tries).
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { blockhash, lastValidBlockHeight } =
      await conn.getLatestBlockhash("confirmed");
    const tx = new Transaction({
      feePayer: wallet.publicKey, blockhash, lastValidBlockHeight,
    }).add(instruction);
    tx.sign(wallet);
    let sig;
    try {
      sig = await conn.sendRawTransaction(tx.serialize(), {
        skipPreflight: false, preflightCommitment: "confirmed",
        maxRetries: 5,
      });
    } catch (e) {
      lastErr = e;
      console.log(`${label} attempt ${attempt} send failed: ${e.message}`);
      if (e.logs) console.log(e.logs.join("\n"));
      await sleep(3000);
      continue;
    }
    console.log(`${label} attempt ${attempt} sent: ${sig}`);
    const deadline = Date.now() + 120_000;
    while (Date.now() < deadline) {
      const { value } = await conn.getSignatureStatuses([sig], {
        searchTransactionHistory: true,
      });
      const st = value[0];
      if (st) {
        if (st.err) {
          let logs = "";
          try {
            const t = await conn.getTransaction(sig, {
              commitment: "confirmed", maxSupportedTransactionVersion: 0,
            });
            logs = (t?.meta?.logMessages || []).join("\n");
          } catch {}
          throw new Error(`${label} tx failed ${JSON.stringify(st.err)}\n${logs}`);
        }
        if (st.confirmationStatus === "confirmed" ||
            st.confirmationStatus === "finalized") {
          proof.steps[label] = sig;
          console.log(`${label}: ${sig} (${st.confirmationStatus})`);
          return sig;
        }
      }
      // Expired blockhash and still unseen -> rebuild fresh.
      try {
        const height = await conn.getBlockHeight("confirmed");
        if (!st && height > lastValidBlockHeight) break;
      } catch {}
      await sleep(2000);
    }
    lastErr = new Error(`${label} not confirmed before blockhash expiry`);
    console.log(`${label} attempt ${attempt}: ${lastErr.message}, retrying`);
  }
  throw lastErr;
}

function parseGame(data) {
  // 8 disc | authority 32 | balance i64 | last_pnl i64 | entry u64 | stake u64
  // | wins/losses/rounds/packs u32 x4 | streak/side/open/rarity/index/power/bump u8 x7
  let o = 8 + 32;
  const i64 = () => { const v = data.readBigInt64LE(o); o += 8; return Number(v); };
  const u64 = () => { const v = data.readBigUInt64LE(o); o += 8; return Number(v); };
  const u32 = () => { const v = data.readUInt32LE(o); o += 4; return v; };
  const balance = i64(), lastPnl = i64(), entry = u64(), stake = u64();
  const wins = u32(), losses = u32(), rounds = u32(), packs = u32();
  const [streak, side, open, cardRarity, cardIndex, cardPower] =
    [data[o], data.readInt8(o + 1), data[o + 2] === 1, data[o + 3], data[o + 4], data[o + 5]];
  return { balance, lastPnl, entry, stake, wins, losses, rounds, packs,
           streak, side, open, cardRarity, cardIndex, cardPower };
}
async function readGame(conn, label) {
  const info = await conn.getAccountInfo(game, "confirmed");
  if (!info) throw new Error(`game account missing (${label})`);
  const state = parseGame(info.data);
  console.log(label, JSON.stringify(state), "owner", info.owner.toBase58());
  return { state, owner: info.owner.toBase58() };
}
async function delegationStatus() {
  const res = await fetch(ROUTER, { method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getDelegationStatus",
      params: [game.toBase58()] }) });
  const body = await res.json();
  console.log("delegationStatus", JSON.stringify(body.result ?? body.error));
  return body.result;
}

// 1) initialize on base layer (idempotent: skip if PDA already exists,
// e.g. a previous run's initialize landed before its ws confirm died)
const existing = await base.getAccountInfo(game, "confirmed");
if (existing) {
  console.log(`initialize: skipped, game PDA exists owner=${existing.owner.toBase58()}`);
  proof.steps.initialize = "skipped-existing";
} else {
  await send(base, "initialize", ix("initialize", [
    meta(wallet.publicKey, true), meta(game), meta(SystemProgram.programId, false, false),
  ]));
}
await readGame(base, "after initialize (base)");

// 2) delegate to ER (base layer tx). PDA helpers from the MagicBlock SDK.
const buffer = mb.delegateBufferPdaFromDelegatedAccountAndOwnerProgram(game, PROGRAM_ID);
const record = mb.delegationRecordPdaFromDelegatedAccount(game);
const metadata = mb.delegationMetadataPdaFromDelegatedAccount(game);
const preDelegate = await delegationStatus().catch(() => null);
if (preDelegate?.isDelegated) {
  console.log("delegate: skipped, already delegated");
  proof.steps.delegate = "skipped-existing";
} else {
  await send(base, "delegate", ix("delegate", [
    meta(wallet.publicKey, true), meta(buffer), meta(record), meta(metadata),
    meta(game), meta(PROGRAM_ID, false, false),
    meta(mb.DELEGATION_PROGRAM_ID, false, false),
    meta(SystemProgram.programId, false, false),
  ]));
}
await sleep(3000);
const status = await delegationStatus();
if (!status?.isDelegated) throw new Error("not delegated per router");
const erEndpoint = status.fqdn.startsWith("http") ? status.fqdn : `https://${status.fqdn}`;
proof.erEndpoint = erEndpoint;
const er = makeConn(erEndpoint);
await readGame(er, "after delegate (ER)");

// 3) three winning rounds on the ER (demo prices, points only)
for (let round = 1; round <= 3; round++) {
  const entry = 150_000_000; // $150.00 in micro-USD
  const args = Buffer.alloc(1 + 8 + 8);
  args.writeInt8(1, 0); // LONG
  args.writeBigUInt64LE(50n, 1);
  args.writeBigUInt64LE(BigInt(entry), 9);
  await send(er, `place_round_${round}`, ix("place_position", [
    meta(wallet.publicKey, true), meta(game)], args));
  const exitArgs = Buffer.alloc(8);
  exitArgs.writeBigUInt64LE(BigInt(entry + 150_000), 0); // +0.10%
  await send(er, `settle_round_${round}`, ix("settle", [
    meta(wallet.publicKey, true), meta(game)], exitArgs));
}
await readGame(er, "after 3 rounds (ER)");

// 4) VRF card pack inside the ER (ephemeral oracle queue)
const identity = programIdentity;
proof.vrfProgramIdentity = identity.toBase58();
await send(er, "request_card_pack", ix("request_card_pack", [
  meta(wallet.publicKey, true), meta(game), meta(VRF_EPHEMERAL_QUEUE),
  meta(identity, false, false), meta(VRF_PROGRAM, false, false),
  meta(SLOT_HASHES, false, false), meta(SystemProgram.programId, false, false),
], Buffer.from([42])));
let packed = null;
for (let i = 0; i < 30; i++) {
  await sleep(4000);
  const { state } = await readGame(er, `waiting VRF callback ${i + 1}`);
  if (state.packs >= 1) { packed = state; break; }
}
if (!packed) throw new Error("VRF callback did not land within 120s");

// 5) commit + undelegate from the ER, verify on base layer
await send(er, "commit_and_undelegate", ix("undelegate", [
  meta(wallet.publicKey, true), meta(game),
  meta(MAGIC_PROGRAM, false, false), meta(MAGIC_CONTEXT),
]));
for (let i = 0; i < 30; i++) {
  await sleep(4000);
  const s = await delegationStatus();
  if (s && !s.isDelegated) break;
}
const final = await readGame(base, "final (base)");
proof.finalState = final.state;
proof.finalOwner = final.owner;
proof.explorer = Object.fromEntries(Object.entries(proof.steps)
  .filter(([, sig]) => /^[1-9A-HJ-NP-Za-km-z]{80,}$/.test(sig))
  .map(([k, sig]) =>
    [k, `https://explorer.solana.com/tx/${sig}?cluster=devnet`]));
writeFileSync(new URL("../devnet-proof.json", import.meta.url),
  JSON.stringify(proof, null, 2) + "\n");
console.log("PROOF WRITTEN", JSON.stringify(proof.finalState));
if (!(final.state.wins >= 3 && final.state.packs >= 1 && final.owner === PROGRAM_ID.toBase58()))
  throw new Error("final state check failed");
console.log("E2E PASS");
