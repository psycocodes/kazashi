# AI usage

Kazashi was built with AI coding agents (Anthropic's Claude, through Claude Code and T3 Code), directed and reviewed by the author.

**What the agents did**
- Wrote most of the code: the Rust core and CLI (`crates/`), the chain scripts (`chain/`), the Solidity switch contract, the integrations (`integrations/`) and the Next.js site (`web/`).
- Drafted the docs: README, SPEC, THREAT_MODEL, WHITEPAPER and the demo-video plan.
- Ran the testnet flow: posted packs, ran batches, the fraud drill and the withdrawal through `scripts/qtx.sh`, each transaction approved in the session.

**What the author did**
- Chose the idea, the design and the scope; made every product decision (trust levels, Q-Day switch, which claims to make).
- Reviewed the work, approved every on-chain action and every push, and handled keys (never written to the repo).

**How the output was checked**
- `cargo test`: 15 tests, one attack test per checker refusal code.
- Every claim about the chain is backed by a real `qorechain-diana` transaction listed in `PROOF.md`.
- The site and the device checks were checked against the live testnet log.
