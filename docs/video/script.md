# Kazashi: demo video script

**Runtime:** 2:53, against a 3:00 limit.

**Rules this cut follows:**
- Every frame is either a live terminal on QoreChain testnet (diana) or the live website.
- There are no slides and no title cards.
- Words on screen are burned-in captions only:
  - narration at the bottom (`captions.srt`);
  - a short label at the top right (`labels.srt`).

## Style

- **Voice:** calm, unhurried, plain English.
  - Short sentences, one idea each.
  - No hype words: no "revolutionary", "seamless" or "leverage".
  - Let the pauses breathe: about 2.2 words per second, with half a second of silence between lines.
- **Picture:** dark background `#0B0B0D`, off-white text, Geist Mono.
  - One thing on screen at a time.
  - No zooms, no transitions, only hard cuts.
  - The terminal has no window bar.
  - The prompt is a dim `$`.
- **Music:** none, or a very quiet low drone at about -30 LUFS.
  - The terminal typing sound is off. VHS records no audio.
- **Honesty:** say only what is built.
  - The browser fingerprints files locally. The verdicts it shows come from the Rust checker. Never say the browser runs the checker.
  - No Q-Day bounty has been paid. The pot "would pay".
  - Our fraud proof went in the same transaction as our wrong batch.
  - Leave out the witness-slashing drill. Its checkpoints were synthetic.

## Clips

| Clip | Source | Length |
|---|---|---|
| 01-cold-open | `tapes/01-cold-open.tape` | 16 s |
| 02-web-intro | screen recording: landing page, then the explorer's log | 26 s |
| 03-device-checks | `tapes/03-device-checks.tape` | 36 s |
| 04-web-check | screen recording: the explorer's file check | 16 s |
| 05-receipt | `tapes/05-receipt.tape` | 14 s |
| 06-fraud-drill | `tapes/06-fraud-drill.tape` | 24 s |
| 07-qday-switch | `tapes/07-qday-switch.tape` | 16 s |
| 08-withdrawal | `tapes/08-withdrawal.tape` | 12 s |
| 09-web-close | screen recording: landing page | 13 s |
| **Total** | | **173 s = 2:53** |

## Shot list

Timecodes are for the finished video. Narration cue times are in `captions.srt`, and label times are in `labels.srt`.

| # | Timecode | Dur | Visual | Command / URL on screen | Narration | On-screen caption (label) |
|---|---|---|---|---|---|---|
| 1 | 0:00–0:10 | 10 s | Empty dark terminal. A command types slowly and prints one line: the package's own description. | `cat demo/left-pad-1.3.1-forged.tgz` → `left-pad 1.3.1, forged with a broken ECDSA key after Q-Day` | "One day, a quantum computer will forge the signatures that protect software updates. … A forged update will look exactly like a real one." | After Q-Day, classical signatures can be forged |
| 2 | 0:10–0:16 | 6 s | Same terminal. The check runs and is refused. Hold. | `kazashi check demo/left-pad-1.3.1-forged.tgz` → `REFUSED …: CLASSICAL_AFTER_SUNSET` | "Unless your device can ask what was real before that day." | REFUSED · CLASSICAL_AFTER_SUNSET |
| 3 | 0:16–0:30 | 14 s | Live landing page, hero section and ASCII lattice. Still for 8 s, then one slow scroll. | https://kazashi.vercel.app | "This is Kazashi. A public log of software fingerprints, on a QoreChain rollup. … Devices install only what everyone can see in the log. … Everything you'll see is live on testnet." | kazashi-1 · a QoreChain rollup · testnet diana |
| 4 | 0:30–0:42 | 12 s | Explorer page, log section: the list of packs with their tx hashes. The cursor rests on one release pack. | https://kazashi.vercel.app, explorer page → log | "Vendors sign a whole pack of releases with one ML-DSA-87 signature. … Witnesses cosign the log. Two of three. … Each pack is posted on chain." | One 4,627 B ML-DSA-87 signature per pack · 2-entry pack 4,921 B · 2-of-3 witnesses |
| 5a | 0:42–0:46 | 4 s | Fresh terminal: one device, empty state. | (prompt only) | "A device checks six files, in order." | One device · six files · in order |
| 5b | 0:46–0:51 | 5 s | Verdict line appears. | `kazashi check demo/kazashios-ota-1.1.bin` → `ACCEPTED … as L2: kazashios-ota 1.1 (seq 2), log #2 …, tx 0496E6BB…` | "The signed update: accepted, at Level 2." | ACCEPTED · Level 2 · vendor-signed |
| 5c | 0:51–0:56 | 5 s | Next line. | `kazashi check demo/kazashios-ota-1.0.bin` → `REFUSED …: REVOKED` | "The old version: refused. The vendor revoked it." | REFUSED · REVOKED on chain |
| 5d | 0:56–1:02 | 6 s | Next line. | `kazashi check demo/kazashios-ota-1.1-tampered.bin` → `REFUSED …: NOT_IN_LOG (Level 0: …)` | "The same update with a backdoor: refused. It is not in the log." | REFUSED · NOT_IN_LOG |
| 5e | 1:02–1:09 | 7 s | Next line. | `kazashi check demo/left-pad-1.3.0.tgz` → `ACCEPTED … as L1: npm:left-pad 1.3.0 …` | "A classic npm package: accepted at Level 1. Two observers saw it before the sunset." | ACCEPTED · Level 1 · two observers, before the sunset |
| 5f | 1:09–1:13 | 4 s | Next line. | `kazashi check demo/left-pad-1.3.1-forged.tgz` → `REFUSED …: CLASSICAL_AFTER_SUNSET` | "A forged version, first seen after the sunset: refused." | REFUSED · CLASSICAL_AFTER_SUNSET |
| 5g | 1:13–1:18 | 5 s | Last line. Hold on all six verdicts stacked. | `kazashi check demo/fix-1.2.bin` → `ACCEPTED … as L2: kazashios-ota 1.2 (seq 3) …` | "And the embargoed fix, sealed with ML-KEM until release: accepted." | ACCEPTED · Level 2 · embargoed fix, ML-KEM-1024 |
| 6 | 1:18–1:34 | 16 s | Explorer page, file check. Drag `demo/kazashios-ota-1.1.bin` onto the drop zone: its glyph draws and matches the log entry's glyph. Then drop `demo/kazashios-ota-1.1-tampered.bin`: a different glyph and "not in the log". | https://kazashi.vercel.app, explorer page → file check | "Anyone can check a file on the explorer. … It is fingerprinted in your browser, and never uploaded. … The real update's glyph matches its log entry. … The tampered one matches nothing." | Fingerprinted in the browser · never uploaded |
| 7 | 1:34–1:48 | 14 s | Terminal. The receipt prints as JSON and ends with six `true`s. | `node chain/rollup.mjs receipt 2` → `"valid": true, "mode": "chain"`, then rollupLayerBinding, batchStateRoot, anchorOnChain, creatorAuthority, pqcSignature, chainBinding, each `true` | "Batches settle on QoreChain. … This receipt for batch 2 is checked against live chain state. … Six checks. All pass." | RDK settlement receipt · 6 of 6 checks · valid: true |
| 8 | 1:48–2:12 | 24 s | Terminal: three batches, each "OK, roots match re-execution". Then three on-chain lookups. | `node chain/rollup.mjs watchtower` · `tx $WRONG_BATCH` (height 11165901) · `fraud $THEIR_CHALLENGE` (height 11165902, challenger `qor1v5np…`, slashed) · `fraud $OUR_FRAUD_PROOF` (height 11165958, challenger `qor1kt6f…` = us) | "Our watchtower re-executes every batch from the chain's own data. … To test it, we posted a batch with a wrong state root. … An independent watchtower caught it in the next block. Our bond was slashed. … Then we posted it again, with our watchtower's 4,930-byte fraud proof. The chain upheld it." | Watchtower: re-execute every batch from chain data → Wrong batch in block 11165901 · challenged in 11165902 → Our fraud proof: 4,930 B · upheld |
| 9 | 2:12–2:28 | 16 s | Terminal. The contract status shows the pot and `sunset: false`. Then the fake claim is refused. | `node chain/switch.mjs status` → `pot: '6.0', sunset: false` · `node chain/switch.mjs claim-test` → `claim without breaking secp256k1 refused: execution reverted: "not a break"` | "A switch contract holds a bounty for a key nobody holds. … A real claim would pay it, and flip the sunset. … An ordinary key is refused. Not a break." | KazashiSwitch · QoreChain EVM · sunset: false → Claim with an ordinary key → reverted: not a break |
| 10 | 2:28–2:40 | 12 s | Terminal: two on-chain lookups. | `tx $WITHDRAW` → `height 11164648 code 0 included` · `tx $WITHDRAW_AGAIN` → `height 11164652 code 28 refused: withdrawal already executed` | "This withdrawal was paid after the one-hour challenge window. … Sent again, it was refused." | Withdrawal paid · repeat refused: already executed |
| 11 | 2:40–2:53 | 13 s | Live landing page hero, with the address bar visible. Hold still. Last 3 s silent. | https://kazashi.vercel.app | "Kazashi remembers what software was real before Q-Day. … So your devices can still tell, after it." | kazashi.vercel.app · github.com/psycocodes/kazashi |

**Notes for the voice read.** "…" marks a half-second pause.
- Say "ML-DSA eighty-seven".
- Say "ML-KEM" as "em-el-kem".
- Say "4,930-byte" as "four thousand nine hundred thirty byte".
- Say "Q-Day" as "queue day".

## What each beat proves

Each beat, with its evidence in PROOF.md or the README:
- **Shots 1–2 and 5:** `kazashi check` runs the 9-rule checker against the log posted to `kazashi-1`.
  - Verdicts as in the README's "Live demo results".
  - Tx hashes: PROOF.md §2.
  - Each tape copies `.kazashi/` into a scratch `KAZASHI_HOME`, so the device starts fresh and the repo is not touched.
- **Shot 7:** the RDK settlement receipt for batch 2, 6 of 6 checks: [`chain/receipt-2.json`](../../chain/receipt-2.json), README requirements table.
- **Shot 8:** PROOF.md §3.
  - Bad batch `51284906…` in block 11165901.
  - The independent watchtower's challenge `F755624D…` in block 11165902.
  - Our 4,930 B fraud proof `99A3189B…`, upheld with challenger `qor1kt6ftg3t…`.
  - `watchtower` here runs without `--challenge`, so it is read-only.
- **Shot 9:** PROOF.md §4.
  - `claim-test` is an `eth_call` (staticCall), so no transaction is sent.
  - It needs no real key: the tape generates a throwaway one.
- **Shot 10:** PROOF.md §1.
  - Withdrawal `B9B8C141…` was paid.
  - The repeat `CAA492CD…` was refused with code 28.
- **Not claimed** (README roadmap):
  - in-browser WASM checker;
  - QEMU no_std clip;
  - observer automation;
  - LMS signatures;
  - rebuild attestors.
