# Kazashi

**Kazashi remembers what software was real before Q-Day.**

Kazashi is a post-quantum public log of release fingerprints, built on a QoreChain rollup. Vendors sign releases with ML-DSA-87. Witnesses cosign the log. Devices install only what everyone can see in the log.

After Q-Day, a forger can fake a classical signature, but cannot add the fake to a record from before Q-Day. Devices then accept only software that carries an ML-DSA-87 signature, or that independent observers recorded before the sunset.

Built for the QoreChain "Build Before Q-Day" hackathon, Protocol Builders track. MIT licensed.

- **Network:** QoreChain testnet `qorechain-diana`.
- **Rollup:** `kazashi-1` (qledger-v1, optimistic, based).
- **Our testnet address:** `qor1kt6ftg3tetd7srnnu0xpshwtgmvuc06z8jzw9q`. Its account is hybrid: secp256k1 plus a registered ML-DSA-87 key, and every transaction is hybrid-signed.
- **Every transaction hash:** [`PROOF.md`](PROOF.md).

## Protocol Builders requirements

| Requirement | What we built | Proof |
|---|---|---|
| ✅ ML-DSA-signed batches | **Release packs (Sigpack).** One ML-DSA-87 signature (FIPS 204, 4,627 B) covers the Merkle root of every entry in the pack. Each pack is one `MsgPostRollupData` on `kazashi-1`, and the CLI records a pack only after the chain's commitment equals its SHA-256. | PROOF.md §2 |
| ✅ Withdrawal | **A real qledger-v1 withdrawal:**<br>1. Deposit into the rollup.<br>2. Post an ML-DSA-44-signed L2 withdrawal.<br>3. Submit a batch with its withdrawals root.<br>4. After the 1 h challenge window, `execute-withdrawal` with the Merkle proof pays out.<br>5. A repeat of the same withdrawal is refused. | PROOF.md §1 |
| ✅ Verified settlement receipt | **The device verifies inclusion itself.** It checks the RFC 6962 inclusion proof against a checkpoint cosigned by 2 of 3 witnesses with ML-DSA-87, plus a consistency proof and a 3,600 s settle time. Rollup batches are verified by re-execution from chain data (`watchtower`). | `kazashi check`, `rollup.mjs watchtower` |
| ✅ Watchtower | **Two layers.**<br>- `kazashi watch` re-verifies every pack signature, version sequence, checkpoint and cosignature, flags witness equivocation, and with `--chain` matches every pack against QoreChain's inbox commitments.<br>- `node chain/rollup.mjs watchtower --challenge` re-executes every rollup batch from the inbox data on chain. If a state root is wrong, it builds a qledger fraud proof and files `challenge-batch`. | PROOF.md §3 |
| ✅ ML-KEM data protection | **Embargoed patch.** The fix is sealed with ML-KEM-1024 plus ChaCha20-Poly1305 to the device maker's key. The SHA-256 of the sealed blob is committed in the log before release. | PROOF.md §2 (embargo commit) |
| ✅ Threat model | [`THREAT_MODEL.md`](THREAT_MODEL.md): 14 threats. Each checker threat is reproduced as an attack test. | `cargo test` |

**Roadmap (not built, so not claimed):**
- The EVM contracts:
  - automatic Q-Day switch (Proof of Break bounty on a key nobody holds, funded pot);
  - witness bond with on-chain slashing.
- In-browser WASM checker.
- no_std checker clip in QEMU.
- Observer automation for npm and Pixel feeds.
- LMS signatures.
- Attestors that rebuild packages from source.

## How it works

```
 vendor CI / observer box          QoreChain testnet (diana)              device / watcher
 ─────────────────────────         ─────────────────────────              ────────────────
 kazashi release|observe   ──►  MsgPostRollupData to rollup kazashi-1  ◄── kazashi watch --chain
   ML-DSA-87 signs pack root      (≤ 6 KiB pack, SHA-256 committed,        re-verifies packs,
 kazashi embargo-seal              time = block position)                  cosigs, equivocation
   ML-KEM-1024 seals the fix     qledger-v1 batches + 1 h challenge     ◄── rollup.mjs watchtower
                                 window + deposits/withdrawals              re-executes batches,
 witnesses: kazashi cosign                                                  files fraud proofs
   ML-DSA-87 over C2SP                                                  kazashi check <file>
   checkpoint (2-of-3)                                                     9 rules, first failure
                                                                           refuses install
```

- **Signed with ML-DSA-87:**
  - release packs (vendor);
  - observed packs (observer);
  - revoke, sunset and handover entries;
  - checkpoint cosignatures (witness);
  - every QoreChain transaction (hybrid, on top of secp256k1).
- **Signed with ML-DSA-44:** L2 qledger transactions (the only scheme qledger-v1 accepts).
- **Sealed with ML-KEM-1024:** embargoed patches.
- **On chain:**
  - pack bytes in transactions, with SHA-256 commitments in the rollup inbox;
  - deposits;
  - settlement batches (state root, withdrawals root);
  - withdrawals;
  - fraud-proof challenges.
- **Off chain:**
  - keys;
  - cosigned checkpoints (published by witnesses; `log/log.json` in this repo);
  - device state.

**Code layout:**
- `crates/kazashi-core`: `no_std` + `alloc`.
  - Wire formats.
  - RFC 6962 Merkle tree with inclusion and consistency proofs.
  - ML-DSA-87 and ML-KEM-1024, using RustCrypto `ml-dsa` and `ml-kem`.
  - The 9-rule checker.
  - The watcher logic.
- `crates/kazashi-cli`: the `kazashi` binary.
- `chain/rollup.mjs`: drives the rollup (deposit, L2 withdrawal, batches, fraud drill, watchtower). Uses the official `@qorechain/rdk` 0.9.0 qledger helpers.
- `scripts/qtx.sh`: hybrid-signs any `qorechaind` transaction (`--generate-only`, then `tx pqc cosign`) and waits for inclusion.
- `web/`: static site with the Logs, Watchers, Console and Q-Day simulation pages. It reads `web/data.json`.

## Specs

- [`docs/SPEC.md`](docs/SPEC.md): formats, checker rules and roles. Its "As built" note lists where the build differs.
- [`docs/GLOSSARY.md`](docs/GLOSSARY.md): vocabulary.

**Wire formats in short:**
- **Entry:** `version | kind | alg | issuer_key_id | key_epoch | lp(artifact) | lp(version) | version_seq | min_version_seq | digest | lp(ext)`.
- **Pack:** `"KZPK" | 1 | alg | signer_key_id | count | lp(entry)* | merkle_root | sig`.
- **Pack signature message:** `"kazashi/pack/v1" | lp(rollup_id) | root | count`.
- **Checkpoint:** a C2SP `tlog-checkpoint` with origin `kazashi.qorechain/diana`.
- **Cosignature:** C2SP `cosignature/v1` signed text (`time`, then the checkpoint body), signed with ML-DSA-87. This is a **documented deviation**: C2SP specifies ML-DSA-44, but only ML-DSA-87 is registered on QoreChain.

## Run it

You need Rust 1.85+, Node 22+, and `qorechaind` v3.2.10 with a funded key that has a registered ML-DSA-87 PQC key.

```sh
cargo test                                  # 15 tests, incl. one attack per checker reason code
(cd chain && npm ci)
scripts/demo.sh --offline                   # whole flow locally, no chain
scripts/demo.sh                             # live on diana (needs funded key: KAZASHI_FROM / KAZASHI_PQC)
scripts/qday-sim.sh                         # post-sunset simulation -> web/qday.json
python3 -m http.server -d web 8080          # open http://localhost:8080
```

Rollup flow (live):

```sh
node chain/rollup.mjs deposit 1000000       # credit an L2 account
node chain/rollup.mjs withdraw-post 300000  # signed L2 withdrawal back to L1
node chain/rollup.mjs batch                 # plan + submit the next batch
node chain/rollup.mjs execute 0 0           # after the 1 h window: pay withdrawal (run twice: refused)
node chain/rollup.mjs bad-batch             # fraud drill: wrong state root
node chain/rollup.mjs watchtower --challenge
```

Device check:

```sh
kazashi check demo/kazashios-ota-1.1.bin            # ACCEPTED as L2 ... / REFUSED <CODE>
kazashi check demo/kazashios-ota-1.1-tampered.bin   # REFUSED: NOT_IN_LOG
```

## Security and failure cases

See [`THREAT_MODEL.md`](THREAT_MODEL.md). It covers key leak (vendor and witness), a failed chain call, a wrong batch, a replayed withdrawal, an embargo leak, and the trust assumptions and known gaps.

## Measurements

These are measured, not estimated:
- A 2-entry release pack is 4,921 B.
- A 1-entry pack is about 4.9 KB.
- A pack of about 12 entries fits the 6,144 B qledger-v1 post cap.
- Signature 4,627 B, public key 2,592 B.
- A sealed 60 B patch is 1,644 B: a 1,568 B ML-KEM-1024 ciphertext plus the AEAD body.
