# AI usage

Kazashi was built by one person working with AI coding agents. This file says what the AI did, what the human did, and how the work was checked.

## Tools

- **Claude Code** (Anthropic), running Claude Opus 5.5, in a T3 Code workspace. One main agent built most of the system; separate agents were started for parallel tasks.
- No AI model runs inside Kazashi itself. The protocol, CLI, contracts and website are ordinary deterministic code.

## What the human did

- Chose the problem and the idea after an ideation phase (post-quantum release transparency, Protocol Builders track).
- Made and confirmed the design decisions recorded before the build: ML-DSA-87 everywhere, Sigpack batching, three trust levels, the Q-Day switch with Proof of Break, witness bonds, the watchtower, and the mapping to the track requirements.
- Obtained the testnet stake, registered the post-quantum keys, and approved every outward action: creating the rollup, deploying contracts, making the repository public, deploying the website.
- Directed the website's look and the scope cuts, installed QEMU, and recorded the demo video.

## What the AI did

- **Code:** wrote most of `crates/` (formats, Merkle proofs, the 9-rule checker, the CLI, the Cortex-M firmware), `chain/` (rollup driver, watchtower, switch client), `contracts/KazashiSwitch.sol`, `integrations/` and `web/`.
- **Chain work:** ran the testnet transactions listed in `PROOF.md` through `scripts/qtx.sh`, with the human's approval of the plan.
- **Docs:** drafted the README, `THREAT_MODEL.md`, the docs pages and the video script from the design notes.
- **Parallel agents:**
  - one built the QEMU firmware proof (`crates/kazashi-mcu`);
  - one wrote the demo-video package and later worked on the website and integrations;
  - one researched design references.

## How the work was checked

- **Tests:** `cargo test` runs 15 tests, including one attack per checker refusal code. The agents ran it after every core change.
- **Chain:** every claim in the README is backed by a live testnet transaction in `PROOF.md`. Claims that could not be backed were labelled roadmap, and one overclaim found in review was corrected (`kazashi observe` records a classical signature; it does not verify it).
- **Fresh machine:** `kazashi init` was run from scratch against the live site and chain, and produced the same verdicts as the original run.
- **Firmware:** `scripts/qemu.sh` was run on the human's machine with the human-installed QEMU.
- **Website:** pages were checked in a headless browser at desktop and phone widths before deploying.

## Known limits of AI-written parts

- The apt and Homebrew integrations were written and syntax-checked, but not run on a real Ubuntu machine or Mac.
- The witnesses are three keys held by one operator. Fees and bonds are design answers in the docs, not simulated economics.
