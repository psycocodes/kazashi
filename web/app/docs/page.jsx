import { Bar, Footer } from "../chrome";

// chrome.jsx is a client module, so its exports reach this server page only as references; keep the URL here.
const REPO = "https://github.com/psycocodes/kazashi";
import Dither from "../dither";

export const metadata = { title: "Docs" };

const TOC = [
  ["what", "What Kazashi is"],
  ["start", "Quickstart"],
  ["cli", "CLI reference"],
  ["vendors", "For vendors"],
  ["devices", "For device makers"],
  ["observers", "For registries and observers"],
  ["watchers", "For witnesses and watchers"],
  ["compression", "Sigpack compression"],
  ["qday", "The Q-Day switch and bounties"],
  ["adoption", "Adoption"],
  ["decisions", "Design decisions"],
  ["limits", "What is not built yet"],
];

function Code({ children }) {
  return <pre className="code"><code>{children}</code></pre>;
}

const CLI = [
  ["init [--site URL]", "First run: fetch the trust policy and witness checkpoints, then rebuild the log from QoreChain."],
  ["sync [--feed URL|file]", "Rebuild the log from QoreChain and merge witness-signed checkpoints."],
  ["keygen <name> [--kem] [--ecdsa]", "Make an ML-DSA-87 key (plus an ML-KEM-1024 or secp256k1 key) under keys/."],
  ["trust <vendor|observer|witness|switch> <name>", "Add a public key to this device's trust policy."],
  ["release --key K ART VER SEQ FILE …", "Sign one release pack (any number of entries) and post it to the rollup."],
  ["observe --key K --source S ART VER FILE", "Record a release from a vendor that doesn't use Kazashi yet (Level 1)."],
  ["revoke --key K <leaf> [--reason 1]", "Revoke one entry, or its whole key epoch with reason 1 (key leaked)."],
  ["handover --key K --classical C", "The old classical key and the new ML-DSA-87 key vouch for each other."],
  ["embargo-seal --key K --to MAKER ART IN OUT", "Seal a fix with ML-KEM-1024 to a device maker and log its fingerprint."],
  ["embargo-open --key MAKER IN OUT", "Open a sealed fix and confirm its commitment is in the log."],
  ["cosign --key W", "Witness: re-check the log, then sign the current checkpoint."],
  ["check <file> [--dry]", "Device: run the nine checks; exit code 0 means install."],
  ["watch [--chain] [--ci builds.txt]", "Watcher: re-verify everything; --chain compares with QoreChain; --ci flags releases you never built."],
  ["sunset --key S --tx <hash>", "Post the sunset entry that points at the switch contract's transaction."],
  ["export-web [files…]", "Write the explorer's data file."],
];

export default function Docs() {
  return (
    <>
      <Bar />
      <main id="top">
        <section className="page-head">
          <div className="art"><Dither kind="flow" px={3} /></div>
          <div className="wrap">
            <p className="kicker">Docs</p>
            <h1>Use Kazashi in your release pipeline and on your devices.</h1>
            <p>Everything here runs today against QoreChain testnet. Commands assume you cloned the repository and built the CLI.</p>
          </div>
        </section>

        <div className="wrap docs">
          <nav className="toc" aria-label="On this page">
            {TOC.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>

          <article className="prose">
            <h2 id="what">What Kazashi is</h2>
            <p>
              Kazashi is a public, append-only record of software releases. Each record says “this exact file, with this SHA-256, is version X of
              product Y, released by vendor Z”. Records are signed with ML-DSA-87, a post-quantum signature, and stored on the <code>kazashi-1</code> rollup
              on QoreChain. A device installs a file only if it finds the file in that record and the record passes nine checks.
            </p>
            <p>
              Why it matters: after Q-Day, the classical signatures on today's updates can be forged. A forger can fake a signature, but cannot add a
              fake to a record that was written and witnessed before Q-Day.
            </p>
            <ul>
              <li><b>Level 2</b>: the vendor signs with ML-DSA-87 itself. Strongest; works forever.</li>
              <li><b>Level 1</b>: independent observers recorded a classically signed release. Trusted after Q-Day only if two observers from different operators recorded it before the switch.</li>
              <li><b>Level 0</b>: not in the log. Refused.</li>
            </ul>

            <h2 id="start">Quickstart</h2>
            <h3>1. Build the tools (2 minutes)</h3>
            <Code>{`git clone ${REPO}
cd kazashi
cargo build --release          # Rust 1.85+; binary at target/release/kazashi
cargo test --release           # 15 tests, one attack per refusal reason
(cd chain && npm ci)           # only needed to post to QoreChain`}</Code>
            <h3>2. Try the whole flow locally, no chain (1 minute)</h3>
            <Code>{`scripts/demo.sh --offline     # keys, release pack, observers, embargo, witnesses, watcher, checks`}</Code>
            <h3>3. Check a file against the live testnet log</h3>
            <Code>{`./target/release/kazashi init                    # trust policy + witness checkpoints, then rebuild the log from QoreChain
#   synced from QoreChain: 10 packs, 11 entries; 3 witness checkpoints match the chain
./target/release/kazashi check demo/kazashios-ota-1.1.bin
#   ACCEPTED demo/kazashios-ota-1.1.bin as L2: kazashios-ota 1.1 (seq 2), log #2 in tree 11, tx 0496E6BB…
./target/release/kazashi check demo/kazashios-ota-1.0.bin
#   REFUSED demo/kazashios-ota-1.0.bin: REVOKED`}</Code>
            <p>
              <code>init</code> downloads two things from this site: the trust policy (which vendor, observer, witness and switch keys to trust) and the
              witnesses' signed checkpoints. Everything else comes from QoreChain: every release pack is read back from the rollup and checked against
              the chain's own inbox commitments, and a checkpoint is kept only if it matches the log rebuilt from the chain. Run <code>kazashi sync</code> to
              refresh. In production, ship the trust policy with the device instead of downloading it.
            </p>
            <h3>4. Publish your own releases on testnet</h3>
            <p>You need <code>qorechaind</code> v3.2.10, a funded testnet account, and an ML-DSA-87 key registered for it (<code>qorechaind tx pqc gen-key</code>, then <code>register-key-v2 dilithium5 … hybrid</code>). Every transaction is hybrid-signed by <code>scripts/qtx.sh</code>.</p>
            <Code>{`export KAZASHI_FROM=<your key name> KAZASHI_PQC=<your pqc key name> KAZASHI_REPO=$PWD
kazashi keygen acme && kazashi trust vendor acme
kazashi release --key acme my-firmware 2.4.0 7 out/firmware.bin    # posts one pack to kazashi-1`}</Code>

            <h2 id="cli">CLI reference</h2>
            <p>State lives in <code>$KAZASHI_HOME</code> (default <code>./.kazashi</code>): <code>keys/</code>, <code>policy.json</code>, <code>log.json</code>, <code>device.json</code>. Add <code>--offline</code> to any command to skip QoreChain.</p>
            <div className="tablecard"><table><thead><tr><th>Command</th><th>What it does</th></tr></thead><tbody>
              {CLI.map(([c, d]) => <tr key={c}><td className="mono">kazashi {c}</td><td className="muted">{d}</td></tr>)}
            </tbody></table></div>

            <h2 id="vendors">For vendors: sign every build in CI</h2>
            <p>Add one step after your build. Batch every artifact of a release into one pack: one signature, one transaction.</p>
            <Code>{`# .github/workflows/release.yml (example; the runner also needs qorechaind and the
# hybrid account keys from Quickstart step 4 to post the pack)
- name: Record release in Kazashi
  env:
    KAZASHI_HOME: \${{ runner.temp }}/kazashi
  run: |
    mkdir -p $KAZASHI_HOME/keys
    echo "\${{ secrets.KAZASHI_MLDSA_SEED }}" > $KAZASHI_HOME/keys/acme.mldsa   # 32-byte seed, hex
    kazashi release --key acme \\
      router-fw  \${{ github.ref_name }} \${{ github.run_number }} out/router.bin \\
      camera-fw  \${{ github.ref_name }} \${{ github.run_number }} out/camera.bin`}</Code>
            <ul>
              <li>Use a monotonic sequence number per product (<code>SEQ</code>); devices refuse anything lower than what they have installed.</li>
              <li>Keep the root key offline. If a CI key leaks, <code>kazashi revoke --reason 1</code> distrusts everything signed in that key epoch.</li>
              <li>Already sign with RSA or ECDSA? Run <code>kazashi handover</code> once so your old key vouches for the new one before Q-Day.</li>
              <li>Run <code>kazashi watch --ci builds.txt</code> on a schedule: it alarms on any release under your key that your CI never built.</li>
            </ul>

            <h2 id="devices">For device makers: check before you install</h2>
            <p>The checker is a pure function in the <code>kazashi-core</code> crate. It is <code>no_std</code> with <code>alloc</code>, so the same code runs in a CLI, an updater daemon or firmware.</p>
            <Code>{`use kazashi_core::checker::{check, Refusal, Level};

// evidence: the entry, its pack signature and Merkle proofs, the cosigned checkpoint
// policy:   the vendor, observer, witness and switch keys this device trusts
// state:    the last checkpoint and versions this device accepted
match check(&image, &evidence, &policy, &state, &facts, now) {
    Ok(Level::L2) | Ok(Level::L1) => install(&image),
    Err(reason) => refuse(reason),   // e.g. Refusal::ROLLBACK, Refusal::NOT_IN_LOG
}`}</Code>
            <div className="tablecard"><table><thead><tr><th>#</th><th>Check</th><th>Refusal</th></tr></thead><tbody>
              {[
                ["The file's SHA-256 equals the entry", "DIGEST_MISMATCH"],
                ["The pack is signed with ML-DSA-87 by a trusted key", "BAD_SIGNATURE"],
                ["A Merkle proof places the entry in the checkpoint", "NOT_IN_LOG"],
                ["Two of three witnesses cosigned the checkpoint", "NOT_COSIGNED"],
                ["The checkpoint extends the one the device saw last", "STALE_OR_FORKED"],
                ["The entry is at least one challenge window (1 h) old", "NOT_SETTLED"],
                ["Neither the entry nor its key epoch is revoked", "REVOKED"],
                ["The version is not lower than the installed one", "ROLLBACK"],
                ["After the sunset, Level 1 needs two observers from before it", "CLASSICAL_AFTER_SUNSET"],
              ].map(([c, r], i) => <tr key={r}><td className="mono muted">{i + 1}</td><td>{c}</td><td className="mono">{r}</td></tr>)}
            </tbody></table></div>

            <h3>Run it on a chip</h3>
            <p>The same checker, unchanged, runs bare-metal on a Cortex-M3 emulated in QEMU. One command builds the firmware and runs three cases:</p>
            <Code>{`./scripts/qemu.sh
kazashi-mcu: firmware 1.1 -> ACCEPTED L2   (~57049800 instructions)
kazashi-mcu: tampered -> REFUSED DIGEST_MISMATCH   (~2880 instructions)
kazashi-mcu: forged signature -> REFUSED BAD_SIGNATURE   (~18886360 instructions)
kazashi-mcu: peak heap 106244 B of 262144 B, peak stack 192724 B`}</Code>
            <p className="muted">About 50 KB of flash and 300 KB of RAM at peak, so STM32F7/H7 or nRF5340-class parts. Instruction counts come from QEMU's -icount mode, not hardware cycles. Needs <code>qemu-system-arm</code>; the script installs its own Rust toolchain under ~/.local/share/kazashi-mcu.</p>

            <h2 id="observers">For registries and observers: protect what ships today</h2>
            <p>
              Most vendors won't adopt anything before Q-Day. Observers close that gap: they record a release's fingerprint and its classical
              signature, signed with their own ML-DSA-87 key. No change is needed from the vendor. Today <code>kazashi observe</code> records the signature
              you pass it; checking that signature against the registry's key first is the observer operator's job. The npm and Arch observers
              below do that check before they post.
            </p>
            <Code>{`kazashi observe --key observer-a --source npm npm:left-pad 1.3.0 left-pad-1.3.0.tgz --classical-sig <hex>`}</Code>
            <p>Devices choose which observers they trust and require two from different operators. A registry such as npm, PyPI or crates.io can run one observer itself; a security company or a foundation can run the second.</p>

            <h3>npm</h3>
            <p><code>integrations/npm/npm-observer.mjs</code> downloads each tarball, checks it against the registry's sha512 integrity and npm's ECDSA
              registry signature, and only then posts an observed entry. <code>npm-check.mjs</code> checks every package in a lockfile before install.</p>
            <Code>{`node integrations/npm/npm-observer.mjs --key obs-a left-pad@1.3.0
node integrations/npm/npm-check.mjs package-lock.json && npm ci     # exit 3 if any package is refused`}</Code>
            <h3>Arch Linux</h3>
            <p><code>integrations/pacman/arch-observer.sh</code> verifies the packager's signature against the Arch keyring before posting. A pacman
              hook checks every package before a transaction; it reports by default and blocks with <code>--enforce</code>.</p>
            <Code>{`integrations/pacman/arch-observer.sh --key obs-a /var/cache/pacman/pkg/<name>-<ver>-<arch>.pkg.tar.zst
integrations/pacman/install.sh     # installs the hook, report-only`}</Code>
            <h3>Ubuntu and Debian</h3>
            <p><code>integrations/apt/apt-observer.sh</code> follows the archive's own chain before posting: the InRelease signature against the distro's
              archive keyring, then the Packages index hash, then the <code>.deb</code> hash. An apt hook (<code>DPkg::Pre-Install-Pkgs</code>) checks every
              downloaded <code>.deb</code> before dpkg unpacks it; it reports by default and blocks with <code>--enforce</code>.</p>
            <Code>{`integrations/apt/apt-observer.sh --key obs-a /var/cache/apt/archives/<name>_<ver>_<arch>.deb
integrations/apt/install.sh        # installs /etc/apt/apt.conf.d/99kazashi, report-only`}</Code>
            <h3>macOS (Homebrew)</h3>
            <p><code>integrations/homebrew/brew-observer.mjs</code> downloads each bottle and checks it against the SHA-256 Homebrew publishes before posting.
              Homebrew has no pre-install hook, so <code>kazashi-brew</code> wraps <code>brew install</code>: it fetches every bottle, including dependencies,
              checks each one, then installs. macOS system apps and updates have no hook a third party can use; they are not covered.</p>
            <Code>{`node integrations/homebrew/brew-observer.mjs --key obs-a jq
integrations/homebrew/kazashi-brew --enforce install jq      # or: alias brew=integrations/homebrew/kazashi-brew`}</Code>

            <h2 id="watchers">For witnesses and watchers</h2>
            <ul>
              <li><b>Witnesses</b> run <code>kazashi cosign</code> on each new checkpoint. The command re-checks the whole log first and refuses to sign a log with any alarm. Witnesses bond QOR in the switch contract; signing two different logs of the same size is provable and costs the bond.</li>
              <li><b>Watchers</b> need nothing but a machine. <code>kazashi watch --chain</code> re-verifies every signature, version and checkpoint against QoreChain. <code>node chain/rollup.mjs watchtower --challenge</code> re-executes every rollup batch and files a fraud proof against a wrong one.</li>
            </ul>

            <h2 id="compression">Sigpack compression</h2>
            <p>
              Post-quantum signatures are large: ML-DSA-87 is 4,627 bytes, and its public key is 2,592 bytes. Signing each release separately would
              make every record about 4.8 KB. Sigpack signs a pack instead:
            </p>
            <ol>
              <li>Each release becomes a compact entry (about 111 bytes): product, version, sequence number, SHA-256, key epoch.</li>
              <li>The entries form an RFC 6962 Merkle tree. The vendor signs <code>"kazashi/pack/v1" | rollup | root | count</code> once.</li>
              <li>The pack is one rollup post. A device verifies one signature and a Merkle path of <code>log2(n)</code> hashes for its own entry.</li>
            </ol>
            <div className="tablecard"><table><thead><tr><th>Entries per pack</th><th>Bytes on chain per release</th><th>Saving</th></tr></thead><tbody>
              <tr><td>1 (no batching)</td><td className="mono">4,810</td><td className="muted">baseline</td></tr>
              <tr><td>12 (fits a 6 KiB qledger-v1 post, live today)</td><td className="mono">503</td><td className="muted">9.6 times smaller</td></tr>
              <tr><td>985 (fits a 128 KiB post on a data rollup)</td><td className="mono">116</td><td className="muted">41 times smaller</td></tr>
            </tbody></table></div>
            <p className="muted">Measured from real packs: 4,699 bytes fixed per pack (header, root, signature) plus 111 bytes per entry. The 128 KiB row uses QoreChain's module-wide post limit, which a non-qledger rollup can use.</p>

            <h2 id="qday">The Q-Day switch and bounties</h2>
            <p>The <code>KazashiSwitch</code> contract runs on QoreChain's EVM (<a href="/explorer#proof">address and transactions</a>).</p>
            <div className="tablecard"><table><thead><tr><th>Function</th><th>What it does</th></tr></thead><tbody>
              <tr><td className="mono">fund()</td><td className="muted">Anyone adds QOR to the bounty pot.</td></tr>
              <tr><td className="mono">requestWithdraw(), withdraw()</td><td className="muted">A funder leaves after 7 days, so nobody can pull out once a claim is coming.</td></tr>
              <tr><td className="mono">claim(payout, v, r, s)</td><td className="muted">A valid secp256k1 signature for the lock pays the whole pot and flips the sunset. The contract computes the signed message itself, bound to the chain, the contract and the payout address.</td></tr>
              <tr><td className="mono">manualSunset(idx, pks, sigs)</td><td className="muted">Two of three switch holders flip the sunset with ML-DSA-87 signatures, checked by the <code>pqcVerify</code> precompile.</td></tr>
              <tr><td className="mono">bond(pk), startUnbond(), unbond()</td><td className="muted">Witnesses bond against their ML-DSA-87 key; unbonding waits for a delay.</td></tr>
              <tr><td className="mono">slashEquivocation(…)</td><td className="muted">Two cosignatures from one witness for the same log size and different roots: half the bond to the reporter, half to the pot.</td></tr>
            </tbody></table></div>
            <p>
              Why nobody holds the lock's key: its x coordinate is <code>SHA-256("kazashi/lock/v1/" | rung | counter)</code>, and the constructor
              re-derives the point on chain. A hash output is not a key anyone generated. Signing for it means solving the discrete logarithm, which is
              exactly what a quantum computer would do first.
            </p>

            <h2 id="adoption">Adoption</h2>
            <ul>
              <li><b>Zero-change start.</b> Observers record today's releases without any vendor work, so devices gain protection before vendors sign up.</li>
              <li><b>One step in CI.</b> Vendors add one command; packs keep the cost to about 0.05 QOR per pack in posting fees (10 uqor per byte), shared by every release in it.</li>
              <li><b>Keep your existing keys.</b> Key handover lets an RSA or ECDSA key vouch for its post-quantum successor while it is still trustworthy.</li>
              <li><b>Small enough for firmware.</b> The checker is <code>no_std</code> Rust that needs only a heap allocator.</li>
              <li><b>Free to watch.</b> Anyone can verify the whole log from QoreChain data; no account, no stake.</li>
              <li><b>Open standards.</b> FIPS 204 and 203, RFC 6962 Merkle trees and C2SP checkpoint notes, so existing transparency-log tools can read it.</li>
            </ul>

            <h2 id="decisions">Design decisions</h2>
            <p>These were open questions in the design. Here is how Kazashi answers them, and why.</p>
            <dl className="qa">
              <dt>Who pays, and how much?</dt>
              <dd>
                Whoever posts pays QoreChain's fees directly: about 0.05 QOR in posting fees for a pack of up to 12 releases, plus gas. Kazashi takes
                no cut. Witnesses bond (2 QOR in the demo; we suggest 500 QOR in production) so that lying is expensive, and they are typically run by
                parties who need the log anyway: device makers, registries, auditors. The bounty pot is funded voluntarily; vendors have the strongest
                reason to fund it, because it is their users who are protected the day it pays out.
              </dd>
              <dt>Whom should a device trust as an observer?</dt>
              <dd>
                Each device ships its own list, and it needs two observers from different operators who recorded the same fingerprint before the
                sunset. One observer alone could be coerced or compromised; two independent ones raise the bar without central approval.
              </dd>
              <dt>Is a revocation final?</dt>
              <dd>
                Yes. A revoked entry never becomes valid again; the vendor re-releases under a higher sequence number. Undoing a revocation would let
                a thief who stole the revoking key resurrect a bad build.
              </dd>
              <dt>What is out of scope?</dt>
              <dd>
                Kazashi doesn't judge whether software is safe, only whether it is the published one. It is not a package manager or a certificate
                authority. It doesn't block Android system updates (it can detect them), and it never puts private data on chain: only fingerprints and
                version numbers.
              </dd>
              <dt>Does it make a product compliant with the EU Cyber Resilience Act?</dt>
              <dd>
                No tool makes a product compliant on its own. Kazashi produces a public, timestamped record of every security update and its
                integrity, which supports the CRA's obligations to deliver updates securely and to handle vulnerabilities. Check with counsel for your
                product.
              </dd>
              <dt>Why 12 releases per pack, not 985?</dt>
              <dd>
                QoreChain caps a qledger-v1 rollup post at 6 KiB so that every fraud proof fits in one transaction. We kept that rollup because it gives
                withdrawals and fraud proofs. A data-only rollup could take 128 KiB posts and roughly 985 releases per pack.
              </dd>
              <dt>Why ML-DSA-87 and not a smaller signature?</dt>
              <dd>
                It is the only ML-DSA parameter set QoreChain registers, and the only one its <code>pqcVerify</code> precompile checks, so contracts can
                verify the same signatures devices do. Every entry also carries an algorithm byte, so hash-based LMS can be added later.
              </dd>
            </dl>

            <h2 id="limits">What is not built yet</h2>
            <ul>
              <li>The checker compiled to WebAssembly for the browser (the explorer shows results computed by the Rust checker).</li>
              <li>An automated observer for Pixel release feeds.</li>
              <li>A lock ladder of weaker keys that shows progress towards Q-Day before the full break.</li>
              <li>Trap entries that test whether witnesses really check (Proof of Vigilance), and attestors that rebuild packages from source.</li>
              <li>LMS signatures, and blocking (not just detecting) Android system updates.</li>
            </ul>
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
