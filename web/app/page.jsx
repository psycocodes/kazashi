import { Bar, Footer, Boot } from "./chrome";
import Dither from "./dither";
import Rotator from "./rotator";
import Cube from "./cube";
import DotGrid from "./dotgrid";

export const metadata = { title: "Kazashi: proof of what software was real before Q-Day" };

const STEPS = [
  ["tree", "Sign", "A vendor puts a release's SHA-256 into a pack and **signs the whole pack once** with ML-DSA-87."],
  ["chain", "Record", "The pack is posted to the kazashi-1 rollup on QoreChain. **Its place in the chain is its timestamp.**"],
  ["waves", "Witness", "Independent witnesses cosign the log's checkpoint. A device needs **two of three**."],
  ["scan", "Check", "Before installing, a device runs nine checks. **One failure and the file is refused**, with a reason."],
];

const GUARDS = [
  ["Embargoed fixes", "A security fix is **sealed with ML-KEM-1024** to device makers. Its fingerprint is public before the fix is."],
  ["Watchtower", "A watchtower re-executes each rollup batch and **files a fraud proof** if the result does not match."],
  ["Bonded witnesses", "A witness that signs two different logs of the same size **loses its bond**."],
];

// "**phrase**" in the copy above renders as a highlighted <mark>.
const hl = text => text.split("**").map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));

export default function Home() {
  return (
    <>
      <Bar />
      <main id="top">
        <section className="hero">
          <DotGrid />
          <div className="wrap herogrid">
            <div>
              <p className="eyebrow"><i aria-hidden="true"></i><span id="netlabel">Live on QoreChain testnet</span></p>
              <h1>
                Post-quantum signed
                <Rotator words={["npm packages.", "Arch packages.", "firmware.", "Ubuntu packages.", "Homebrew bottles.", "OS updates."]} />
              </h1>
              <p className="lede">
                <b>Kazashi remembers what software was real before Q-Day.</b> A <mark>public log of release fingerprints</mark> on QoreChain. Devices
                install <mark>only what is in it</mark>.
              </p>
              <div className="ctas">
                <a className="btn" href="/explorer#check">Check a file</a>
                <a className="btn ghost" href="/docs#start">Read the docs</a>
              </div>
            </div>
            <div className="art"><Cube label="A lattice cube turning slowly" /></div>
          </div>
        </section>

        <section className="block" id="problem">
          <div className="wrap">
            <div className="head" data-rise>
              <p className="kicker">The problem</p>
              <h2>Updates are trusted because of signatures a quantum computer can forge.</h2>
            </div>
            <div className="cols" data-rise>
              <div><h3>Today</h3><p>A device installs an update because it carries a <mark>valid RSA or ECDSA signature</mark>.</p></div>
              <div><h3>On Q-Day</h3><p>A large quantum computer can make that same valid signature <mark>for malware</mark>. The check still passes.</p></div>
              <div><h3>With Kazashi</h3><p>A forger can fake a signature. They <mark>cannot add an entry to a log</mark> that was written and witnessed before.</p></div>
            </div>
          </div>
        </section>

        <section className="block" id="how">
          <div className="wrap">
            <div className="head" data-rise>
              <p className="kicker">How it works</p>
              <h2>Four steps. All live on testnet.</h2>
            </div>
            <div className="cols four" data-rise>
              {STEPS.map(([kind, title, text], i) => (
                <div key={title}>
                  <div className="tile"><Dither kind={kind} px={4} /></div>
                  <span className="n">0{i + 1}</span>
                  <h3>{title}</h3>
                  <p>{hl(text)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="block" id="live">
          <div className="wrap">
            <div className="head" data-rise>
              <p className="kicker">Live</p>
              <h2>The current checkpoint, and a device reading it.</h2>
            </div>
            <div className="window" data-rise>
              <div className="chrome"><i></i><i></i><i></i><span id="chromepath">kazashi-1 / checkpoint</span></div>
              <div className="panes">
                <div>
                  <p className="label">Checkpoint, cosigned by witnesses</p>
                  <pre className="note" id="note">Loading…</pre>
                </div>
                <div>
                  <p className="label">kazashi check, against the live log</p>
                  <pre className="term" id="term"></pre>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="block" id="compression">
          <div className="wrap feature">
            <div data-rise>
              <p className="kicker">Sigpack</p>
              <div className="head" style={{ marginBottom: 36 }}>
                <h2>One signature for a whole pack.</h2>
                <p>
                  An ML-DSA-87 signature is 4,627 bytes. Kazashi <mark>signs the Merkle root of a pack</mark> instead of each release, and a device
                  proves its entry with <mark>a few 32-byte hashes</mark>.
                </p>
              </div>
              <div className="bars" role="img" aria-label="Bytes on chain per release: one signature each, 4,810; pack of 12, 503; pack of 985, 116.">
                <div className="barrow"><span>One signature per release</span><div className="meter"><i style={{ width: "100%" }}></i></div><b>4,810 B</b></div>
                <div className="barrow"><span>Pack of 12, live today</span><div className="meter"><i style={{ width: "10.5%" }}></i></div><b>503 B</b></div>
                <div className="barrow"><span>Pack of 985, 128 KiB post</span><div className="meter"><i style={{ width: "2.4%" }}></i></div><b>116 B</b></div>
              </div>
              <p className="note-sm">Bytes on chain per release, measured from real packs.</p>
            </div>
            <div className="art" data-rise><Dither kind="tree" px={5} label="A Merkle tree with a pulse climbing to its root" /></div>
          </div>
        </section>

        <section className="block dark" id="qday">
          <div className="wrap feature">
            <div className="art" data-rise><Dither kind="sunset" px={5} label="A dithered sun setting on a horizon" /></div>
            <div data-rise>
              <p className="kicker">The Q-Day switch</p>
              <div className="head" style={{ marginBottom: 0 }}>
                <h2>Cryptography announces its own end.</h2>
                <p>
                  A contract on QoreChain holds <mark>a bounty and a secp256k1 key that nobody holds</mark>. Whoever signs for it claims the bounty,
                  and the switch <mark>flips a sunset</mark>.
                </p>
                <p>
                  After the sunset, a classical signature <mark>counts only if it was recorded before</mark>. Two of three switch holders, signing with
                  ML-DSA-87, can also flip it.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="block" id="guards">
          <div className="wrap">
            <div className="head" data-rise>
              <p className="kicker">Also built</p>
              <h2>Quiet safeguards.</h2>
            </div>
            <div className="cols" data-rise>
              {GUARDS.map(([title, text]) => <div key={title}><h3>{title}</h3><p>{hl(text)}</p></div>)}
            </div>
          </div>
        </section>

        <section className="block" id="use">
          <div className="wrap">
            <div className="head" data-rise>
              <p className="kicker">Use it</p>
              <h2>With the tools you already run.</h2>
              <p>Observers record npm, Arch, Ubuntu and Homebrew packages <mark>after checking the registry's own signature or hash</mark>. Your installs are then <mark>checked against the log</mark>.</p>
            </div>
            <div className="cols four" data-rise>
              <div>
                <h3>npm</h3>
                <p>Check <mark>every package in a lockfile</mark> before <code>npm ci</code>.</p>
                <pre className="code"><code>node integrations/npm/npm-check.mjs && npm ci</code></pre>
              </div>
              <div>
                <h3>Arch Linux</h3>
                <p>A pacman hook checks each package <mark>before it installs</mark>.</p>
                <pre className="code"><code>integrations/pacman/install.sh</code></pre>
              </div>
              <div>
                <h3>Ubuntu and Debian</h3>
                <p>An apt hook checks each <code>.deb</code> <mark>before dpkg unpacks it</mark>.</p>
                <pre className="code"><code>integrations/apt/install.sh</code></pre>
              </div>
              <div>
                <h3>macOS</h3>
                <p>Wraps <code>brew install</code>: <mark>every bottle is checked first</mark>.</p>
                <pre className="code"><code>kazashi-brew install jq</code></pre>
              </div>
            </div>
            <p className="note-sm" data-rise>Anything else: <code>kazashi init && kazashi check firmware.bin</code>. <mark>Exit code 0 means install.</mark></p>
          </div>
        </section>

        <section className="final">
          <DotGrid gap={30} radius={180} />
          <div className="wrap" data-rise>
            <div className="art"><Dither kind="chain" px={4} /></div>
            <h2>Record it now. Prove it later.</h2>
            <div className="ctas">
              <a className="btn" href="/explorer">Open the explorer</a>
              <a className="btn ghost" href="/docs">Read the docs</a>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <Boot />
    </>
  );
}
