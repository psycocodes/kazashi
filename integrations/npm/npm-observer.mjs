#!/usr/bin/env node
// npm observer: records npm releases in the Kazashi log as observed (Level 1) entries, without the package author's help.
// For each package it downloads the tarball, checks it against the registry's sha512 integrity, verifies the registry's
// ECDSA P-256 signature over "name@version:integrity" with npm's published keys, and only then posts the entry
// (`kazashi observe`, signed with this observer's ML-DSA-87 key). Unverifiable releases are skipped, never posted.
// usage: node integrations/npm/npm-observer.mjs --key obs-a [--follow] [--every 600] <pkg | pkg@version>...
//   without @version it tracks dist-tags.latest; state ($KAZASHI_HOME/npm-observer-<key>.json) stops re-posting.
import { createHash, createPublicKey, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HOME = process.env.KAZASHI_HOME || join(REPO, ".kazashi");
const REGISTRY = "https://registry.npmjs.org";
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args.splice(i, 2)[1]; };
const flag = (name) => { const i = args.indexOf(name); return i >= 0 && !!args.splice(i, 1); };
const key = opt("--key"), every = Number(opt("--every", "600")), follow = flag("--follow");
if (!key || !args.length) { console.error("usage: npm-observer.mjs --key <observer> [--follow] [--every s] <pkg[@version]>..."); process.exit(2); }

const stateFile = join(HOME, `npm-observer-${key}.json`), cache = join(HOME, "npm-cache");
const seen = new Set(existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : []);
mkdirSync(cache, { recursive: true });
const getJson = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); };

async function observe(spec, keys) {
  const at = spec.lastIndexOf("@");
  const [name, want] = at > 0 ? [spec.slice(0, at), spec.slice(at + 1)] : [spec, null];
  const doc = await getJson(`${REGISTRY}/${name.replace("/", "%2f")}`);
  const version = want || doc["dist-tags"].latest, meta = doc.versions[version];
  if (!meta) throw new Error(`${name}@${version} is not on npm`);
  const id = `${name}@${version}`;
  if (seen.has(id)) return;
  const tgz = Buffer.from(await (await fetch(meta.dist.tarball)).arrayBuffer());
  const [alg, b64] = meta.dist.integrity.split("-");
  if (alg !== "sha512" || createHash("sha512").update(tgz).digest("base64") !== b64) throw new Error(`${id}: tarball does not match its integrity`);
  const sig = (meta.dist.signatures || []).find((s) => keys[s.keyid]);
  if (!sig) throw new Error(`${id}: no registry signature from a known npm key`);
  const ok = verify("sha256", Buffer.from(`${id}:${meta.dist.integrity}`), keys[sig.keyid], Buffer.from(sig.sig, "base64"));
  if (!ok) throw new Error(`${id}: registry signature does not verify`);
  const file = join(cache, `${name.replace("/", "__")}-${version}.tgz`);
  writeFileSync(file, tgz);
  console.log(`${id}: integrity and npm registry signature (${sig.keyid}) verified; sha256 ${createHash("sha256").update(tgz).digest("hex")}`);
  execFileSync(join(REPO, "target/release/kazashi"),
    ["observe", "--key", key, "--source", "npm", `npm:${name}`, version, file, "--classical-sig", Buffer.from(sig.sig, "base64").toString("hex")],
    { stdio: "inherit", env: { ...process.env, KAZASHI_REPO: REPO, KAZASHI_HOME: HOME } });
  seen.add(id);
  writeFileSync(stateFile, JSON.stringify([...seen], null, 1));
}

do {
  // npm's signing keys, as SPKI public keys by key id (expired keys still verify signatures made while they were valid)
  const keys = Object.fromEntries((await getJson(`${REGISTRY}/-/npm/v1/keys`)).keys
    .map((k) => [k.keyid, createPublicKey({ key: Buffer.from(k.key, "base64"), format: "der", type: "spki" })]));
  for (const spec of args) {
    try { await observe(spec, keys); } catch (e) { console.log(`skipped ${spec}: ${e.message}`); }
  }
  if (follow) await new Promise((ok) => setTimeout(ok, every * 1000));
} while (follow);
