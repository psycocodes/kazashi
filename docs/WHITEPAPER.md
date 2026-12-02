# Kazashi: a post-quantum memory of real software

**Whitepaper, v0 (3 December 2026).** Built for the QoreChain "Build Before Q-Day" hackathon, Protocol Builders track. MIT licensed.

Source: https://github.com/psycocodes/kazashi. Live site: https://kazashi.vercel.app. Every transaction hash cited here is listed in [`PROOF.md`](../PROOF.md).

This paper describes what is built and what the evidence shows. Where the design spec ([`SPEC.md`](SPEC.md)) and the build differ, the build is described.

---

## 1. Abstract

Software updates are trusted today because of classical signatures (RSA, ECDSA). After Q-Day, a quantum attacker can forge those signatures, and a forged update will pass today's checks.

Kazashi is a public, append-only log of release fingerprints, posted to a rollup on QoreChain. Vendors sign releases with ML-DSA-87 (FIPS 204). Independent observers record releases from vendors that have not adopted Kazashi. Witnesses cosign the log's checkpoints with ML-DSA-87. A device runs a 9-rule checker before it installs anything.

After a sunset event, a device accepts only software that either carries a vendor's ML-DSA-87 signature, or was recorded by two independent observers before the sunset. A forger can fake a classical signature, but cannot add the fake to a record that existed before Q-Day.

The sunset is triggered by an EVM contract on QoreChain. It flips either when someone signs for a secp256k1 key that nobody holds (a Proof of Break), or when 2 of 3 switch holders sign with ML-DSA-87.

All of this runs on QoreChain testnet `qorechain-diana`. [`PROOF.md`](../PROOF.md) lists 37 testnet transactions: signed release packs, a rollup withdrawal, a fraud drill, and the Q-Day switch contract.

## 2. The problem: Q-Day and forged update signatures

Packages, apps and firmware are installed because a classical signature checks out. A sufficiently large quantum computer breaks the discrete-log and factoring problems behind ECDSA and RSA. From that day ("Q-Day") on, an attacker can produce a valid-looking signature for any classical key.

Three facts make this hard to fix later:

1. **Most vendors will not migrate in time.** Many will still sign with RSA or ECDSA on Q-Day.
2. **A signature alone carries no date.** A forged signature made after Q-Day looks the same as a real one made before it.
3. **Devices live for years.** Firmware in the field must keep making safe install decisions after Q-Day.

Kazashi's answer is to record, now, what software was real. A record made before Q-Day, in a log that cannot be rewritten, still separates real releases from forgeries after Q-Day.

## 3. Design overview

### 3.1 Roles

| Role | Job |
|---|---|
| **Vendor** | Builds software and signs release packs with its ML-DSA-87 key (`kazashi release`). |
| **Observer** | Records releases from vendors that do not use Kazashi. It checks today's classical signature first, then posts an observed entry signed with its own ML-DSA-87 key. |
| **Witness** | Cosigns each log checkpoint with ML-DSA-87 (`kazashi cosign`). It re-checks the whole log first and refuses to sign a log with any alarm. It bonds QOR in the switch contract; signing two different trees of the same size costs the bond. |
| **Watcher** | Anyone who re-reads the log and checks it (`kazashi watch`). One honest watcher is enough (1-of-N). It needs no stake. |
| **Watchtower** | The track's required component. Kazashi has two layers: `kazashi watch --chain` re-verifies packs against QoreChain's inbox commitments, and `node chain/rollup.mjs watchtower --challenge` re-executes rollup batches and files fraud proofs. |
| **Device** | Anything that runs the checker before it installs: the CLI, a package-manager hook, or firmware on a small chip (`kazashi check`). |
| **Switch holders** | Three holders of ML-DSA-87 keys; any 2 of them can trigger the sunset by hand, as a backup to Proof of Break. |
| **Funder / breaker** | Funders add QOR to the Q-Day pot. A breaker who signs for the lock claims the pot. |

### 3.2 Trust levels

- **L2:** a vendor-native release, signed by the vendor's ML-DSA-87 key.
- **L1:** an observed entry, recorded by observers without the vendor's involvement.
- **L0:** not in the log. The device refuses it.

After the sunset, L1 counts only if at least 2 trusted observers from different operators recorded the same digest **before** the sunset.

### 3.3 Data flow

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

What lives where:

- **On chain:** pack bytes in transactions, with SHA-256 commitments in the rollup inbox; deposits; settlement batches (state root, withdrawals root); withdrawals; fraud-proof challenges; the switch contract.
- **Off chain:** keys; cosigned checkpoints, published by witnesses (`log/log.json` in the repo); device state.
- **Never on chain:** private data. Only fingerprints and version numbers are logged.

### 3.4 Cryptography

| Use | Scheme | Size |
|---|---|---|
| Pack, entry, cosignature, revoke, sunset, handover signatures | ML-DSA-87 (FIPS 204) | signature 4,627 B, public key 2,592 B |
| Every QoreChain transaction from our account | hybrid: secp256k1 plus a registered ML-DSA-87 key | — |
| L2 qledger transactions (withdrawals) | ML-DSA-44 (the only scheme qledger-v1 accepts) | — |
| Embargoed patches | ML-KEM-1024 (FIPS 203) + ChaCha20-Poly1305 | KEM ciphertext 1,568 B |
| Hashing, Merkle tree | SHA-256, RFC 6962 | 32 B |

ML-DSA-87 is used because it is the only ML-DSA parameter set QoreChain registers, and the only one its `pqcVerify` precompile checks. Contracts therefore verify the same signatures devices do. Every signed object carries an algorithm byte, so other schemes can be added later.

## 4. Data formats

All integers are big-endian. `lp(x)` is a u16 length followed by `x`.

### 4.1 Entry

```
entry = version:u8 (=1) | kind:u8 | alg:u8 (1 = ML-DSA-87)
      | issuer_key_id:[32]      # SHA-256 of the signer's public key
      | key_epoch:u32
      | lp(artifact)            # e.g. "npm:left-pad"
      | lp(version)             # e.g. "1.3.0"
      | version_seq:u64         # monotonic, for anti-rollback
      | min_version_seq:u64
      | digest:[32]             # SHA-256 of the artifact bytes
      | lp(ext)                 # kind-specific
```

Kinds: `0` release, `1` observed, `2` revoke, `3` key handover, `4` sunset, `5` embargo commit.

- **observed** `ext`: the source, the classical signature algorithm, the classical signature, and the classical key id.
- **revoke** `ext`: the target entry's leaf hash and a reason code. Reason 1 revokes a whole key epoch.
- **key handover** `ext`: the old classical key vouches for the new ML-DSA-87 key. As built, the entry carries the new key's **id**, not the 2,592 B key, so it fits in one post; the full key is in QoreChain's PQC key registry.
- **embargo commit** `ext`: the SHA-256 of the sealed blob, and the recipient key ids.
- **sunset** `ext`: the trigger (0 = Proof of Break, 1 = manual) and a reference to the switch transaction.

An entry's time is its position in QoreChain's chain, never a field inside the entry.

### 4.2 Pack (Sigpack)

Entries are not signed one by one. They are signed as a pack:

```
pack = "KZPK" | version:u8 | alg:u8 | signer_key_id:[32] | count:u16
     | lp(entry)* | merkle_root:[32] | sig:[4627]
sig  = ML-DSA-87 over ("kazashi/pack/v1" | lp(rollup_id) | merkle_root | count)
```

- The entries form an RFC 6962 Merkle tree: leaf hash `SHA-256(0x00 | entry)`, node hash `SHA-256(0x01 | L | R)`.
- One ML-DSA-87 signature covers the root. A device verifies one signature and a Merkle path of log2(n) hashes for its own entry.
- Each pack is one `MsgPostRollupData` to the rollup `kazashi-1`. The CLI records a pack in the log only after the chain's posted-data commitment equals the pack's SHA-256.

**Measured sizes.** A pack costs 4,699 B fixed (header, root, signature) plus about 111 B per entry.

| Entries per pack | Bytes on chain per release | Saving |
|---|---|---|
| 1 (no batching) | 4,810 | baseline |
| 2 | 4,921 B for the pack (measured) | — |
| 12 (fits the 6,144 B qledger-v1 post cap; live today) | 503 | 9.6× smaller |
| 985 (would fit a 128 KiB post on a data-only rollup) | 116 | 41× smaller |

The qledger-v1 post cap of 6,144 B limits a pack to about 12 entries. QoreChain sets that cap so every fraud proof fits in one transaction. We kept the qledger-v1 rollup because it gives withdrawals and fraud proofs. The 985-entry row is a calculation from QoreChain's module-wide 128 KiB post limit, not a live measurement.

### 4.3 Global log and checkpoint

Every entry from every accepted pack is appended, in chain order, to one global RFC 6962 tree. Its state is published as a C2SP `tlog-checkpoint` note:

```
kazashi.qorechain/diana
<tree size>
<base64 root hash>
```

### 4.4 Cosignature, with the ML-DSA-87 deviation

Witnesses cosign checkpoints using the C2SP `tlog-cosignature` layout (`cosignature/v1` signed text: a `time` line, then the checkpoint body).

**Documented deviation:** C2SP specifies ML-DSA-44 for post-quantum cosignatures. Kazashi signs with ML-DSA-87, because only ML-DSA-87 is registered on QoreChain and checked by `pqcVerify`. Without this, the switch contract could not verify cosignatures for slashing.

The demo uses 3 witnesses and requires 2 cosignatures (2-of-3). Duplicate signatures from one witness count once.

## 5. The device checker

The device runs 9 checks in order. The first failure refuses the install and returns its reason code. Each threat below is reproduced as an attack test in `crates/kazashi-core/src/tests.rs` (`cargo test`: 15 tests, including one attack per reason code).

| # | Rule | Refusal code | Threat it stops |
|---|---|---|---|
| 1 | The artifact's SHA-256 equals the entry's digest | `DIGEST_MISMATCH` | A backdoored image shipped under a real release's name (T1) |
| 2 | The pack signature is valid ML-DSA-87 from a trusted vendor or observer key | `BAD_SIGNATURE` | A forged or bit-flipped signature, including a classical key broken after Q-Day (T2) |
| 3 | A Merkle inclusion proof places the entry in the checkpoint | `NOT_IN_LOG` | Split view: a signed pack shown to one device and never published (T3) |
| 4 | The checkpoint has at least k valid witness cosignatures (demo 2-of-3) | `NOT_COSIGNED` | A log operator that makes up a checkpoint (T4) |
| 5 | The checkpoint extends the device's stored one (RFC 9162 consistency proof) | `STALE_OR_FORKED` | Rollback to an old tree, or a fork (T5) |
| 6 | The entry has settled for one challenge window (3,600 s) | `NOT_SETTLED` | A stolen key whose release is installed before watchers can react (T6) |
| 7 | No revoke entry targets the entry or its key epoch | `REVOKED` | A leaked key that keeps working after the vendor finds out (T7) |
| 8 | `version_seq` ≥ the device's stored minimum and ≥ the entry's `min_version_seq` | `ROLLBACK` | Downgrade to an old, validly signed, vulnerable version (T8) |
| 9 | After the sunset, an L1 artifact needs 2 trusted observers from different operators who recorded it **before** the sunset | `CLASSICAL_AFTER_SUNSET` | A classically signed package forged after Q-Day and observed for the first time (T9) |

Rule 6 means the device checks inclusion, cosignatures and settle time itself. It does not rely on the RDK settlement receipt alone.

Revocation is final. A revoked entry never becomes valid again; the vendor re-releases under a higher sequence number. Undoing a revocation would let a thief who stole the revoking key bring back a bad build.

The checker is `no_std` + `alloc` Rust in `crates/kazashi-core`, using RustCrypto `ml-dsa` and `ml-kem`.

## 6. Settlement on QoreChain

### 6.1 The rollup

Kazashi posts to `kazashi-1`, a qledger-v1 optimistic, based rollup on QoreChain testnet `qorechain-diana`. It was created in tx `F6D2F588…` and its submitter bonded in tx `11A9D338…`. The rollup has a 1 h challenge window. Chain work goes through `scripts/qtx.sh`, which hybrid-signs each `qorechaind` transaction (secp256k1 plus ML-DSA-87), waits for inclusion and fails on any non-zero code. `chain/rollup.mjs` uses the official `@qorechain/rdk` 0.9.0 qledger helpers.

### 6.2 Posting and batches

- **Posting.** Each pack is one `MsgPostRollupData`. The rollup inbox keeps its SHA-256 commitment. The block position of the post is the entry's time.
- **Batches.** The submitter plans and submits settlement batches with a state root and a withdrawals root. Batch 0 covered 2 inbox entries and 1 withdrawal; batch 1 covered 5 entries; batch 2 covered 4.
- **Challenge window.** A batch can be challenged for 1 h after submission. Only then can its withdrawals be paid.

### 6.3 Withdrawals

The live withdrawal followed the full qledger-v1 path:

1. Deposit 1,000,000 uqor into the rollup.
2. Post an ML-DSA-44-signed L2 withdrawal of 300,000 uqor back to L1.
3. Submit batch 0 with its withdrawals root.
4. After the 1 h challenge window, `execute-withdrawal` with the Merkle proof paid out.
5. A repeat of the same withdrawal was refused by the chain with `withdrawal already executed` (T13).

### 6.4 Fraud proofs

`node chain/rollup.mjs watchtower --challenge` re-executes every batch from the inbox data on chain. If a batch's state root is wrong, it files a qledger fraud proof. Rejecting a batch also rejects every batch built on it, and the inbox rolls back; the packs are re-consumed by the next honest batch.

The live drill ran twice:

1. Batch 3 was submitted with a flipped state root. An independent testnet watchtower challenged it within one block. The batch was rejected and our submitter bond was slashed.
2. After re-bonding 1,000 QOR, we submitted the wrong batch again with our own watchtower's 4,930 B fraud proof in the same transaction. The chain upheld the fraud proof and named our address as the challenger.

### 6.5 The RDK settlement receipt

Batch 2 is anchored in QoreChain's `x/multilayer` module with the rollup creator's ML-DSA-87 signature over the v2 anchor bytes. `node chain/rollup.mjs receipt 2` builds the RDK settlement receipt and verifies 6 checks against live chain state: `rollupLayerBinding`, `batchStateRoot`, `anchorOnChain`, `creatorAuthority`, `pqcSignature` and `chainBinding`. All 6 pass, with the result `valid: true, mode: chain` ([`chain/receipt-2.json`](../chain/receipt-2.json)).

The RDK describes a receipt as a claim, not evidence. So the device does not stop there: it checks an RFC 6962 inclusion proof, a checkpoint cosigned by 2 of 3 witnesses, a consistency proof and a 3,600 s settle time itself (rules 3–6).

## 7. The Q-Day switch

`contracts/KazashiSwitch.sol` runs on the QoreChain EVM (compiled with solc 0.8.28, deployed with ethers). It holds the sunset flag, the bounty pot and the witness bonds. Two instances are deployed on diana: the live one with the pot open (`0xed9D149F…14F6`) and a sunset drill instance (`0x9222721F…19E8`).

### 7.1 Proof of Break: a lock nobody holds

The lock is a secp256k1 public key with no known private key:

- Its x coordinate is `SHA-256("kazashi/lock/v1/" | rung | ctr)`, where `ctr` is the smallest counter that puts the point on the curve.
- The constructor re-derives the point on chain. It computes the square root with the `modexp` precompile, picks the even y, and derives the lock's address. Anyone can check that the lock is a hash output, not a key someone generated.
- `claim(payout, v, r, s)` computes the signed digest itself, as a typed hash over the chain id, the contract, the lock and the payout address. It requires `ecrecover` to return the lock's address.
- Binding the digest to the payout address stops a mempool watcher from copying a pending claim to its own address. Computing the digest in the contract stops forged digests (T15).
- A successful claim pays the whole pot to the payout address and flips `sunset` with trigger 0.

A valid signature for the lock means someone solved a secp256k1 discrete logarithm. That is the first thing a quantum computer large enough to matter would do. As built, the contract has one rung (rung 0).

**Live:** a claim signed by an ordinary key was refused with `not a break`.

### 7.2 The pot

- `fund()`: anyone adds QOR. The live pot was funded with 5 QOR; the slashing drill (§7.4) added 1 QOR.
- `requestWithdraw()`, then `withdraw()` after **7 days**. The delay stops funders from leaving when they see a claim coming.
- After the sunset, the pot is paid out and withdrawals close.

**Live:** a 1 QOR withdrawal was requested (payable from 9 December), and an early `withdraw()` was refused on chain with `not yet`.

### 7.3 The manual 2-of-3 sunset

`manualSunset(idx, pks, sigs)` flips the sunset with trigger 1 when at least 2 of the 3 registered switch holders sign `"kazashi/sunset/v1/" | chainid | contract` with ML-DSA-87. The contract checks each public key against the stored hash, rejects duplicate holders, and verifies each signature with the `pqcVerify` precompile at `0x…0a01`.

**Live:** run on the drill instance; `sunset=true` with 2 of 3 holder signatures verified.

### 7.4 Witness bonds and slashing

- `bond(pk)`: a witness bonds QOR against its 2,592 B ML-DSA-87 public key.
- `startUnbond()`, then `unbond()` after a delay (7 days in the deployed instances), so a witness cannot dodge a pending slash.
- `slashEquivocation(...)`: anyone submits two C2SP cosignature texts from one witness with the same origin (`kazashi.qorechain/diana`) and tree size but different roots. The contract parses the origin, size and root lines, verifies both signatures with `pqcVerify`, deletes the bond, and pays half to the reporter and half to the pot. Evidence travels in calldata; no rollup state is read (T16).

**Live drill:** witness `w2` bonded 2 QOR and was slashed. The bonded witness and the reporter were the same demo EVM account, and the two conflicting checkpoints were synthetic. The two ML-DSA-87 cosignatures were real, and `pqcVerify` checked both on chain.

### 7.5 The sunset relay

Devices cannot read the EVM. The sunset therefore also appears as a `sunset` log entry, signed by a switch key and referencing the contract transaction.

`node chain/switch.mjs relay --follow` watches the contract. When `sunset` flips by either trigger, it finds the `Sunset` event and posts the matching log entry. `kazashi sunset` skips a switch transaction that is already logged, so the relay is safe to re-run. On the drill instance it finds the 2-of-3 transaction and reports it as already logged. The log's sunset entry was posted at 19:15:45 UTC (tx `A24EBA35…`).

## 8. Embargoed patches with ML-KEM-1024

A vendor sometimes has to send a security fix to device makers before it is public. Kazashi makes the embargo itself visible:

1. `kazashi embargo-seal` seals the fix to the device maker's ML-KEM-1024 encapsulation key. The sealed blob is the 1,568 B KEM ciphertext followed by a ChaCha20-Poly1305 body. Each shared key is used once.
2. The vendor posts an **embargo commit** entry with the SHA-256 of the sealed blob and the recipient key ids. This happens before release.
3. Later the vendor publishes a normal release entry for the fix, which reveals the plaintext digest.

Only holders of the ML-KEM-1024 key can open the blob, and the AEAD rejects tampering. If the vendor ships a different fix, its sealed hash does not match the commitment ("commitment in log: NO") (T14).

**Measured:** a sealed 60 B patch is 1,644 B. **Live:** the embargo commit is tx `55BFD9B9…`, and the released fix `fix-1.2.bin` is accepted as L2.

## 9. Integrations

Observers bring protection to vendors that do nothing. Each integration has an observer (Level 1, no vendor work) and a device-side check.

| Ecosystem | Observer: what it verifies before posting | Device-side check | Live on testnet |
|---|---|---|---|
| npm | `npm-observer.mjs` downloads the tarball, checks its sha512 integrity, and verifies the registry's ECDSA signature with npm's published keys. Unverifiable releases are skipped. | `npm-check.mjs package-lock.json && npm ci` checks every locked tarball; exit 3 if any is refused. | Yes |
| Arch Linux | `arch-observer.sh` verifies the packager's signature against the Arch keyring with `gpgv`. | A pacman `PreTransaction` hook checks every downloaded package; report-only by default, `--enforce` aborts the transaction. | Yes (observer) |
| Ubuntu / Debian | `apt-observer.sh` follows the archive's chain: the InRelease signature against the distro keyring (`gpgv`), the Packages index hash, then the `.deb` hash. | An apt `DPkg::Pre-Install-Pkgs` hook checks every `.deb` before dpkg unpacks it; report-only by default, `--enforce` aborts. | Built, not yet posted |
| macOS (Homebrew) | `brew-observer.mjs` checks each bottle against Homebrew's published SHA-256 and posts one entry per bottle tag. | `kazashi-brew [--enforce] install <formula>` wraps `brew install` (Homebrew has no pre-install hook): it fetches every bottle, dependencies included, and checks each. | Built, not yet posted |

**Firmware.** `./scripts/qemu.sh` builds the unchanged `kazashi-core` checker for a Cortex-M3 (`thumbv7m-none-eabi`) and runs it bare-metal in QEMU (`mps2-an385`). There is no OS and no `std`; output goes through ARM semihosting. Real output:

```
kazashi-mcu: firmware 1.1 -> ACCEPTED L2   (~57049800 instructions)
kazashi-mcu: tampered -> REFUSED DIGEST_MISMATCH   (~2880 instructions)
kazashi-mcu: forged signature -> REFUSED BAD_SIGNATURE   (~18886360 instructions)
kazashi-mcu: peak heap 106244 B of 262144 B, peak stack 192724 B
```

Accepting at L2 takes 3 ML-DSA-87 verifications on the chip: the vendor pack signature and 2 witness cosignatures. The checker needs about 50 KB of flash and about 300 KB of RAM at peak, which fits STM32F7/H7 or nRF5340-class parts. The instruction counts come from QEMU's `-icount` mode; they are not hardware cycle counts.

## 10. Economics

These figures come from the project's design answers and live fees. **They are not simulated**; no economic model or game-theoretic analysis has been run.

- **Who pays.** Whoever posts pays QoreChain's fees directly: about 0.05 QOR in posting fees for a pack of up to 12 releases (10 uqor per byte), plus gas. Kazashi takes no cut.
- **Witness bonds.** 2 QOR in the demo. The suggested production bond is 500 QOR, so that lying is expensive. Witnesses are expected to be parties who need the log anyway: device makers, registries, auditors. An equivocating witness loses its whole bond, half to the reporter and half to the pot.
- **Rollup submitter bond.** The submitter re-bonded 1,000 QOR after the fraud-drill slash.
- **The bounty pot.** Funded voluntarily. Vendors have the strongest reason to fund it, because their users are protected the day it pays out. Funders can leave only after a 7-day delay.
- **Watchers.** Free to run: no account and no stake. Vendor-mode watching pays no bounty.
- **Observers.** Not paid; paying observers is out of scope for v1.

## 11. Security analysis

### 11.1 Adversary

From Q-Day on, the adversary can forge any classical signature (RSA, ECDSA). It may steal one vendor or witness key, and it may control the network path to a device. It cannot forge ML-DSA-87, and it cannot rewrite QoreChain history that a device or watcher has already seen.

### 11.2 Threats beyond the checker

[`THREAT_MODEL.md`](../THREAT_MODEL.md) lists 16 threats. T1–T9 map to the checker rules in §5. The rest:

| # | Threat | Defence | Evidence |
|---|---|---|---|
| T10 | A witness signs two different trees of the same size | The watcher compares every cosigned checkpoint and raises `Equivocation` | attack test |
| T11 | A stolen vendor key signs a release the vendor never built | Vendor-mode watcher compares the log against the CI build list (`UnknownRelease`) | attack test |
| T12 | The submitter posts a batch with a wrong state root | Watchtower re-executes and files a fraud proof; the submitter's bond is slashed | live, twice |
| T13 | A withdrawal is replayed | The chain pays each withdrawal leaf once | live refusal |
| T14 | An embargoed fix leaks, or the vendor ships a different fix | ML-KEM-1024 + AEAD, and the sealed hash committed before release | `mlkem1024_seal_open` test |
| T15 | A bounty claim without a real break, or a copied claim | Hash-derived lock; digest computed in-contract and bound to the payout | live `not a break` |
| T16 | A witness equivocates and keeps or withdraws its bond | `slashEquivocation` with `pqcVerify`; unbonding delay | live drill |

### 11.3 Failure cases

- **Vendor key leak.** Post a revoke with reason 1 for the leaked epoch, then rotate. Everything signed in that epoch is refused. The 1 h settle window gives watchers time to catch a malicious release first.
- **Witness key leak.** One witness alone cannot pass the 2-of-3 check. If it equivocates, the watcher alarms and its bond is slashed.
- **Failed chain call.** `scripts/qtx.sh` fails on any non-zero code. The CLI records a pack only after the chain's commitment matches. `kazashi watch --chain` re-checks every pack against the chain.
- **Lost device state.** A device with no stored checkpoint accepts any well-cosigned tree. Rule 5 protects only devices that have seen a tree before.

### 11.4 Trust assumptions and known gaps

- The device trusts its own policy: vendor, observer, witness and switch keys. Shipping that policy safely is out of scope.
- Rules 7 and 9 need facts derived from the whole log (revocations, the sunset, observations). The CLI reads the whole log. A small device would need those facts proven to it; that is not built.
- Entry time is the QoreChain block time of the post. QoreChain validators sign blocks with Ed25519, a classical scheme. A Q-Day attacker that also controls validators could try to rewrite history that **nobody has seen**. Witnesses' ML-DSA-87 cosignatures over checkpoints are the post-quantum anchor for history they have seen.
- The sunset log entry is posted by a trusted switch key after the contract flips, and references the contract transaction. Devices trust that key, because they cannot read the EVM.
- Proof of Break needs the claim to be made on a classical key with no post-quantum record. The lock is such a key by construction.
- The browser page hashes files locally and shows verdicts computed by the Rust checker at export time. It does not run the checker in the browser.
- Kazashi does not judge whether software is safe, only whether it is the published one. It is not a package manager or a certificate authority.

## 12. Evaluation

All results below are on QoreChain testnet `qorechain-diana`. Operator account: `qor1kt6ftg3tetd7srnnu0xpshwtgmvuc06z8jzw9q` (hybrid secp256k1 + ML-DSA-87). Full hashes and links are in [`PROOF.md`](../PROOF.md), which lists 37 transactions: 5 for the rollup withdrawal, 15 log posts, 6 for batches and the fraud drill, and 11 on the EVM.

### 12.1 Rollup withdrawal

| Step | Tx |
|---|---|
| Deposit 1,000,000 uqor to L2 | `E6D9E9BA8835064C…` |
| ML-DSA-44-signed L2 withdrawal, 300,000 uqor | `CF0C66E003313DDA…` |
| Batch 0 (2 entries, 1 withdrawal) | `782222E3E79EB0FF…` |
| Execute withdrawal after the 1 h window | `B9B8C141FC2F8946…` |
| Repeat refused: `withdrawal already executed` | `CAA492CD2B078ED9…` |

### 12.2 Log posts (ML-DSA-87 packs, observations, embargo, sunset)

| Time (UTC) | Action | Tx |
|---|---|---|
| 19:02:40 | Key handover `acme-classical` → `acme` | `7C44A2B7BB78A938…` |
| 19:02:50 | Release by `acme` | `0496E6BB88AD6311…` |
| 19:03:00 / 19:03:09 | Observed by `obs-a` / `obs-b` | `52055BE1A198F769…` / `99133E711B14B0C2…` |
| 19:03:19 | Embargo commit by `acme` | `55BFD9B912612DFD…` |
| 19:15:45 | Sunset (manual) by the switch key | `A24EBA35957637E7…` |
| 20:22:14 | Revoke by `acme` (v1.0) | `3CB9133386742394…` |
| 21:57:53 | Release `npm:kazashi-hello` 1.0.0 | `E091389DD8C8CF71…` |
| 21:58:02 / 21:58:11 | Observed `npm:left-pad` 1.3.0 by `obs-a` / `obs-b` | `B93CF46665226102…` / `88AF59C02D88EC6A…` |
| 22:01:15 / 22:01:41 | Observed `arch:ttyd` 1.7.7-4 by `obs-a` / `obs-b` | `6B461CF8298F325E…` / `1B788C9D4B6354DD…` |

Three more posts (a release and two observations at 19:16) are listed in PROOF.md §2.

### 12.3 Watchtower and fraud drill

| Action | Tx |
|---|---|
| Batch 1 (5 entries) | `903318C3283722A9…` |
| Batch 2 (4 entries; anchored, RDK receipt `valid: true`) | `7955383F850AF382…` |
| Wrong batch 3 (state root flipped) | `51284906F60B5C05…` |
| Rejected by an independent watchtower; our bond slashed | `F755624D2E3F18D1…` |
| Re-bond 1,000 QOR | `1CB439462CB95B3E…` |
| Wrong batch + our 4,930 B fraud proof in one tx; fraud upheld, our address named challenger | `99A3189B434DBCDB…` |

### 12.4 EVM: KazashiSwitch

| Action | Tx |
|---|---|
| Deploy live instance `0xed9D149F013495B9A28bbdcB6304A29e366414F6` | `0x9fce1714…c3e9` |
| Fund the pot, 5 QOR | `0x60c84151…a5db` |
| Bond witness `w2`, 2 QOR | `0x4a5e9483…5306` |
| Slash `w2` (2 ML-DSA-87 cosignatures checked by `pqcVerify`) | `0x866c7206…ebe0` |
| Deploy drill instance `0x9222721F318724FCfB72862225DA8b14DA4f19E8` | `0xd283c380…9308` |
| Manual sunset, 2-of-3 holders, ML-DSA-87 via `pqcVerify` | `0x5606e426…3c64` |
| Request pot withdrawal, 1 QOR | `0x7938e642…a9de` |
| Early withdrawal refused: `not yet` | `0xbd4554ae…85da` |

Three EVM setup transactions (funding the deployer, registering its ML-DSA-87 key, opening an EVM window) are in PROOF.md §4.

### 12.5 Device verdicts on the live log

One device checked these files in order (`scripts/device-checks.sh`):

| File | Verdict |
|---|---|
| `kazashios-ota-1.1.bin` | ACCEPTED as L2 |
| `kazashios-ota-1.0.bin` | REFUSED: `REVOKED` (vendor revoked it on chain) |
| `kazashios-ota-1.1-tampered.bin` | REFUSED: `NOT_IN_LOG` |
| `left-pad-1.3.0.tgz` (demo stand-in) | ACCEPTED as L1 (two observers, before the sunset) |
| `left-pad-1.3.1-forged.tgz` | REFUSED: `CLASSICAL_AFTER_SUNSET` (first seen after the sunset) |
| `fix-1.2.bin` | ACCEPTED as L2 (the embargoed fix, released) |

Integration results:

- `kazashi-hello@1.0.0`, an npm package signed with ML-DSA-87 by its author, is accepted as L2 once settled.
- The real `left-pad@1.3.0` tarball from npm and Arch `ttyd 1.7.7-4` were each observed by two observers with verified classical signatures. Both were first recorded after this log's sunset, so devices refuse them with `CLASSICAL_AFTER_SUNSET`. That is the rule working as intended.

### 12.6 Measurements

| Quantity | Value |
|---|---|
| ML-DSA-87 signature / public key | 4,627 B / 2,592 B |
| 2-entry release pack | 4,921 B |
| Pack fixed cost / per-entry cost | 4,699 B / about 111 B |
| qledger-v1 post cap | 6,144 B (about 12 entries) |
| Watchtower fraud proof | 4,930 B |
| Sealed 60 B patch (ML-KEM-1024 + AEAD) | 1,644 B |
| Checker on Cortex-M3 (QEMU) | peak heap 106,244 B, peak stack 192,724 B |
| Tests | 15 (`cargo test`), one attack per refusal code |

## 13. Limitations and roadmap

These are not built, and so not claimed:

- An in-browser WASM checker. The explorer shows verdicts computed by the Rust checker.
- Pixel / Android observers and an Android update check; macOS system apps and updates (they have no third-party install hook).
- Following the full npm change feed (the observer polls a watch list), and AUR packages (built from source, so they need rebuild attestors).
- LMS signatures.
- Attestors that rebuild packages from source.

## 14. References

- NIST FIPS 203, *Module-Lattice-Based Key-Encapsulation Mechanism Standard* (ML-KEM), August 2024.
- NIST FIPS 204, *Module-Lattice-Based Digital Signature Standard* (ML-DSA), August 2024.
- RFC 6962, *Certificate Transparency*, B. Laurie, A. Langley, E. Kasper, June 2013.
- RFC 9162, *Certificate Transparency Version 2.0*, B. Laurie, E. Messeri, R. Stradling, December 2021.
- C2SP, `tlog-checkpoint`: https://c2sp.org/tlog-checkpoint
- C2SP, `tlog-cosignature` (v1.1.0): https://c2sp.org/tlog-cosignature
- RFC 8439, *ChaCha20 and Poly1305 for IETF Protocols*, June 2018.
- Kazashi repository documents: [`README.md`](../README.md), [`PROOF.md`](../PROOF.md), [`THREAT_MODEL.md`](../THREAT_MODEL.md), [`SPEC.md`](SPEC.md), [`GLOSSARY.md`](GLOSSARY.md).
