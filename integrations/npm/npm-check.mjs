#!/usr/bin/env node
// Check every package in a package-lock.json against the Kazashi log before `npm ci` installs it.
// Each tarball comes from npm's content-addressed cache when present (found by its sha512 integrity), otherwise it is
// downloaded from the lockfile's `resolved` URL (or a file: path) and checked against that integrity. Then the
// device checker runs on it (`kazashi check --dry`). Exit 3 if any package is refused, unless --warn.
// usage: node integrations/npm/npm-check.mjs [path/to/package-lock.json] [--warn] && npm ci
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const KAZASHI = process.env.KAZASHI_BIN || join(REPO, "target/release/kazashi");
const warn = process.argv.includes("--warn");
const lockPath = resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || "package-lock.json");
const lock = JSON.parse(readFileSync(lockPath, "utf8"));
if (!lock.packages) { console.error("needs a lockfileVersion 2 or 3 package-lock.json"); process.exit(2); }
let cacheDir;
try { cacheDir = execFileSync("npm", ["config", "get", "cache"], { encoding: "utf8" }).trim(); } catch { cacheDir = join(process.env.HOME, ".npm"); }
const tmp = mkdtempSync(join(tmpdir(), "kazashi-npm-"));

let refused = 0, checked = 0;
for (const [path, p] of Object.entries(lock.packages)) {
  if (!path || p.link || !p.integrity || !p.resolved) continue; // the root project, workspaces links, bundled deps
  const name = p.name || path.slice(path.lastIndexOf("node_modules/") + 13), id = `${name}@${p.version}`;
  const [alg, b64] = p.integrity.split(" ")[0].split("-");
  if (alg !== "sha512") { console.log(`${id}: REFUSED: unsupported integrity ${alg}`); refused++; continue; }
  const hex = Buffer.from(b64, "base64").toString("hex");
  const cached = join(cacheDir, "_cacache/content-v2/sha512", hex.slice(0, 2), hex.slice(2, 4), hex.slice(4));
  let file = cached;
  if (!existsSync(cached)) {
    const bytes = p.resolved.startsWith("file:")
      ? readFileSync(resolve(dirname(lockPath), p.resolved.slice(5)))
      : Buffer.from(await (await fetch(p.resolved)).arrayBuffer());
    file = join(tmp, `${name.replace("/", "__")}-${p.version}.tgz`);
    writeFileSync(file, bytes);
  }
  if (createHash("sha512").update(readFileSync(file)).digest("base64") !== b64) {
    console.log(`${id}: REFUSED: tarball does not match the lockfile integrity`); refused++; continue;
  }
  const r = spawnSync(KAZASHI, ["check", "--dry", file], { encoding: "utf8", env: { ...process.env, KAZASHI_REPO: REPO } });
  const verdict = (r.stdout || r.stderr).trim().replace(`${file}`, "").replace(/^(ACCEPTED|REFUSED) :?\s*/, "$1 ");
  console.log(`${id}: ${verdict}`);
  checked++;
  if (r.status !== 0) refused++;
}
console.log(`${checked} packages checked against the Kazashi log, ${refused} refused${refused && warn ? " (--warn: not blocking)" : ""}`);
process.exit(refused && !warn ? 3 : 0);
