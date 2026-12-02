#!/usr/bin/env bash
# Offline Q-Day simulation: same checker, a local log where the sunset entry has been posted.
# Writes web/public/qday.json. Nothing here touches QoreChain.
set -euo pipefail
cd "$(dirname "$0")/.."
export KAZASHI_HOME=$(mktemp -d) KAZASHI_REPO=$PWD
cargo build -q --release -p kazashi-cli
K() { ./target/release/kazashi --offline "$@" >/dev/null; }
for k in acme obs-a obs-b w0 w1 w2 switch; do K keygen $k; done
K trust vendor acme; K trust observer obs-a --operator op-a; K trust observer obs-b --operator op-b
for w in w0 w1 w2; do K trust witness $w; done; K trust switch switch
d=$KAZASHI_HOME/art; mkdir -p $d
printf 'KazashiOS OTA 2.0, ML-DSA-87 signed\n' > $d/kazashios-ota-2.0.bin
printf 'left-pad 1.3.0 tarball\n' > $d/left-pad-1.3.0.tgz
printf 'tiny-lib 0.1.0, seen by one observer only\n' > $d/tiny-lib-0.1.0.tgz
printf 'left-pad 1.3.1, forged with a broken ECDSA key after Q-Day\n' > $d/left-pad-1.3.1-forged.tgz
K release --key acme kazashios-ota 2.0 1 $d/kazashios-ota-2.0.bin
K observe --key obs-a --source npm npm:left-pad 1.3.0 $d/left-pad-1.3.0.tgz
K observe --key obs-b --source npm npm:left-pad 1.3.0 $d/left-pad-1.3.0.tgz
K observe --key obs-a --source npm npm:tiny-lib 0.1.0 $d/tiny-lib-0.1.0.tgz
K sunset --key switch
K observe --key obs-a --source npm npm:left-pad 1.3.1 $d/left-pad-1.3.1-forged.tgz
K observe --key obs-b --source npm npm:left-pad 1.3.1 $d/left-pad-1.3.1-forged.tgz
K cosign --key w0; K cosign --key w2
KAZASHI_NOW=$(( $(date +%s) + 7200 )) ./target/release/kazashi export-web --out web/public/qday.json $d/*
rm -rf "$KAZASHI_HOME"
