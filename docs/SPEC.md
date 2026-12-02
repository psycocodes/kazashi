# Kazashi spec (v0)

> **As built (2 Dec 2026).** This is the design spec. Where the build differs, the build wins:
> - A qledger-v1 post holds at most 6 KiB, so a pack holds about 12 entries, not 985 (§6.2). One ML-DSA-87 signature still covers the whole pack.
> - The key handover entry carries the new key's **id**, not the 2,592 B key, so it fits one post (§6.1). The full key is in QoreChain's PQC key registry.
> - Embargo sealing is ML-KEM-1024 + ChaCha20-Poly1305, sealed to one device maker per call.
> - Track mapping follows the organisers' clinic, not §12: **withdrawal** is a real qledger-v1 rollup withdrawal; the **watchtower** re-executes rollup batches and files fraud proofs. See README.
> - §8 and §9 are built as one contract, `KazashiSwitch`:
>   - The lock ladder has one rung (rung 0).
>   - The witness bond's unbonding is two steps: `startUnbond`, then `unbond` after the delay.
>   - The slashing evidence is the two signed C2SP cosignature texts; the contract compares their origin, size and root lines.
> - Not built (roadmap): the WASM browser checker, the QEMU no_std clip, observer automation (§10.5), LMS, and the lock ladder beyond rung 0.


> **Kazashi remembers what software was real before Q-Day.**
> It records release fingerprints now in a post-quantum log on a QoreChain rollup. After Q-Day, devices accept only software that has a valid post-quantum signature or a record from before Q-Day.

Status: v0, written for the first commit. Sections marked **[settled]** were confirmed in design review. Sections marked **[v0 proposal]** are concrete defaults chosen so building can start; they may still change. Decision history: `Kazashi Decisions.md`.

Hackathon: QoreChain "Build Before Q-Day", Protocol Builders track. Deadline 2 Dec 2026, 23:59 UTC. Network: QoreChain testnet (diana).

---

## 1. Problem [settled]

Packages, apps, files and firmware updates are trusted today because of classical signatures (RSA, ECDSA). After Q-Day those signatures can be forged, so a forger can produce an update that passes today's check. Kazashi gives the world a public, append-only memory that was closed before Q-Day. A forger can fake a signature, but cannot add their fake to a record dated before Q-Day.

## 2. Roles [settled unless marked]

| Role | Job |
|---|---|
| **Vendor** | Builds software and signs releases with an ML-DSA-87 key. |
| **Observer** | Records releases from vendors that have not adopted Kazashi (npm, Pixel builds). It checks today's classical signature, then posts an observed entry signed with its own ML-DSA-87 key. |
| **Witness** | A bonded party that cosigns each checkpoint. Signing two different checkpoints with the same size loses its bond. |
| **Watcher** (the track's "watchtower") | Anyone who re-reads the log, checks it and reports provable lies to the contract. One honest watcher is enough (1-of-N). |
| **Funder** | Adds QOR to the Q-Day pot. |
| **Breaker** | Breaks a lock and claims its prize. |
| **Switch holder** | One of several people who can trigger the sunset by hand, as a backup. |
| **Device** | Anything that runs the checker before it installs: CLI, updater library, browser or tiny chip. |

Observer trust **[open]**. The proposal: anyone can run an observer, and each device picks its own trust list. A device accepts an observed artifact only if at least 2 observers from different operators recorded the same digest before the sunset.

## 3. Trust levels [settled]

- **L2:** a vendor-native release signed by the vendor's ML-DSA-87 key.
- **L1:** an observed entry, recorded by observers without the vendor's involvement.
- **L0:** not in the log.

## 4. Components [settled]

One Rust core, three build targets:

```
crates/
  kazashi-core   # no_std: formats, Merkle, ML-DSA-87 verify, checker rules
  kazashi-cli    # std: release, observe, watch, witness, check, revoke, handover, embargo, switch
  kazashi-wasm   # browser build of core, used by the website (simulated device, check box)
contracts/       # Solidity on QoreChain EVM: KazashiSwitch, WitnessBond
web/             # Landing, Q-Day simulation, Logs, Watchers, Console
```

- The no_std checker runs in QEMU (an emulated tiny chip) on a PC. It is shown as a terminal clip in the video.
- Android is demo only:
  - L2 runs on a simulated phone in the browser;
  - L1 uses Google's published Pixel Binary Transparency data.
  - Android system updates can be **detected** but not **blocked**.

## 5. Cryptography [settled]

- Signatures: **ML-DSA-87** (FIPS 204). It is the only ML-DSA parameter set registered on QoreChain (algorithm id 1, signature 4,627 B, public key 2,592 B).
- KEM: **ML-KEM-1024**, used for embargoed patches.
- Hash: SHA-256.
- Every signed object carries an **algorithm byte**, so LMS or other schemes can be added later. LMS is out of scope for now.

## 6. Data formats [v0 proposal]

All integers are big-endian. `lp(x)` means a u16 length followed by x.

### 6.1 Entry

```
entry = version:u8 (=1)
        kind:u8           # 0 release, 1 observed, 2 revoke, 3 key_handover, 4 sunset, 5 embargo_commit
        alg:u8            # 1 = ML-DSA-87
        issuer_key_id:[32]# SHA-256 of the signer's public key
        key_epoch:u32
        artifact:lp(utf8) # e.g. "npm:left-pad", "cryptonos-ota"
        version:lp(utf8)  # e.g. "14.2.1"
        version_seq:u64   # monotonic number used for anti-rollback
        min_version_seq:u64
        digest:[32]       # SHA-256 of the artifact bytes
        ext:lp(bytes)     # kind-specific, see below
```

Per-kind `ext` content:
- **observed:** source (lp), the classical signature algorithm (u8), the classical signature (lp), and the classical key ID (32 bytes).
- **revoke:** the target entry's leaf hash (32 bytes) and a reason code (u8).
- **key_handover:** the old classical public key (lp), the old key's signature over the new key (lp), and the new ML-DSA-87 public key (lp).
- **embargo_commit:** SHA-256 of the ML-KEM ciphertext (32 bytes), plus the list of recipient key IDs. The plaintext digest is revealed later in a release entry.
- **sunset:** the trigger (u8: 0 = Proof of Break, 1 = manual) and a reference to the claim transaction (32 bytes).

Entries are **not signed one by one**. They are signed as a pack (§6.2).

### 6.2 Release pack (Sigpack) [settled idea, v0 layout]

```
pack = magic "KZPK" | version:u8 | alg:u8 | signer_key_id:[32] | count:u16 (≤ 985)
       | entries (each lp) | merkle_root:[32] | sig:[4627]
sig  = ML-DSA-87 over ("kazashi/pack/v1" | rollup_id | merkle_root | count)
```

- The Merkle tree follows **RFC 6962**: a leaf hash is `SHA-256(0x00 | entry)` and a node hash is `SHA-256(0x01 | L | R)`.
- One signature covers up to about 985 entries, which comes to about 137 B per entry with full data on chain, against 4,755 B unbatched.
- A pack must fit one `MsgPostRollupData`, which allows up to 128 KiB.

### 6.3 Global log and checkpoint

- Every entry from every accepted pack is appended to one global RFC 6962 tree, in chain order.
- **The time of an entry is its position in QoreChain's chain**, never a field inside the entry.
- The checkpoint is a C2SP `tlog-checkpoint` note:
  ```
  kazashi.qorechain/diana
  <tree size>
  <base64 root hash>
  ```
- The rollup's own inbox accumulator (RDK) links each checkpoint to chain data.

### 6.4 Cosignature [settled: C2SP layout with ML-DSA-87]

- The layout follows C2SP `tlog-cosignature` v1.1.0. The **one deviation** is that it uses ML-DSA-87 instead of ML-DSA-44, because ML-DSA-44 isn't registered on chain. The deviation is documented in the repo.
- The cosignature signs the cosigner name, a timestamp, the log origin, the tree size and the root.

## 7. Checker rules [settled]

The device runs these checks in order. The first failure refuses the install and returns its reason code.

| # | Check | Reason code |
|---|---|---|
| 1 | The artifact's SHA-256 equals the entry's digest | `DIGEST_MISMATCH` |
| 2 | The pack signature is valid ML-DSA-87 from a trusted vendor or observer key | `BAD_SIGNATURE` |
| 3 | The Merkle inclusion proof places the entry in the checkpoint | `NOT_IN_LOG` |
| 4 | The checkpoint carries at least k valid witness cosignatures (k-of-n, demo 2-of-3) | `NOT_COSIGNED` |
| 5 | The checkpoint is no older than the device's stored checkpoint, and extends it | `STALE_OR_FORKED` |
| 6 | The entry has settled for at least T (demo: the RDK challenge window, 3,600 s) | `NOT_SETTLED` |
| 7 | No revoke entry targets this entry or its key epoch | `REVOKED` |
| 8 | `version_seq` ≥ the device's stored minimum, and ≥ the entry's `min_version_seq` | `ROLLBACK` |
| 9 | After a sunset entry: an L1 or classical-only artifact must have been recorded **before** the sunset, by at least 2 trusted observers from different operators | `CLASSICAL_AFTER_SUNSET` |

Rule 6 means the device checks inclusion itself. It never relies on the RDK settlement receipt alone, because the RDK calls a receipt "a claim, not evidence".

## 8. Q-Day switch [settled]

### 8.1 Proof of Break (automatic trigger)

- The **lock** is a secp256k1 public key derived so that nobody knows its private key: `x = SHA-256("kazashi/lock/v1/" | rung)`, incremented until the point lies on the curve. Its address is computed the standard way.
- The breaker submits `claim(rung, payout, v, r, s)`. The contract **computes the digest itself**, as EIP-712 over (chainid, contract, rung, payout). It then requires that `ecrecover` returns a non-zero address equal to the lock's address. This prevents forged digests and mempool copying.
- A successful claim on the full-strength rung pays the pot to the payout address and posts the **sunset** entry.
- **Lock ladder** (smaller rungs as a progress meter, with swarm or browser compute): stretch goal.

### 8.2 Manual trigger

The sunset can also be triggered by k-of-n switch holders, with their ML-DSA-87 signatures checked on chain by `pqcVerify`.

### 8.3 Pot

- `fund()`: anyone can add QOR.
- `requestWithdraw()`, then `withdraw()` after **7 days**. The delay stops a funder from pulling out when they see a claim coming.
- After the sunset, the pot is paid out and withdrawals close.

## 9. Witness bond and slashing [settled: lite]

- `bond()`: a witness locks its bond (demo: 500 QOR).
- `unbond()`: the bond is released after a delay, so a witness cannot dodge a pending slash.
- `slashEquivocation(cpA, sigA, cpB, sigB)`: anyone can submit two checkpoints with the **same size and different roots**, both validly cosigned by the same witness (checked with `pqcVerify`). The witness loses its whole bond: **50% to the reporter, 50% to the Q-Day pot.**
- **Full Proof of Vigilance** (trap entries, rewards weighted by stake): upgrade if time allows.

## 10. Watcher [settled]

`kazashi watch` runs unattended on any machine. It needs no stake.

1. Follow QoreChain blocks over a public RPC and pull Kazashi posts.
2. Rebuild the tree and check every pack signature, revocation and version sequence.
3. Check that every new checkpoint extends the previous one, and that no witness signed two different checkpoints of the same size. If one did, call `slashEquivocation`.
4. Vendor mode: compare entries against the vendor's CI build list and raise an alarm on any unknown entry. Only the vendor can know this, so it pays no bounty.
5. Observe mode: run the observer job (§2).

## 11. Vendor tools [settled]

| Command | What it does |
|---|---|
| `kazashi release` | Hash the build, sign the pack with ML-DSA-87, post it |
| `kazashi revoke` | Post a revoke entry signed by the offline root key. **[open]** Is revocation final? Proposal: yes; re-release under a new version_seq. |
| `kazashi handover` | Key handover: the old classical key and the new ML-DSA-87 key vouch for each other, and the pair is logged before Q-Day |
| `kazashi embargo` | Encrypt a fix with ML-KEM-1024 to registered device makers, and post its commitment |
| `kazashi check <file>` | Run the §7 checker |
| `kazashi switch status` | Show the pot, the rungs and whether a sunset has been posted |

## 12. Protocol Builders requirements → feature [settled]

| Requirement | Feature |
|---|---|
| ML-DSA-signed batches | Release packs (§6.2) |
| Withdrawal | Pot withdrawal (§8.3) and witness unbonding (§9) |
| Verified settlement receipt | The device checks inclusion, cosignatures and settle time itself (§7, rules 3–6). The Console shows the receipt. |
| Watchtower | `kazashi watch` (§10) |
| ML-KEM data protection | Embargoed patch (§11) |
| Threat model | `THREAT_MODEL.md`, with each threat reproduced as an attack in the Q-Day simulation |

All of these must be shown with **real diana transactions**. Their hashes are listed in `PROOF.md`.

## 13. Website [partly settled]

- **Pages:** Landing (tagline, check box, three use-case cards), Q-Day simulation (with a simulated device), Logs, Watchers, Console.
- **Layout:** choose A, B or C from `prototypes/crypton-ui-flow.prototype.html`. **[open]**

## 14. Out of scope for v1

- Attestors (rebuilding packages from source): roadmap.
- LMS signatures.
- Web bundles.
- Blocking Android system updates.
- Full Proof of Vigilance (an upgrade if time allows).
- Agent or compute arena (stretch).
- Paying observers.

## 15. Verify on day one

- Whether `pqcVerify` accepts ML-DSA-87, and its gas cost (2,000 is from our notes, not a primary source).
- Whether `ecrecover` is available on diana's EVM, and what it costs.
- Whether a qledger-v1 rollup accepts posted data that isn't transactions.
- Whether the EVM can read rollup state. The design doesn't need it, because evidence travels in calldata.
- Whether QoreChain's validator keys are classical. This matters for the "a record nobody can rewrite" claim; OpenTimestamps is the backup anchor.
- Whether the RustCrypto `ml-dsa` and `ml-kem` crates build under no_std.
