import { Bar, Footer, Boot } from "./chrome";

export const metadata = { title: "Kazashi: proof of what software was real before Q-Day" };

const USES = [
  ["ph-cpu", "Firmware and OTA updates", "Routers, cars, medical devices and industrial controllers check every image before flashing it."],
  ["ph-device-mobile", "Operating systems and apps", "Phones and laptops compare each update against the public record before installing it."],
  ["ph-package", "Package registries", "npm, PyPI and crates.io releases are recorded by independent observers, even before maintainers sign up."],
  ["ph-stack", "Containers and CI artifacts", "Images and build outputs are fingerprinted in CI, so production pulls only what was published."],
  ["ph-brain", "AI models and agent skills", "Weights, adapters and agent skills are files too: pin the ones you vetted and refuse silent swaps."],
  ["ph-lock-key", "Embargoed security fixes", "The fix is sealed with ML-KEM-1024 to device makers, and its fingerprint is public before release."],
];

const AUDIENCE = [
  ["Vendors", "Sign every build in CI with one command. One signature covers a whole pack of releases.", "kazashi release --key acme fw 2.4 7 out/fw.bin", "/docs#vendors"],
  ["Device makers", "Call one function before installing. It returns install or a refusal code, and the same code runs bare-metal on a Cortex-M chip.", "kazashi init && kazashi check firmware.bin", "/docs#devices"],
  ["Registries and observers", "Record what already ships today, signed classically, so it stays trusted after Q-Day.", "kazashi observe --key obs --source npm npm:left-pad 1.3.0 pkg.tgz", "/docs#observers"],
  ["Witnesses and watchers", "Cosign checkpoints with a bond, or watch for free. One honest watcher is enough.", "kazashi watch --chain", "/docs#watchers"],
];

export default function Home() {
  return (
    <>
      <Bar />
      <main id="top">
        <section className="hero screen">
          <pre id="lattice" aria-hidden="true"></pre>
          <div className="wrap">
            <a className="pill" href="/explorer#proof"><b>Live</b><span id="netlabel">Running on QoreChain testnet</span><i className="ph ph-caret-right" aria-hidden="true"></i></a>
            <h1>Remember what was real before <span className="hl" data-crypt>Q-Day</span>.</h1>
            <p className="lede">
              Quantum computers will forge the signatures that protect software updates today. Kazashi records every release now, in a public
              post-quantum log on QoreChain, so that after Q-Day any device can still tell a real update from a forged one.
            </p>
            <div className="ctas">
              <a className="btn primary lg" href="/docs#start"><i className="ph ph-rocket-launch" aria-hidden="true"></i>Get started</a>
              <a className="btn lg" href="/explorer#check"><i className="ph ph-fingerprint" aria-hidden="true"></i>Check a file</a>
            </div>
          </div>
        </section>

        <section className="block" id="problem">
          <div className="wrap">
            <div className="head">
              <p className="kicker">The problem</p>
              <h2>Every software update is trusted because of a signature that a quantum computer can fake.</h2>
            </div>
            <div className="features">
              <div className="feat"><div className="ic"><i className="ph ph-seal-check" aria-hidden="true"></i></div><h3>Today</h3><p>Your phone installs an update because it carries a valid RSA or ECDSA signature from the vendor.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-warning" aria-hidden="true"></i></div><h3>On Q-Day</h3><p>Anyone with a large quantum computer can produce that same valid signature for malware. The check still passes.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-shield-check" aria-hidden="true"></i></div><h3>With Kazashi</h3><p>A forger can fake a signature, but not an entry in a public log that was written before Q-Day. The device refuses.</p></div>
            </div>
          </div>
        </section>

        <section className="block" id="how">
          <div className="wrap">
            <div className="head">
              <p className="kicker">How it works</p>
              <h2>Four steps, all live on QoreChain testnet.</h2>
            </div>
            <div className="features steps">
              <div className="feat"><span className="num">1</span><h3>A vendor signs a pack</h3><p>The build's SHA-256 goes into a release pack, signed once with ML-DSA-87.</p></div>
              <div className="feat"><span className="num">2</span><h3>QoreChain records it</h3><p>The pack is posted to the <code>kazashi-1</code> rollup. Its position on the chain is its timestamp.</p></div>
              <div className="feat"><span className="num">3</span><h3>Witnesses cosign</h3><p>Independent witnesses sign the log's checkpoint. A device needs two of three.</p></div>
              <div className="feat"><span className="num">4</span><h3>The device checks</h3><p>Nine checks run before install. One failure and the update is refused, with a reason.</p></div>
            </div>
            <div className="window">
              <div className="chrome"><i></i><i></i><i></i><span id="chromepath">kazashi-1 / checkpoint</span></div>
              <div className="panes">
                <div>
                  <p className="label"><i className="ph ph-seal-check" aria-hidden="true"></i>The live checkpoint, signed by witnesses</p>
                  <pre className="note" id="note">Loading…</pre>
                </div>
                <div>
                  <p className="label"><i className="ph ph-terminal-window" aria-hidden="true"></i>A device checking files against the live log</p>
                  <pre className="term" id="term"></pre>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="block" id="compression">
          <div className="wrap">
            <div className="split2">
              <div className="head">
                <p className="kicker">Sigpack compression</p>
                <h2>One post-quantum signature for a whole pack of releases.</h2>
                <p>
                  ML-DSA-87 signatures are 4,627 bytes, about 70 times an ECDSA signature. Signing every release separately makes a post-quantum log
                  expensive. Kazashi signs the Merkle root of a pack instead, so one signature covers every entry, and a device proves its entry with a
                  few 32-byte hashes.
                </p>
                <p><a href="/docs#compression">Read how Sigpack works</a></p>
              </div>
              <div className="bars" role="img" aria-label="Bytes on chain per release entry: unbatched 4,810; pack of 12 on qledger, 503; pack of 985 on a 128 KiB rollup, 116.">
                <div className="barrow"><span>One signature per release</span><div className="bar"><i style={{ width: "100%" }}></i></div><b>4,810 B</b></div>
                <div className="barrow"><span>Pack of 12 (6 KiB post, live today)</span><div className="bar"><i style={{ width: "10.5%" }}></i></div><b>503 B</b></div>
                <div className="barrow"><span>Pack of 985 (128 KiB post)</span><div className="bar"><i style={{ width: "2.4%" }}></i></div><b>116 B</b></div>
                <p className="note-sm">Bytes on chain per release, measured from real packs: 4,699 B fixed per pack plus 111 B per entry. One signature check per pack instead of one per release.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="block" id="qday">
          <div className="wrap">
            <div className="head">
              <p className="kicker">The Q-Day switch</p>
              <h2>A bounty that tells every device the day classical signatures broke.</h2>
              <p>
                Nobody can announce Q-Day reliably, so Kazashi lets cryptography announce itself. A smart contract holds a pot of QOR and a lock: a
                secp256k1 key that nobody holds, because its point was derived from a hash. Producing a valid signature for it is proof that
                secp256k1 is broken.
              </p>
            </div>
            <div className="features">
              <div className="feat"><div className="ic"><i className="ph ph-coins" aria-hidden="true"></i></div><h3>Anyone funds the pot</h3><p>Vendors, foundations and users add QOR. Withdrawals wait 7 days, so funders can't flee a claim in progress.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-key" aria-hidden="true"></i></div><h3>A break claims it</h3><p>Whoever signs for the lock wins the whole pot. The contract builds the message itself, so a claim can't be copied or front-run.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-sun-horizon" aria-hidden="true"></i></div><h3>The sunset follows</h3><p>From then on, devices accept classical releases only if two independent observers recorded them before the switch.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-users-three" aria-hidden="true"></i></div><h3>A manual backup</h3><p>Two of three switch holders can also flip it, each signing with ML-DSA-87, checked on chain by <code>pqcVerify</code>.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-gavel" aria-hidden="true"></i></div><h3>Witnesses are bonded</h3><p>A witness that signs two different logs of the same size loses its bond: half to the reporter, half to the pot.</p></div>
              <div className="feat"><div className="ic"><i className="ph ph-check-circle" aria-hidden="true"></i></div><h3>Deployed and tested</h3><p>Live on QoreChain's EVM. A fake claim is refused, the slashing drill and the 2-of-3 sunset ran on chain.</p></div>
            </div>
          </div>
        </section>

        <section className="block" id="uses">
          <div className="wrap">
            <div className="head">
              <p className="kicker">Where it fits</p>
              <h2>Anything a device installs is a file Kazashi can vouch for.</h2>
            </div>
            <div className="features">
              {USES.map(([icon, title, text]) => (
                <div className="feat" key={title}><div className="ic"><i className={`ph ${icon}`} aria-hidden="true"></i></div><h3>{title}</h3><p>{text}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className="block" id="who">
          <div className="wrap">
            <div className="head">
              <p className="kicker">Integrate</p>
              <h2>Pick your role. Each one is a single command.</h2>
              <p>Kazashi ships as a Rust library (no_std, so it fits in firmware) and the <code>kazashi</code> command-line tool.</p>
            </div>
            <div className="roles">
              {AUDIENCE.map(([who, text, cmd, href]) => (
                <a className="role" href={href} key={who}>
                  <h3>{who} <i className="ph ph-arrow-right" aria-hidden="true"></i></h3>
                  <p>{text}</p>
                  <code>{cmd}</code>
                </a>
              ))}
            </div>
          </div>
        </section>

        <div className="strip" aria-label="Built on">
          <div className="wrap">
            <span><i className="ph ph-signature" aria-hidden="true"></i>ML-DSA-87 (FIPS 204)</span>
            <span><i className="ph ph-lock-key" aria-hidden="true"></i>ML-KEM-1024 (FIPS 203)</span>
            <span><i className="ph ph-tree-structure" aria-hidden="true"></i>RFC 6962 Merkle</span>
            <span><i className="ph ph-stamp" aria-hidden="true"></i>C2SP checkpoints</span>
            <span><i className="ph ph-cube" aria-hidden="true"></i>QoreChain rollup</span>
          </div>
        </div>

        <section className="final">
          <div className="wrap">
            <h2>Record it now. <span className="hl">Prove it later.</span></h2>
            <div className="ctas">
              <a className="btn primary lg" href="/docs#start"><i className="ph ph-rocket-launch" aria-hidden="true"></i>Get started</a>
              <a className="btn lg" href="/explorer#proof"><i className="ph ph-link-simple" aria-hidden="true"></i>See every transaction</a>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <Boot />
    </>
  );
}
