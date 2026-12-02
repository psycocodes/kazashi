#!/usr/bin/env bash
# End-to-end Kazashi run. Live on QoreChain diana by default; pass --offline to stay local.
# State goes to $KAZASHI_HOME (default ./.kazashi); demo artifacts to ./demo.
set -euo pipefail
cd "$(dirname "$0")/.."
export KAZASHI_REPO=$PWD KAZASHI_HOME=${KAZASHI_HOME:-$PWD/.kazashi}
cargo build -q --release -p kazashi-cli
K() { ./target/release/kazashi "$@" ${OFFLINE:-}; }
[[ "${1:-}" == "--offline" ]] && OFFLINE=--offline
mkdir -p demo
step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

step "keys: vendor (with its old classical key), 2 observers, 3 witnesses, switch, device maker (ML-KEM)"
for k in acme obs-a obs-b w0 w1 w2 switch; do K keygen $k; done
K keygen acme-classical --ecdsa >/dev/null 2>&1 || true; rm -f "$KAZASHI_HOME/keys/acme-classical.mldsa"
K keygen maker --kem
K trust vendor acme; K trust observer obs-a --operator op-a; K trust observer obs-b --operator op-b
for w in w0 w1 w2; do K trust witness $w; done; K trust switch switch

step "artifacts"
printf 'KazashiOS OTA 1.0 (has CVE-2026-0001)\n' > demo/kazashios-ota-1.0.bin
printf 'KazashiOS OTA 1.1 (fixes CVE-2026-0001)\n' > demo/kazashios-ota-1.1.bin
printf 'KazashiOS OTA 1.1 + backdoor\n'        > demo/kazashios-ota-1.1-tampered.bin
printf 'left-pad 1.3.0 tarball\n'              > demo/left-pad-1.3.0.tgz
printf 'KazashiOS OTA 1.2 security fix (embargoed until 2026-12-16)\n' > demo/fix-1.2.bin

step "key handover: old secp256k1 key and new ML-DSA-87 key vouch for each other, logged before Q-Day"
K handover --key acme --classical acme-classical
step "vendor release pack (Sigpack: one ML-DSA-87 signature over a Merkle root of entries)"
K release --key acme kazashios-ota 1.0 1 demo/kazashios-ota-1.0.bin kazashios-ota 1.1 2 demo/kazashios-ota-1.1.bin
step "two independent observers record a classically signed npm package (Level 1)"
K observe --key obs-a --source npm npm:left-pad 1.3.0 demo/left-pad-1.3.0.tgz --classical-sig 3045022100aa
K observe --key obs-b --source npm npm:left-pad 1.3.0 demo/left-pad-1.3.0.tgz --classical-sig 3045022100aa
step "embargoed patch: sealed with ML-KEM-1024 to the device maker, commitment logged"
K embargo-seal --key acme --to maker kazashios-ota demo/fix-1.2.bin demo/fix-1.2.sealed
K embargo-open --key maker demo/fix-1.2.sealed demo/fix-1.2.opened
step "witnesses cosign the checkpoint (2 of 3)"
K cosign --key w0; K cosign --key w1
step "watcher"
K watch ${OFFLINE:+} $([[ -z "${OFFLINE:-}" ]] && echo --chain)
step "device checks (the 1 h settle rule refuses fresh entries until the challenge window passes)"
for f in kazashios-ota-1.1.bin kazashios-ota-1.1-tampered.bin left-pad-1.3.0.tgz; do K check --dry demo/$f || true; done
K export-web demo/kazashios-ota-1.0.bin demo/kazashios-ota-1.1.bin demo/kazashios-ota-1.1-tampered.bin demo/left-pad-1.3.0.tgz
