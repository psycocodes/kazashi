// KazashiSwitch on the QoreChain EVM (diana, chain id 9800): deploy, fund the pot, show that a
// fake Proof of Break is refused, bond a witness, slash it for equivocation, and run the manual
// k-of-n ML-DSA-87 sunset. The deployer key comes from DEPLOYER_KEY (never written to disk).
// usage: DEPLOYER_KEY=0x... node chain/switch.mjs <deploy|fund|claim-test|bond|slash|sunset|status|request-withdraw|withdraw>
//        node chain/switch.mjs relay [--follow]   (read-only on the EVM; needs no DEPLOYER_KEY)
import { ethers } from "ethers";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..");
const STATE = join(HERE, process.env.SWITCH_STATE || "switch.json"); // switch-sunset.json = the instance used for the sunset drill
const { abi, bytecode } = JSON.parse(readFileSync(join(HERE, "KazashiSwitch.json"), "utf8"));
const provider = new ethers.JsonRpcProvider("https://evm-testnet.qore.host", 9800);
const wallet = process.env.DEPLOYER_KEY ? new ethers.Wallet(process.env.DEPLOYER_KEY, provider) : null; // only writes need it
const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const kz = (...a) => execFileSync(join(ROOT, "target/release/kazashi"), a, { encoding: "utf8" }).trim();
const log = (label, hash) => { appendFileSync(join(HERE, "txlog.tsv"), `${new Date().toISOString()}\tEVM ${label}\t${hash}\n`); console.log(`${label}: ${hash}`); };
const sha = (b) => createHash("sha256").update(b).digest();

// Smallest ctr that puts SHA-256("kazashi/lock/v1/" | rung | ctr_be32) on secp256k1 (mirrors the constructor).
function lockCtr(rung) {
  const P = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2Fn;
  const pow = (b, e) => { let r = 1n; b %= P; while (e) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n; } return r; };
  for (let ctr = 0; ; ctr++) {
    const buf = Buffer.concat([Buffer.from("kazashi/lock/v1/"), Buffer.from([rung]), Buffer.from([ctr >>> 24, (ctr >>> 16) & 255, (ctr >>> 8) & 255, ctr & 255])]);
    const x = BigInt("0x" + sha(buf).toString("hex"));
    if (x >= P) continue;
    const rhs = (x * x % P * x + 7n) % P, y = pow(rhs, (P + 1n) / 4n);
    if (y * y % P === rhs) return ctr;
  }
}

async function send(label, p) { const tx = await p; const r = await tx.wait(); if (r.status !== 1) throw new Error(`${label} failed`); log(label, tx.hash); return r; }
const c = () => new ethers.Contract(st.address, abi, wallet ?? provider);
const cmd = process.argv[2];

if (cmd === "deploy") {
  const holders = ["holder1", "holder2", "holder3"].map((h) => ethers.keccak256("0x" + kz("pubkey", h)));
  const ctr = lockCtr(0), week = 7 * 24 * 3600;
  const f = new ethers.ContractFactory(abi, bytecode, wallet);
  const k = await f.deploy(0, ctr, week, week, holders, 2);
  await k.waitForDeployment();
  st.address = await k.getAddress(); st.lock = await k.lock(); st.ctr = ctr;
  writeFileSync(STATE, JSON.stringify(st, null, 1));
  log(`deploy KazashiSwitch at ${st.address} (lock ${st.lock}, 2-of-3 switch holders)`, k.deploymentTransaction().hash);
} else if (cmd === "fund") {
  await send(`fund Q-Day pot ${process.argv[3] || "5"} QOR`, c().fund({ value: ethers.parseEther(process.argv[3] || "5") }));
} else if (cmd === "claim-test") {
  // Anyone without the lock's private key produces a signature that recovers to some other address.
  const digest = await c().claimDigest(wallet.address);
  const sig = wallet.signingKey.sign(digest);
  try { await c().claim.staticCall(wallet.address, sig.v, sig.r, sig.s); console.log("UNEXPECTED: claim accepted"); }
  catch (e) { console.log(`claim without breaking secp256k1 refused: ${e.shortMessage || e.message}`); }
} else if (cmd === "bond") {
  const pk = "0x" + kz("pubkey", process.argv[3] || "w2");
  await send(`bond witness ${process.argv[3] || "w2"} with 2 QOR`, c().bond(pk, { value: ethers.parseEther("2") }));
} else if (cmd === "slash") {
  // The witness cosigns two different roots for the same size: the C2SP texts both verify with pqcVerify.
  const w = process.argv[3] || "w2", pk = "0x" + kz("pubkey", w), t = Math.floor(Date.now() / 1000);
  const text = (root) => `cosignature/v1\ntime ${t}\nkazashi.qorechain/diana\n6\n${root.toString("base64")}\n`;
  const [mA, mB] = [text(sha("tree A")), text(sha("tree B"))].map((s) => Buffer.from(s));
  const [sA, sB] = [mA, mB].map((m) => "0x" + kz("sign", "--key", w, m.toString("hex")));
  const before = await c().pot();
  const r = await send(`slash witness ${w} for equivocation (2 ML-DSA-87 cosigs checked by pqcVerify)`,
    c().slashEquivocation(wallet.address, pk, mA, sA, mB, sB, { gasLimit: 3_000_000 }));
  console.log(`gas used ${r.gasUsed}; pot ${ethers.formatEther(before)} -> ${ethers.formatEther(await c().pot())} QOR`);
} else if (cmd === "sunset") {
  const m = (await c().sunsetMessage()).slice(2);
  const idx = [0, 2], names = ["holder1", "holder3"];
  const pks = names.map((n) => "0x" + kz("pubkey", n)), sigs = names.map((n) => "0x" + kz("sign", "--key", n, m));
  const r = await send("manual sunset: 2-of-3 switch holders, ML-DSA-87 via pqcVerify", c().manualSunset(idx, pks, sigs, { gasLimit: 4_000_000 }));
  console.log(`gas used ${r.gasUsed}; sunset=${await c().sunset()}`);
} else if (cmd === "status") {
  const k = c();
  console.log({ address: st.address, lock: await k.lock(), pot: ethers.formatEther(await k.pot()), sunset: await k.sunset(), deployer: wallet.address });
} else if (cmd === "request-withdraw") {
  // A funder asks for part of its pot contribution back; it becomes payable only after the withdrawal delay (7 days).
  const amt = process.argv[3] || "1";
  await send(`request pot withdrawal of ${amt} QOR (payable after the 7-day delay)`, c().requestWithdraw(ethers.parseEther(amt)));
  const w = await c().withdrawals(wallet.address);
  console.log(`pending ${ethers.formatEther(w.amount)} QOR, not before ${new Date(Number(w.notBefore) * 1000).toISOString()}`);
} else if (cmd === "withdraw") {
  // Sent with a fixed gas limit so an early withdrawal is refused on chain (a failed tx), not just in a local simulation.
  const reason = await c().withdraw.staticCall().then(() => null, (e) => e.reason || e.shortMessage);
  const tx = await c().withdraw({ gasLimit: 200_000 });
  const r = await tx.wait().catch((e) => e.receipt);
  if (r.status === 1) log("withdraw from the pot after the delay", tx.hash);
  else log(`REFUSED pot withdrawal before the 7-day delay: ${reason}`, tx.hash);
} else if (cmd === "relay") {
  // Sunset relay: once the contract's sunset flips (Proof of Break or manual k-of-n), post the matching sunset entry
  // to the log with the switch key. `kazashi sunset` skips a switch tx that is already logged, so re-runs are safe.
  const deploy = readFileSync(join(HERE, "txlog.tsv"), "utf8").split("\n").find((l) => l.includes(`deploy KazashiSwitch at ${st.address}`));
  const from = deploy ? (await provider.getTransactionReceipt(deploy.split("\t")[2])).blockNumber : 0;
  const k = c();
  if (process.argv.includes("--follow")) console.log(`relay: watching ${st.address} for the sunset every 15 s`);
  for (;;) {
    if (await k.sunset()) {
      const [ev] = await k.queryFilter(k.filters.Sunset(), from);
      if (!ev) throw new Error("sunset is set but no Sunset event was found");
      const trigger = Number(ev.args.trigger); // 0 = Proof of Break, 1 = manual k-of-n
      console.log(`${st.address}: sunset flipped by ${trigger === 0 ? "Proof of Break" : "2-of-3 switch holders"} in ${ev.transactionHash}`);
      execFileSync(join(ROOT, "target/release/kazashi"), ["sunset", "--key", "switch", "--tx", ev.transactionHash, ...(trigger === 0 ? ["--proof-of-break"] : [])],
        { stdio: "inherit", env: { ...process.env, KAZASHI_REPO: ROOT } });
      break;
    }
    if (!process.argv.includes("--follow")) { console.log(`${st.address}: sunset not flipped; nothing to relay`); break; }
    await new Promise((ok) => setTimeout(ok, 15000));
  }
} else {
  console.error("usage: node chain/switch.mjs <deploy|fund|claim-test|bond|slash|sunset|status|request-withdraw|withdraw|relay>"); process.exit(2);
}
