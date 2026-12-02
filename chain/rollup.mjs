// Drives the kazashi-1 qledger-v1 rollup on diana: deposit, signed L2 withdrawal,
// batch submission and execute-withdrawal. Every tx is hybrid-signed via scripts/qtx.sh.
// usage: node chain/rollup.mjs <deposit|withdraw-post|batch|status|execute|post-file> [args]
import {
  RestClient, QledgerLedger, planQledgerBatch, qledgerKeypairFromSeed, signQledgerTx,
  encodeQledgerTx, qledgerWithdrawalProof, bytesToHex, hexToBytes,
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

function tx(label, args, gas = "1500000") {
  const out = execFileSync(join(ROOT, "scripts/qtx.sh"), args, {
    env: { ...process.env, GAS: gas, FEES: `${gas}uqor` }, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
  }).trim();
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
  tx(`execute withdrawal #${w.index} of batch ${b.index} (${w.amount}uqor)`, args);
} else {
  console.error("usage: node chain/rollup.mjs <deposit|withdraw-post|post-file|batch|status|execute>");
  process.exit(2);
}
