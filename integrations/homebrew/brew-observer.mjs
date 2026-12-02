#!/usr/bin/env node
// Homebrew observer: records Homebrew bottles in the Kazashi log as observed (Level 1) entries.
// For each formula it reads the bottle list from Homebrew's formula API, downloads each bottle from ghcr.io and
// checks it against the SHA-256 that Homebrew publishes, then posts one entry per bottle tag
// (artifact brew:<formula>:<tag>, e.g. brew:jq:arm64_sequoia). Homebrew bottles carry no classical signature of
// their own, so none is recorded; a bottle that does not match its published hash is skipped, never posted.
// usage: node integrations/homebrew/brew-observer.mjs --key obs-a [--tag arm64_sequoia]... <formula>...
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HOME = process.env.KAZASHI_HOME || join(REPO, ".kazashi");
const args = process.argv.slice(2), tags = [];
let key;
for (let i = args.indexOf("--tag"); i >= 0; i = args.indexOf("--tag")) tags.push(args.splice(i, 2)[1]);
{ const i = args.indexOf("--key"); if (i >= 0) key = args.splice(i, 2)[1]; }
if (!key || !args.length) { console.error("usage: brew-observer.mjs --key <observer> [--tag T]... <formula>..."); process.exit(2); }
const cache = join(HOME, "brew-cache");
mkdirSync(cache, { recursive: true });

for (const name of args) {
  try {
    const r = await fetch(`https://formulae.brew.sh/api/formula/${name}.json`);
    if (!r.ok) throw new Error(`not in Homebrew's formula API (HTTP ${r.status})`);
    const f = await r.json(), files = f.bottle?.stable?.files || {};
    const version = f.versions.stable + (f.revision ? `_${f.revision}` : "");
    for (const tag of tags.length ? tags : Object.keys(files)) {
      const b = files[tag];
      if (!b) { console.log(`skipped ${name} ${tag}: no bottle for this tag`); continue; }
      // ghcr.io serves Homebrew's public bottles to an anonymous bearer token
      const res = await fetch(b.url, { headers: { Authorization: "Bearer QQ==" } });
      const bytes = Buffer.from(await res.arrayBuffer());
      const sha = createHash("sha256").update(bytes).digest("hex");
      if (!res.ok || sha !== b.sha256) { console.log(`skipped ${name} ${version} ${tag}: bottle does not match Homebrew's published sha256`); continue; }
      const file = join(cache, `${name}--${version}.${tag}.bottle.tar.gz`);
      writeFileSync(file, bytes);
      console.log(`${name} ${version} ${tag}: matches Homebrew's published sha256 ${sha}`);
      execFileSync(join(REPO, "target/release/kazashi"), ["observe", "--key", key, "--source", "homebrew", `brew:${name}:${tag}`, version, file],
        { stdio: "inherit", env: { ...process.env, KAZASHI_REPO: REPO, KAZASHI_HOME: HOME } });
    }
  } catch (e) { console.log(`skipped ${name}: ${e.message}`); }
}
