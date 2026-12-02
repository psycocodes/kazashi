#!/usr/bin/env bash
# One device, in order, against the live log: state carries forward (stored checkpoint, minimum version).
# Then refresh web/public/data.json, PROOF.md and the public log snapshot.
set -uo pipefail
cd "$(dirname "$0")/.."
export KAZASHI_REPO=$PWD KAZASHI_HOME=${KAZASHI_HOME:-$PWD/.kazashi}
K=./target/release/kazashi
rm -f "$KAZASHI_HOME/device.json"   # a fresh device
for f in kazashios-ota-1.1.bin kazashios-ota-1.0.bin kazashios-ota-1.1-tampered.bin left-pad-1.3.0.tgz left-pad-1.3.1-forged.tgz fix-1.2.bin; do
  $K check demo/$f
done
$K watch --chain
$K export-web demo/kazashios-ota-1.1.bin demo/kazashios-ota-1.0.bin demo/kazashios-ota-1.1-tampered.bin demo/left-pad-1.3.0.tgz demo/left-pad-1.3.1-forged.tgz demo/fix-1.2.bin
python3 scripts/proof.py
mkdir -p log && cp "$KAZASHI_HOME/log.json" "$KAZASHI_HOME/policy.json" log/
cp "$KAZASHI_HOME/log.json" "$KAZASHI_HOME/policy.json" web/public/   
