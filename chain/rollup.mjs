// Drives the kazashi-1 qledger-v1 rollup on diana: deposit, signed L2 withdrawal,
// batch submission and execute-withdrawal. Every tx is hybrid-signed via scripts/qtx.sh.
// usage: node chain/rollup.mjs <deposit|withdraw-post|batch|status|execute|post-file> [args]
import {
  RestClient, QledgerLedger, planQledgerBatch, qledgerKeypairFromSeed, signQledgerTx,
  encodeQledgerTx, qledgerWithdrawalProof, bytesToHex, hexToBytes, fetchQledgerEntries,
  buildQledgerFraudProof, executeQledger, qledgerAccumulate, EMPTY_INBOX_ACC,
  createRdkClient, buildSettlementReceipt, verifySettlementReceipt,
} from "@qorechain/rdk";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const CHAIN_ID = "qorechain-diana";
const ROLLUP = process.env.KAZASHI_ROLLUP || "kazashi-1";
const OPERATOR = "qor1kt6ftg3tetd7srnnu0xpshwtgmvuc06z8jzw9q";
const STATE = join(HERE, "state.json"); // L2 seed + ledger + batch plans (local only, gitignored)
const rest = new RestClient("https://api-testnet.qore.host");

const load = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { batches: [] });
const save = (s) => writeFileSync(STATE, JSON.stringify(s, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));

function tx(label, args, gas = "1500000", allowRefusal = false) {
  let out;
  try {
    out = execFileSync(join(ROOT, "scripts/qtx.sh"), args, {
      env: { ...process.env, GAS: gas, FEES: `${gas}uqor` }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (e) {
    // A refused tx still has a hash (CheckTx or DeliverTx failure): record it as evidence of the refusal.
    const err = String(e.stderr || "");
    const hash = [...err.matchAll(/"txhash":"([0-9A-F]{64})"/g)].pop()?.[1] || "none";
    const reason = (err.match(/AssertionError: (.*)/) || err.match(/"raw_log":"([^"]*)"/) || [, err.slice(-300)])[1];
    appendFileSync(join(ROOT, "chain/txlog.tsv"), `${new Date().toISOString()}\tREFUSED ${label}: ${reason}\t${hash}\n`);
    console.log(`REFUSED ${label}: ${reason} (tx ${hash})`);
    if (allowRefusal) return hash;
    throw e;
  }
  const hash = out.split("\n").pop();
  appendFileSync(join(ROOT, "chain/txlog.tsv"), `${new Date().toISOString()}\t${label}\t${hash}\n`);
  console.log(`${label}: ${hash}`);
  return hash;
}

function l2Key(s) {
  if (!s.seed) { s.seed = bytesToHex(randomBytes(32)); save(s); }
  return qledgerKeypairFromSeed(hexToBytes(s.seed));
}

function ledgerFrom(accts = []) {
  const l = new QledgerLedger();
  for (const a of accts) l.set(hexToBytes(a.id), BigInt(a.balance), BigInt(a.nonce));
  return l;
}

const cmd = process.argv[2];
const s = load();

if (cmd === "deposit") {
  const k = l2Key(s);
  const amount = process.argv[3] || "1000000";
  tx(`deposit ${amount}uqor to L2 ${bytesToHex(k.accountId).slice(0, 12)}…`, ["tx", "rdk", "deposit", ROLLUP, bytesToHex(k.accountId), amount]);
} else if (cmd === "withdraw-post") {
  // A signed qledger withdrawal from our L2 account back to the operator on L1.
  const k = l2Key(s);
  const amount = BigInt(process.argv[3] || "300000");
  s.l2nonce = (s.l2nonce ?? 0);
  const t = signQledgerTx({ chainId: CHAIN_ID, rollupId: ROLLUP, secretKey: k.secretKey, publicKey: k.publicKey, nonce: s.l2nonce, amount, recipient: OPERATOR });
  const f = join(HERE, "withdraw.bin");
  writeFileSync(f, encodeQledgerTx(t));
  tx(`post signed L2 withdrawal ${amount}uqor -> ${OPERATOR}`, ["tx", "rdk", "post-data", ROLLUP, `@${f}`]);
  s.l2nonce += 1; save(s);
} else if (cmd === "post-file") {
  // Prints one JSON line {tx,height,time,seq,data_hash} for the kazashi CLI to record.
  const hash = tx(process.argv[4] || `post ${process.argv[3]}`, ["tx", "rdk", "post-data", ROLLUP, `@${process.argv[3]}`]);
  let r;
  for (let i = 0; i < 15 && !r; i++) {
    const res = await fetch(`https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${hash}`);
    if (res.ok) r = (await res.json()).tx_response; else await new Promise((ok) => setTimeout(ok, 2000));
  }
  const ev = r.events.find((e) => e.type === "rdk_data_posted");
  const at = Object.fromEntries(ev.attributes.map((a) => [a.key, a.value]));
  console.log(JSON.stringify({ tx: hash, height: Number(r.height), time: Math.floor(Date.parse(r.timestamp) / 1000), seq: Number(at.sequence), data_hash: at.data_hash }));
} else if (cmd === "batch") {
  const plan = await planQledgerBatch(rest, { chainId: CHAIN_ID, rollupId: ROLLUP, submitter: OPERATOR, ledger: ledgerFrom(s.ledger) });
  const i = plan.input;
  const args = ["tx", "rdk", "submit-batch", ROLLUP, String(i.batchIndex), bytesToHex(i.stateRoot),
    "--prev-state-root", bytesToHex(i.prevStateRoot), "--tx-count", String(i.txCount), "--inbox-end", String(i.inboxEnd),
    "--data-hash", bytesToHex(i.dataHash)];
  if (i.withdrawalsRoot.length) args.push("--withdrawals-root", bytesToHex(i.withdrawalsRoot));
  if (process.argv.includes("--anchor")) {
    // Anchor the batch in x/multilayer: the creator's ML-DSA-87 key signs the v2 anchor bytes.
    const Q = process.env.QORECHAIND || join(process.env.HOME, "qorechain/qorechaind");
    const bytes = execFileSync(Q, ["q", "rdk", "anchor-sign-bytes", ROLLUP, String(i.batchIndex), bytesToHex(i.stateRoot),
      "--chain-id", CHAIN_ID, "--tx-count", String(i.txCount)], { encoding: "utf8" }).trim().split(/\s+/).pop();
    const sig = execFileSync(join(ROOT, "target/release/kazashi"), ["sign-qorechaind",
      join(process.env.HOME, ".qorechaind/pqc/operator-pqc.dilithium"), bytes], { encoding: "utf8" }).trim();
    args.push("--anchor-signature", sig);
  }
  const hash = tx(`submit batch ${i.batchIndex} (inbox_end ${i.inboxEnd}, ${plan.entries.length} entries, ${plan.result.withdrawals.length} withdrawals)`, args, "2500000");
  s.ledger = plan.ledger.accounts().map((a) => ({ id: bytesToHex(a.id), balance: a.balance, nonce: a.nonce }));
  s.batches.push({ index: i.batchIndex, hash, inboxEnd: i.inboxEnd, withdrawals: plan.result.withdrawals });
  save(s);
} else if (cmd === "status") {
  console.log(JSON.stringify(await rest.getLatestBatch(ROLLUP).catch((e) => String(e)), null, 1));
  console.log(JSON.stringify(await rest.getInbox(ROLLUP), null, 1));
} else if (cmd === "execute") {
  // Pay withdrawal w of batch b with its Merkle proof. Run twice to show the repeat is refused.
  const b = s.batches.find((x) => String(x.index) === (process.argv[3] || "0"));
  const ws = b.withdrawals.map((w) => ({ index: BigInt(w.index), recipient: w.recipient, amount: BigInt(w.amount) }));
  const pos = Number(process.argv[4] || 0), w = ws[pos];
  const proof = qledgerWithdrawalProof(CHAIN_ID, ROLLUP, ws, pos).map(bytesToHex).join(",");
  const args = ["tx", "rdk", "execute-withdrawal", ROLLUP, String(b.index), String(w.index), w.recipient, "uqor", String(w.amount)];
  if (proof) args.push("--proof", proof);
  const again = process.argv.includes("--repeat");
  tx(`${again ? "repeat " : ""}execute withdrawal #${w.index} of batch ${b.index} (${w.amount}uqor)`, args, "1500000", again);
} else if (cmd === "receipt") {
  // RDK settlement receipt for an anchored batch, verified against live chain state (6 checks).
  const client = createRdkClient({ network: "testnet" });
  const r = await buildSettlementReceipt(client, ROLLUP, Number(process.argv[3] || 0));
  const v = await verifySettlementReceipt(r, { client });
  writeFileSync(join(HERE, `receipt-${r.batchIndex}.json`), JSON.stringify({ receipt: r, verification: v }, null, 1));
  console.log(JSON.stringify({ batch: r.batchIndex, stateRoot: r.stateRoot, anchoredAt: r.anchoredAt, valid: v.valid, mode: v.mode, checks: v.checks }, null, 1));
} else if (cmd === "bad-batch") {
  // Fraud drill: submit the next batch with a wrong state root, so the watchtower has something to catch.
  const plan = await planQledgerBatch(rest, { chainId: CHAIN_ID, rollupId: ROLLUP, submitter: OPERATOR, ledger: ledgerFrom(s.ledger) });
  const i = plan.input, wrong = Uint8Array.from(i.stateRoot); wrong[0] ^= 0xff;
  const args = ["tx", "rdk", "submit-batch", ROLLUP, String(i.batchIndex), bytesToHex(wrong),
    "--prev-state-root", bytesToHex(i.prevStateRoot), "--tx-count", String(i.txCount), "--inbox-end", String(i.inboxEnd),
    "--data-hash", bytesToHex(i.dataHash)];
  if (i.withdrawalsRoot.length) args.push("--withdrawals-root", bytesToHex(i.withdrawalsRoot));
  tx(`submit WRONG batch ${i.batchIndex} (state root flipped) for the fraud drill`, args, "2500000");
} else if (cmd === "dump-posts") {
  // Every Kazashi pack ever posted to the rollup, read back from QoreChain itself (no Kazashi server involved).
  // fetchQledgerEntries checks each payload against the chain's inbox accumulator. Prints one JSON line per pack.
  const inbox = await rest.getInbox(ROLLUP);
  const entries = await fetchQledgerEntries(rest, { chainId: CHAIN_ID, rollupId: ROLLUP, from: 0, to: inbox.headSequence, accFrom: EMPTY_INBOX_ACC });
  const RPC = "https://rpc-testnet.qore.host";
  const blocks = new Map();
  const block = async (h) => {
    if (!blocks.has(h)) blocks.set(h, await (await fetch(`${RPC}/block?height=${h}`)).json());
    return blocks.get(h).result.block;
  };
  const { createHash } = await import("node:crypto");
  for (const [k, e] of entries.entries()) {
    const p = Buffer.from(e.payload);
    if (p.subarray(0, 4).toString() !== "KZPK") continue;
    const b = await block(Number(e.height));
    // the tx that carried it: the block tx whose bytes contain the payload
    const raw = (b.data.txs || []).map((t) => Buffer.from(t, "base64")).find((t) => t.includes(p));
    const tx = raw ? createHash("sha256").update(raw).digest("hex").toUpperCase() : "";
    console.log(JSON.stringify({ seq: k + 1, height: Number(e.height), time: Math.floor(Date.parse(b.header.time) / 1000), tx, payload: p.toString("hex") }));
  }
} else if (cmd === "fraud-drill") {
  // One tx, two messages: a batch with a flipped state root, then our watchtower's fraud proof against it.
  // Bundling guarantees our challenge is the one the chain judges (other testnet watchtowers react within a block).
  const plan = await planQledgerBatch(rest, { chainId: CHAIN_ID, rollupId: ROLLUP, submitter: OPERATOR, ledger: ledgerFrom(s.ledger) });
  const i = plan.input, wrong = Uint8Array.from(i.stateRoot); wrong[0] ^= 0xff;
  const inbox = await rest.getInbox(ROLLUP);
  const { proof } = buildQledgerFraudProof({ chainId: CHAIN_ID, rollupId: ROLLUP }, ledgerFrom(s.ledger), inbox.consumedAcc, plan.entries);
  const Q = process.env.QORECHAIND || join(process.env.HOME, "qorechain/qorechaind");
  const NET = ["--chain-id", CHAIN_ID, "--node", "https://rpc-testnet.qore.host:443"];
  const gen = (args) => JSON.parse(execFileSync(Q, [...args, "--from", "operator", ...NET, "--generate-only"], { encoding: "utf8" }));
  const batchArgs = ["tx", "rdk", "submit-batch", ROLLUP, String(i.batchIndex), bytesToHex(wrong), "--prev-state-root", bytesToHex(i.prevStateRoot),
    "--tx-count", String(i.txCount), "--inbox-end", String(i.inboxEnd), "--data-hash", bytesToHex(i.dataHash)];
  if (i.withdrawalsRoot.length) batchArgs.push("--withdrawals-root", bytesToHex(i.withdrawalsRoot));
  const t = gen(batchArgs);
  t.body.messages.push(...gen(["tx", "rdk", "challenge-batch", ROLLUP, String(i.batchIndex), "--proof", bytesToHex(proof)]).body.messages);
  t.auth_info.fee = { amount: [{ denom: "uqor", amount: "4000000" }], gas_limit: "4000000", payer: "", granter: "" };
  const f = join(HERE, "fraud-drill.json"); writeFileSync(f, JSON.stringify(t));
  const out = JSON.parse(execFileSync(Q, ["tx", "pqc", "cosign", f, "--from", "operator", "--pqc-key", "operator-pqc", ...NET, "-y", "-o", "json"], { encoding: "utf8" }));
  if (out.code) throw new Error(out.raw_log);
  for (let k = 0; k < 20; k++) {
    const res = await fetch(`https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${out.txhash}`);
    if (res.ok) {
      const r = (await res.json()).tx_response;
      if (r.code) throw new Error(r.raw_log);
      const up = r.events.find((e) => e.type === "rdk_fraud_upheld");
      const at = up ? Object.fromEntries(up.attributes.map((a) => [a.key, a.value])) : {};
      appendFileSync(join(ROOT, "chain/txlog.tsv"), `${new Date().toISOString()}\tfraud drill: wrong batch ${i.batchIndex} + our watchtower's ${proof.length} B fraud proof in one tx (fraud upheld, challenger ${at.challenger})\t${out.txhash}\n`);
      console.log(`fraud drill batch ${i.batchIndex}: ${out.txhash}`, at);
      break;
    }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
} else if (cmd === "watchtower") {
  // Re-execute every batch from the chain's own inbox data; challenge any wrong root with a fraud proof.
  // usage: watchtower [--challenge] [--follow]
  const challenge = process.argv.includes("--challenge"), follow = process.argv.includes("--follow");
  const seen = new Set();
  do {
    const batches = [];
    for (let b = 0; ; b++) { try { batches.push(await rest.getBatch(ROLLUP, b)); } catch { break; } }
    let parent = new QledgerLedger(), acc = EMPTY_INBOX_ACC, pos = 0;
    for (const b of batches) {
      if (b.status === "rejected") continue; // rejected batches rolled the inbox back
      const entries = await fetchQledgerEntries(rest, { chainId: CHAIN_ID, rollupId: ROLLUP, from: pos, to: b.inboxEnd, accFrom: acc });
      const { proof, honest } = buildQledgerFraudProof({ chainId: CHAIN_ID, rollupId: ROLLUP }, parent, acc, entries);
      const ok = bytesToHex(honest.stateRoot) === b.stateRoot.toLowerCase()
        && (honest.withdrawalsRoot.length ? bytesToHex(honest.withdrawalsRoot) : "") === (b.withdrawalsRoot || "").toLowerCase();
      const key = `${b.batchIndex}:${b.status}:${ok}`;
      if (!seen.has(key)) {
        seen.add(key);
        console.log(`batch ${b.batchIndex} [${b.status}] inbox ${b.inboxStart}..${b.inboxEnd} entries ${entries.length}: ${ok ? "OK, roots match re-execution" : "WRONG ROOT"}`);
      }
      if (!ok && b.status === "submitted" && challenge) {
        const f = join(HERE, `fraud-${b.batchIndex}.hex`);
        writeFileSync(f, bytesToHex(proof));
        tx(`challenge batch ${b.batchIndex} with a ${proof.length} B fraud proof`, ["tx", "rdk", "challenge-batch", ROLLUP, String(b.batchIndex), "--proof", bytesToHex(proof)], "3000000");
      }
      if (!ok) break; // later batches build on a wrong one
      // advance: the honest post-state is the parent of the next batch
      const next = parent.clone(); executeQledger({ chainId: CHAIN_ID, rollupId: ROLLUP }, next, entries); parent = next;
      acc = qledgerAccumulate({ chainId: CHAIN_ID, rollupId: ROLLUP, from: pos, accFrom: acc, entries }); pos = b.inboxEnd;
    }
    if (follow) await new Promise((ok) => setTimeout(ok, 15000));
  } while (follow);
} else {
  console.error("usage: node chain/rollup.mjs <deposit|withdraw-post|post-file|batch|bad-batch|watchtower|status|execute>");
  process.exit(2);
}
