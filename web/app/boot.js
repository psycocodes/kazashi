// Imperative page behaviour shared by the landing page and the explorer (ported from the static site).
let booted = false;
export function boot() {
if (booted) return; booted = true;
const TX = h => `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${h}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const short = h => h.length > 16 ? h.slice(0, 8) + "…" + h.slice(-6) : h;
// Shared by index.html and explorer.html: a missing element becomes a detached stand-in, so each page renders only what it has.
const $ = id => document.getElementById(id) || document.createElement("div");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CIPHER = "ABCDEF0123456789#%&*+=<>/\\|{}[]";

/* Decrypt effect: characters resolve left to right out of random cipher text. */
function decrypt(el, text, ms = 900) {
  if (still) { el.textContent = text; return; }
  const t0 = performance.now();
  (function step(t) {
    const k = Math.min(1, (t - t0) / ms), fixed = Math.floor(k * text.length);
    el.textContent = text.slice(0, fixed) + [...text.slice(fixed)].map(c => c === " " ? c : CIPHER[Math.random() * CIPHER.length | 0]).join("");
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}
document.querySelectorAll("[data-crypt]").forEach(el => decrypt(el, el.textContent, 1100));

/* Sections settle in once as they scroll into view. Added here, so without JS nothing is hidden. */
if (!still) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll("[data-rise]").forEach(el => { el.classList.add("rise"); io.observe(el); });
}

const WHY = {
  DIGEST_MISMATCH: "The bytes don't match the fingerprint in the log.",
  BAD_SIGNATURE: "Not signed by a key this device trusts.",
  NOT_IN_LOG: "This fingerprint is not in the log.",
  NOT_COSIGNED: "Too few witnesses signed this view of the log.",
  STALE_OR_FORKED: "This view of the log is older than, or forks from, the one already seen.",
  NOT_SETTLED: "Posted less than an hour ago. Watchers still have time to object.",
  REVOKED: "The vendor revoked this release or its signing key.",
  ROLLBACK: "Older than a version this device already installed.",
  CLASSICAL_AFTER_SUNSET: "Classically signed, and not recorded by two observers before Q-Day.",
};
const KIND = { Release: ["release", ""], Observed: ["observed", "l1"], KeyHandover: ["key handover", ""], EmbargoCommit: ["embargoed fix", ""], Sunset: ["sunset", "sun"], Revoke: ["revoked", "sun"] };
const ICON = { ok: "ph-check-circle", bad: "ph-x-circle", wait: "ph-hourglass-medium" };

function parse(result) {
  const m = result.match(/^(ACCEPTED|REFUSED)(?: as (L\d))?(?::\s*([A-Z_]+))?/) || [];
  const ok = m[1] === "ACCEPTED", code = m[3];
  const tone = ok ? "ok" : code === "NOT_SETTLED" ? "wait" : "bad";
  const label = ok ? `Installed, level ${(m[2] || "L2").slice(1)}` : code === "NOT_SETTLED" ? "Waiting" : "Refused";
  const why = ok ? (m[2] === "L1" ? "Recorded by two independent observers before Q-Day." : "Signed with ML-DSA-87 by the vendor, in the log, witnessed.") : (WHY[code] || result);
  return { tone, label, why };
}

function glyph(hex, cls = "", reveal = false) {
  const g = document.createElement("div");
  g.className = `glyph ${cls}${reveal ? " reveal" : ""}`; g.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 64; i++) {
    const s = document.createElement("span");
    s.style.opacity = (0.08 + 0.92 * parseInt(hex[i] || "0", 16) / 15).toFixed(2);
    if (reveal) s.style.animationDelay = `${i * 7}ms`;
    g.appendChild(s);
  }
  return g;
}
for (let i = 0; i < 64; i++) $("dropglyph").appendChild(document.createElement("span"));

let D = null;
const entries = d => d.packs.flatMap(p => p.entries.map(e => ({ ...e, pack: p })));
const figure = (hex, cls, caption) => { const f = document.createElement("figure"); f.append(glyph(hex, cls, true)); f.insertAdjacentHTML("beforeend", `<figcaption>${esc(caption)}</figcaption>`); return f; };

async function check(file) {
  const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join("");
  const box = $("verdict"); box.hidden = false; box.innerHTML = "";
  const hits = D ? entries(D).filter(e => e.digest === hex && (e.kind === "Release" || e.kind === "Observed")) : [];
  const done = D?.checks.find(c => c.digest === hex);
  const pair = document.createElement("div"); pair.className = "pair";
  pair.append(figure(hex, "lg", file.name));
  if (hits.length) {
    const e = hits[hits.length - 1];
    pair.insertAdjacentHTML("beforeend", `<span class="eq" aria-hidden="true">=</span>`);
    pair.append(figure(e.digest, "lg ok", `entry ${e.index}`));
    box.append(pair);
    const v = done ? parse(done.result) : { tone: "ok", label: "In the log", why: "A device runs the full nine checks with kazashi check." };
    box.insertAdjacentHTML("beforeend", `<p class="state ${v.tone}"><i class="ph ${ICON[v.tone]}" aria-hidden="true"></i>${v.label}</p><p>${esc(v.why)}</p>
      <p class="muted">${esc(e.artifact)} ${esc(e.version)}, signed by ${esc(e.pack.signer)} at block ${e.pack.height}. <a href="${TX(e.pack.tx)}">Transaction</a></p><p class="mono">${hex}</p>`);
  } else {
    box.append(pair);
    box.insertAdjacentHTML("beforeend", `<p class="state bad"><i class="ph ${ICON.bad}" aria-hidden="true"></i>Refused</p><p>${WHY.NOT_IN_LOG} A device would not install it.</p><p class="mono">${hex}</p>`);
  }
}
const drop = $("drop"), input = $("file");
drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
input.addEventListener("change", () => input.files[0] && check(input.files[0]));
drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); e.dataTransfer.files[0] && check(e.dataTransfer.files[0]); });

const verdictRows = list => list.map(c => { const v = parse(c.result);
  return `<tr><td class="mono">${esc(c.file)}</td><td class="v ${v.tone}"><i class="ph ${ICON[v.tone]}" aria-hidden="true"></i> ${v.label}</td><td class="muted">${esc(v.why)}</td></tr>`; }).join("");

/* The device terminal types real verdicts from the live log, once. */
function terminal(d) {
  const lines = d.checks.slice(0, 4).flatMap(c => { const v = parse(c.result);
    return [[`$ kazashi check ${c.file}`, "p"], [`${v.label.toLowerCase()}: ${c.result.replace(/^(ACCEPTED|REFUSED)[: ]*/, "") || v.label}`, v.tone]]; });
  const el = $("term"); let html = "", i = 0;
  if (still) { el.innerHTML = lines.map(([t, c]) => `<span class="${c}">${esc(t)}</span>`).join("\n"); return; }
  (function next() {
    if (i >= lines.length) { el.innerHTML = html + `<span class="cur"></span>`; return; }
    const [t, c] = lines[i++]; let k = 0; const typing = c === "p";
    (function type() {
      k = typing ? k + 1 : t.length;
      el.innerHTML = html + `<span class="${c}">${esc(t.slice(0, k))}</span><span class="cur"></span>`;
      if (k < t.length) setTimeout(type, 20); else { html += `<span class="${c}">${esc(t)}</span>\n`; setTimeout(next, typing ? 240 : 480); }
    })();
  })();
}

function render(d) {
  D = d; terminal(d);
  const es = entries(d), cp = d.checkpoint, signed = new Set(cp.cosigs.map(c => c.name));
  const [origin, size, root] = cp.body.trim().split("\n");
  $("note").innerHTML = `${esc(origin)}\n${esc(size)}\n<span id="root"></span>\n\n` + d.witnesses.map(w =>
    `<span class="sig">— ${esc(w.name)} ${w.key} ${signed.has(w.name) ? "<b>signed</b>" : "<s>not signed</s>"}</span>`).join("\n");
  decrypt($("root"), root, 1400);
  $("f-entries").textContent = es.length; $("f-packs").textContent = d.packs.length;
  $("f-wit").textContent = `${cp.cosigs.length}/${d.witnesses.length}`; $("f-alarms").textContent = d.alarms.length;
  $("netlabel").textContent = `Live on QoreChain testnet · ${es.length} entries`;
  $("chromepath").textContent = `${d.rollup} / checkpoint ${cp.size}`;
  $("gen").textContent = `Data exported ${new Date(d.generated * 1000).toUTCString()}`;
  for (const e of es) {
    const [k, kc] = KIND[e.kind] || [e.kind, ""];
    const what = e.kind === "Sunset" ? "Q-Day switch flipped" : e.kind === "KeyHandover" ? "Classical key hands over to ML-DSA-87" : `${e.artifact} ${e.version}`;
    const li = document.createElement("li");
    li.innerHTML = `<span class="idx">${String(e.index).padStart(3, "0")}</span>`;
    li.append(glyph(e.digest, "sm"));
    li.insertAdjacentHTML("beforeend", `<div class="what"><b>${esc(what)}</b><span class="kind ${kc}">${k}</span><small>Signed by ${esc(e.pack.signer)}, block ${e.pack.height}, ${new Date(e.pack.time * 1000).toISOString().slice(11, 16)} UTC</small></div>
      <a class="tx mono" href="${TX(e.pack.tx)}">${short(e.pack.tx)} <i class="ph ph-arrow-up-right" aria-hidden="true"></i></a>`);
    $("ledger").append(li);
  }
  $("checks").innerHTML = verdictRows(d.checks);
  $("wit").innerHTML = d.witnesses.map(w => { const c = cp.cosigs.find(c => c.name === w.name);
    return `<tr><td>${esc(w.name)}</td><td class="mono muted">${w.key}</td><td class="${c ? "v ok" : "muted"}">${c ? `<i class="ph ph-seal-check" aria-hidden="true"></i> Signed ${new Date(c.time * 1000).toISOString().slice(11, 19)} UTC` : "Not signed"}</td></tr>`; }).join("");
  $("watch").innerHTML = d.alarms.length
    ? d.alarms.map(a => `<span style="color:var(--bad)"><i class="ph ph-warning" aria-hidden="true"></i> Alarm</span> <span class="mono">${esc(a)}</span>`).join("<br>")
    : `<span style="color:var(--ok)"><i class="ph ph-shield-check" aria-hidden="true"></i> No alarms.</span> <span class="muted">The watcher re-checked every signature, version and checkpoint, and matched every pack against QoreChain's record.</span>`;
}

const RECEIPT = { rollupLayerBinding: "Rollup bound to its layer", batchStateRoot: "Batch state root matches", anchorOnChain: "Anchor exists on chain",
  creatorAuthority: "Signer resolved from chain", pqcSignature: "ML-DSA-87 anchor signature", chainBinding: "Bound to this chain" };
fetch("/data.json").then(r => r.json()).then(render).catch(() => { $("note").textContent = "No data yet. Run scripts/demo.sh to build the log."; });
fetch("/qday.json").then(r => r.json()).then(q => { $("qchecks").innerHTML = verdictRows(q.checks); }).catch(() => {});
fetch("/proof.json").then(r => r.json()).then(p => {
  const r = p.receipt;
  $("receipt").innerHTML = r ? Object.entries(r.checks).map(([k, ok]) => `<div class="${ok ? "" : "no"}"><i class="ph ${ok ? "ph-check-circle" : "ph-x-circle"}" aria-hidden="true"></i>${RECEIPT[k] || esc(k)}</div>`).join("") : `<div class="no">No receipt yet.</div>`;
  const sw = p.switch["switch.json"], sun = p.switch["switch-sunset.json"];
  $("addr").innerHTML = `<dt>Operator</dt><dd>qor1kt6ftg3tetd7srnnu0xpshwtgmvuc06z8jzw9q</dd><dt>Rollup</dt><dd>kazashi-1</dd>`
    + (r ? `<dt>Receipt</dt><dd>batch ${r.batch}, ${r.valid ? "valid against live chain state" : "not valid"}</dd>` : "")
    + (sw ? `<dt>Q-Day switch</dt><dd>${esc(sw.address)}</dd><dt>Lock nobody holds</dt><dd>${esc(sw.lock)}</dd>` : "")
    + (sun ? `<dt>Sunset drill</dt><dd>${esc(sun.address)}</dd>` : "");
  $("txs").innerHTML = p.txs.map(t => `<tr><td class="mono muted">${t.time.slice(11, 19)}</td><td>${esc(t.label)}</td><td class="mono">${/^[0-9A-F]{64}$/.test(t.hash) ? `<a href="${TX(t.hash)}">${short(t.hash)}</a>` : esc(short(t.hash))}</td></tr>`).join("");
}).catch(() => { $("receipt").innerHTML = `<div class="no">Run scripts/proof.py to build this.</div>`; });

}
