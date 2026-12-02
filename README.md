# Kazashi

**Kazashi remembers what software was real before Q-Day.**

Kazashi is a post-quantum public log of release fingerprints, built on a QoreChain rollup. Vendors sign releases with ML-DSA-87. Witnesses cosign the log. Devices install only what everyone can see in the log.

After Q-Day, a forger can fake a classical signature, but cannot add the fake to a record from before Q-Day. Devices then accept only software that carries an ML-DSA-87 signature, or that independent observers recorded before the sunset.

Built for the QoreChain "Build Before Q-Day" hackathon, Protocol Builders track. MIT licensed.

- **Network:** QoreChain testnet `qorechain-diana`.
- **Rollup:** `kazashi-1` (qledger-v1, optimistic, based).
- **Our testnet address:** `qor1kt6ftg3tetd7srnnu0xpshwtgmvuc06z8jzw9q`. Its account is hybrid: secp256k1 plus a registered ML-DSA-87 key, and every transaction is hybrid-signed.
- **Live site:** https://kazashi.vercel.app (landing) and https://kazashi.vercel.app/explorer.html
- **Source:** https://github.com/psycocodes/kazashi
- **Every transaction hash:** [`PROOF.md`](PROOF.md).
- **Whitepaper:** [`docs/WHITEPAPER.md`](docs/WHITEPAPER.md).

## Protocol Builders requirements

| Requirement | What we built | Proof |
|---|---|---|
| ✅ ML-DSA-signed batches | **Release packs (Sigpack).** One ML-DSA-87 signature (FIPS 204, 4,627 B) covers the Merkle root of every entry in the pack. Each pack is one `MsgPostRollupData` on `kazashi-1`, and the CLI records a pack only after the chain's commitment equals its SHA-256. | PROOF.md §2 |
| ✅ Withdrawal | **A real qledger-v1 withdrawal:**<br>1. Deposit into the rollup.<br>2. Post an ML-DSA-44-signed L2 withdrawal.<br>3. Submit a batch with its withdrawals root.<br>4. After the 1 h challenge window, `execute-withdrawal` with the Merkle proof pays out.<br>5. A repeat of the same withdrawal is refused. | PROOF.md §1 |
| ✅ Verified settlement receipt | **RDK settlement receipt, verified against live chain state.** Batch 2 of `kazashi-1` is anchored in x/multilayer with the rollup creator's ML-DSA-87 signature over the v2 anchor bytes. `node chain/rollup.mjs receipt 2` builds the receipt and verifies all 6 checks: rollupLayerBinding, batchStateRoot, anchorOnChain, creatorAuthority, pqcSignature, chainBinding. Each passes, and the result is `valid: true, mode: chain`. On top of that, the device verifies inclusion itself: an RFC 6962 inclusion proof in a checkpoint cosigned by 2 of 3 witnesses with ML-DSA-87, a consistency proof, and a 3,600 s settle time. | [`chain/receipt-2.json`](chain/receipt-2.json), PROOF.md §3 |
| ✅ Watchtower | **Two layers.**<br>- `kazashi watch` re-verifies every pack signature, version sequence, checkpoint and cosignature, flags witness equivocation, and with `--chain` matches every pack against QoreChain's inbox commitments.<br>- `node chain/rollup.mjs watchtower --challenge` re-executes every rollup batch from the inbox data on chain and files a qledger fraud proof against a wrong state root.<br>**Live fraud drill:**<br>1. Batch 3 was submitted with a flipped root. An independent testnet watchtower got there first: it challenged within one block, the batch was rejected and our bond was slashed (1-of-N, live).<br>2. We re-ran the drill with our watchtower's 4,930 B fraud proof in the same transaction. The chain upheld it and named our address as the challenger. | PROOF.md §3 |
| ✅ ML-KEM data protection | **Embargoed patch.** The fix is sealed with ML-KEM-1024 plus ChaCha20-Poly1305 to the device maker's key. The SHA-256 of the sealed blob is committed in the log before release. | PROOF.md §2 (embargo commit) |
| ✅ Threat model | [`THREAT_MODEL.md`](THREAT_MODEL.md): 16 threats. Each checker threat is reproduced as an attack test. | `cargo test` |

**Also built: the Q-Day switch on the QoreChain EVM** ([`contracts/KazashiSwitch.sol`](contracts/KazashiSwitch.sol), deployed on diana; see PROOF.md §4).
- **Proof of Break (automatic switch).** The lock is a secp256k1 point whose x coordinate is `SHA-256("kazashi/lock/v1/" | rung | ctr)`.
  - The constructor re-derives the point on chain (square root with `modexp`), so anyone can see that nobody holds its private key.
  - `claim()` computes the digest itself, bound to the chain, the contract and the payout address. It requires `ecrecover` to return the lock's address.
  - A successful claim pays the pot and flips `sunset`.
  - Live: a claim from an ordinary key is refused with `not a break`.
- **Pot.**
  - `fund()`: anyone can add QOR.
  - `requestWithdraw()`, then `withdraw()` after 7 days. The delay stops funders from fleeing when they see a claim coming.
  - Live: a 1 QOR withdrawal was requested (payable from 9 Dec), and an early `withdraw()` was refused on chain with `not yet`.
- **Witness bond and slashing.**
  - A witness bonds against its ML-DSA-87 key.
  - `slashEquivocation()` takes two C2SP cosignature texts with the same origin and size but different roots. It checks both with `pqcVerify` (precompile `0x…0a01`) and pays half the bond to the reporter and half to the pot.
  - Live slashing drill: the bonded witness and the reporter are the same demo EVM account, and the two conflicting checkpoints are synthetic. The two ML-DSA-87 cosignatures are real (key `w2`), and `pqcVerify` checked both on chain.
- **Manual switch.** 2-of-3 switch holders sign the sunset message with ML-DSA-87, checked with `pqcVerify`. Live on a second instance.
- The matching `sunset` entry is in the log, referencing that transaction.
- **Sunset relay.** `node chain/switch.mjs relay --follow` watches the contract. When `sunset` flips (either trigger), it finds the `Sunset` event and posts the matching log entry with the switch key. `kazashi sunset` skips a switch transaction that is already logged, so the relay is safe to re-run; on the drill instance it finds the 2-of-3 transaction and reports it as already logged.

**Integrations** ([`integrations/`](integrations/), live on testnet; PROOF.md §2):

| Ecosystem | Observer (Level 1, no vendor work) | Device-side check |
|---|---|---|
| npm | `integrations/npm/npm-observer.mjs --key obs-a [--follow] left-pad@1.3.0` downloads the tarball, checks its sha512 integrity, verifies the registry's ECDSA signature with npm's published keys, then posts. Unverifiable releases are skipped. | `node integrations/npm/npm-check.mjs package-lock.json && npm ci` checks every locked tarball (from npm's cache by integrity, or downloaded) with the device checker. |
| Arch Linux | `integrations/pacman/arch-observer.sh --key obs-a <pkg file>` verifies the packager's signature against the Arch keyring (`gpgv`), then posts. | A pacman `PreTransaction` hook (`integrations/pacman/install.sh`) checks every downloaded package; report-only by default, `--enforce` aborts the transaction. |
| Ubuntu / Debian | `integrations/apt/apt-observer.sh --key obs-a <file.deb>` follows the archive's chain: InRelease signature against the distro keyring (`gpgv`), Packages index hash, `.deb` hash. Then posts. | An apt `DPkg::Pre-Install-Pkgs` hook (`integrations/apt/install.sh`) checks every `.deb` before dpkg unpacks it; report-only by default, `--enforce` aborts. |
| macOS (Homebrew) | `integrations/homebrew/brew-observer.mjs --key obs-a <formula>` checks each bottle against Homebrew's published SHA-256, then posts one entry per bottle tag. | `kazashi-brew [--enforce] install <formula>` wraps `brew install` (Homebrew has no pre-install hook): it fetches every bottle, dependencies included, and checks each one first. |

The apt and Homebrew integrations are built but have not posted to the live log yet; the npm and Arch ones have.

Live results:
- `kazashi-hello@1.0.0`, a package whose author signs releases with ML-DSA-87 (`kazashi release`), is accepted as **L2** once settled.
- The real `left-pad@1.3.0` and Arch `ttyd 1.7.7-4` were each observed by two observers with verified classical signatures. Because both were first recorded **after** this log's sunset, devices refuse them with `CLASSICAL_AFTER_SUNSET`. That is the rule working as intended: after Q-Day, a classical signature counts only if it was witnessed before.

**Running unattended** (started on the demo machine):
- `kazashi watch --chain --follow` re-syncs from QoreChain and re-checks every pack against the chain's inbox commitments every 60 s, in its own state directory, set up with `kazashi init`.
- `node chain/rollup.mjs watchtower --challenge --follow` re-executes every batch and challenges a wrong one.
- The sunset relay, and the two npm observers in `--follow` mode.

**Roadmap (not built, so not claimed):**
- In-browser WASM checker.
- Pixel / Android observers and an Android update check; macOS system apps and updates (no third-party install hook).
- Following the full npm change feed (the observer polls a watch list) and AUR packages (built from source, so they need rebuild attestors).
- LMS signatures.
- Attestors that rebuild packages from source.

## Live demo results

One device checked these files in order on the live log (`scripts/device-checks.sh`):

| File | Verdict |
|---|---|
| kazashios-ota-1.1.bin | ACCEPTED as L2 |
| kazashios-ota-1.0.bin | REFUSED: REVOKED (vendor revoked it on chain) |
| kazashios-ota-1.1-tampered.bin | REFUSED: NOT_IN_LOG |
| left-pad-1.3.0.tgz | ACCEPTED as L1 (two observers, before the sunset) |
| left-pad-1.3.1-forged.tgz | REFUSED: CLASSICAL_AFTER_SUNSET (first seen after the sunset) |
| fix-1.2.bin | ACCEPTED as L2 (the embargoed fix, released) |

**Video:** _link to be added_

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
- `contracts/KazashiSwitch.sol` and `chain/switch.mjs`: the Q-Day switch, the pot and the witness bond on the QoreChain EVM, compiled with solc 0.8.28 and deployed with ethers.
- `web/`: the Next.js site (App Router), deployed to https://kazashi.vercel.app.
  - `/`: the landing page.
  - `/docs`: quickstart, CLI reference, integration guides, Sigpack compression, the Q-Day switch and the design decisions.
  - `/explorer`: the file check, the live log, device decisions and every transaction.
  - Data and the `kazashi init` feed live in `web/public/` (`data.json`, `qday.json`, `proof.json`, `log.json`, `policy.json`).
- `crates/kazashi-mcu`: the same checker as bare-metal Cortex-M firmware; `scripts/qemu.sh` runs it in QEMU.

## On a chip

`./scripts/qemu.sh` builds the unchanged checker for a Cortex-M3 (`thumbv7m-none-eabi`) and runs it in QEMU (`mps2-an385`). Real output:

```
kazashi-mcu: firmware 1.1 -> ACCEPTED L2   (~57049800 instructions)
kazashi-mcu: tampered -> REFUSED DIGEST_MISMATCH   (~2880 instructions)
kazashi-mcu: forged signature -> REFUSED BAD_SIGNATURE   (~18886360 instructions)
kazashi-mcu: peak heap 106244 B of 262144 B, peak stack 192724 B
```

The checker needs about 50 KB of flash and about 300 KB of RAM at peak, so it fits STM32F7/H7 or nRF5340-class parts. Instruction counts come from QEMU's `-icount` mode; they are not hardware cycle counts. Details: [`crates/kazashi-mcu/README.md`](crates/kazashi-mcu/README.md).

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
scripts/qday-sim.sh                         # post-sunset simulation -> web/public/qday.json
(cd web && npm ci && npm run dev)            # open http://localhost:3000
```

Rollup flow (live):

```sh
node chain/rollup.mjs deposit 1000000       # credit an L2 account
node chain/rollup.mjs withdraw-post 300000  # signed L2 withdrawal back to L1
node chain/rollup.mjs batch [--anchor]      # plan + submit the next batch (anchor: creator's ML-DSA-87 signs it)
node chain/rollup.mjs receipt 2             # RDK settlement receipt, 6 checks against live chain state
node chain/rollup.mjs execute 0 0           # after the 1 h window: pay withdrawal (run twice: refused)
node chain/rollup.mjs bad-batch             # fraud drill: wrong state root
node chain/rollup.mjs watchtower --challenge [--follow]
kazashi watch --chain --follow --every 60   # unattended watcher: re-sync from the chain and re-check, forever
```

Q-Day switch (EVM). Open an EVM window first with the deployer's ML-DSA-87 key (`tx pqc open-evm-window`):

```sh
node chain/compile.mjs
export DEPLOYER_KEY=0x...                   # deployer's eth_secp256k1 key; never written to disk
node chain/switch.mjs deploy | fund 5 | claim-test | bond w2 | slash w2 | status | request-withdraw 1 | withdraw
node chain/switch.mjs relay [--follow]      # no key needed: posts the sunset log entry once the contract flips
SWITCH_STATE=switch-sunset.json node chain/switch.mjs deploy && SWITCH_STATE=switch-sunset.json node chain/switch.mjs sunset
```

Device check (a fresh machine rebuilds the log from QoreChain):

```sh
kazashi init                                        # trust policy + witness checkpoints, then sync from the chain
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
