# Kazashi threat model

**What we protect:** the decision a device makes before it installs an artifact (firmware image, OS update, package).

**The adversary:**
- From Q-Day on, it can forge any classical signature (RSA, ECDSA).
- It may steal one vendor or witness key.
- It may control the network path to a device.
- It cannot forge ML-DSA-87.
- It cannot rewrite QoreChain history that a device or watcher has already seen.

Each row below names a test in `crates/kazashi-core/src/tests.rs`, run with `cargo test`, that reproduces the attack against the real checker. The reason code is what the device returns.

| # | Threat | Defence | Reason code | Test |
|---|---|---|---|---|
| T1 | A backdoored image is shipped under a real release's name | The device hashes the bytes it is about to install | `DIGEST_MISMATCH` | `digest_mismatch_tampered_image` |
| T2 | After Q-Day, a forger signs an update with a broken classical key, or flips signature bits | Packs carry ML-DSA-87 signatures from keys the device trusts | `BAD_SIGNATURE` | `bad_signature_forged_pack` |
| T3 | Split view: a validly signed pack is shown to one device and never published | The device requires a Merkle inclusion proof in a checkpoint | `NOT_IN_LOG` | `not_in_log_split_view` |
| T4 | The log operator makes up a checkpoint | k-of-n witness cosignatures (demo 2-of-3); duplicate signatures from one witness count once | `NOT_COSIGNED` | `not_cosigned_one_witness_or_duplicates` |
| T5 | A device is rolled back to an old tree, or shown a fork | The new checkpoint must extend the stored one (RFC 9162 consistency proof) | `STALE_OR_FORKED` | `stale_or_forked_checkpoint` |
| T6 | A stolen key posts a release and devices install it before anyone notices | Entries must sit for one challenge window (3,600 s) so watchers can react | `NOT_SETTLED` | `not_settled_inside_challenge_window` |
| T7 | A leaked key keeps working after the vendor finds out | Revoke one entry, or a whole key epoch (reason 1) | `REVOKED` | `revoked_entry_and_key_epoch` |
| T8 | Downgrade to an old, vulnerable version that is still validly signed | Device minimum version plus the entry's `min_version_seq` | `ROLLBACK` | `rollback_to_old_vulnerable_version` |
| T9 | After Q-Day, a classically signed package is forged and observed for the first time | After the sunset, Level 1 needs 2 observers from different operators recorded **before** the sunset | `CLASSICAL_AFTER_SUNSET` | `classical_after_sunset` |
| T10 | A witness signs two different trees of the same size (equivocation) | The watcher compares every cosigned checkpoint and alarms | watcher `Equivocation` | `watcher_catches_equivocation_and_unknown_release` |
| T11 | A stolen vendor key signs a release the vendor never built | Vendor-mode watcher compares the log against the CI build list | watcher `UnknownRelease` | same test |
| T12 | The rollup submitter posts a batch with a wrong state root (for example, to steal deposits) | The watchtower re-executes the batch from inbox data on chain and files a fraud proof; the submitter's bond is slashed | rollup `challenge-batch` | live: caught once by an independent testnet watchtower, once by ours; see `PROOF.md` §3 |
| T13 | A withdrawal is replayed | The chain pays each withdrawal leaf once | chain refusal (`withdrawal already executed`) | live, see `PROOF.md` §1 |
| T15 | Someone claims the Q-Day bounty without breaking secp256k1, or copies a pending claim from the mempool | The lock's x coordinate is a hash output, re-derived on chain, so nobody holds its key. The digest is computed in the contract and bound to the payout address. | `not a break` revert | live, see `PROOF.md` §4 |
| T16 | A witness equivocates and keeps its bond, or unbonds before it can be slashed | `slashEquivocation` checks both ML-DSA-87 cosignatures with `pqcVerify`. Unbonding waits for a delay. | slashed on chain | live drill (demo account as witness and reporter, synthetic checkpoints), see `PROOF.md` §4 |
| T14 | An embargoed fix leaks, or the vendor quietly ships a different fix | Only holders of the ML-KEM-1024 key can open it, AEAD rejects tampering, and the sealed blob's hash is committed in the log before release | open fails, or "commitment in log: NO" | `mlkem1024_seal_open` |

## Failure cases

- **Key leak (vendor).** Post a revoke with reason 1 for the leaked epoch, then rotate. Everything signed in that epoch is refused (T7). The settle window (T6) gives watchers an hour to catch a malicious release first.
- **Key leak (witness).**
  - One witness alone cannot pass the k-of-n check.
  - If it equivocates, the watcher alarms (T10).
  - Its bond is slashed on chain (T16).
- **Failed call.**
  - Every chain call goes through `scripts/qtx.sh`, which waits for inclusion and fails on any non-zero code.
  - The CLI records a pack in the log only after the chain's posted-data commitment equals the pack's SHA-256.
  - `kazashi watch --chain` re-checks every pack against the chain.
- **Wrong batch.** See T12. Rejecting a batch also rejects every batch built on it, and the inbox rolls back. Packs are re-consumed by the next honest batch.
- **Lost device state.** A device with no stored checkpoint accepts any well-cosigned tree. Rule 5 protects only devices that have seen a tree before.

## Trust assumptions and known gaps

- The device trusts its own policy: vendor, observer, witness and switch keys. Shipping that policy safely is out of scope.
- Rules 7 and 9 need facts derived from reading the whole log (revocations, the sunset, observations). The CLI reads the whole log. A small device would need those facts proven to it; that is roadmap.
- Entry time is the QoreChain block time of the post. QoreChain validators sign blocks with Ed25519 (classical). A Q-Day attacker that also controls validators could try to rewrite history that **nobody has seen**. Witnesses' ML-DSA-87 cosignatures over checkpoints are the post-quantum anchor for history they have seen.
- The sunset **log entry** is posted by a trusted switch key after the contract's sunset (either trigger), and it references the contract transaction. Devices trust that key; a device cannot read the EVM itself.
- Proof of Break needs the claim's secp256k1 signature to be made on a classical key with no post-quantum record. The lock is such a key by construction.
- The browser page hashes files locally and shows verdicts computed by the Rust checker at export time. It does not run the checker in the browser.
