#!/usr/bin/env bash
# Hybrid-sign (secp256k1 + ML-DSA-87) and broadcast any qorechaind tx command on diana.
# usage: scripts/qtx.sh tx rdk post-data kazashi-1 @pack.bin
set -euo pipefail
Q=${QORECHAIND:-$HOME/qorechain/qorechaind}
FROM=${KAZASHI_FROM:-operator}; PQC=${KAZASHI_PQC:-operator-pqc}
NET=(--chain-id qorechain-diana --node ${QORE_RPC:-https://rpc-testnet.qore.host:443})
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT
"$Q" "$@" --from "$FROM" "${NET[@]}" --gas ${GAS:-800000} --fees ${FEES:-800000uqor} --generate-only > "$tmp"
out=$("$Q" tx pqc cosign "$tmp" --from "$FROM" --pqc-key "$PQC" "${NET[@]}" -y -o json)
echo "$out" >&2
hash=$(echo "$out" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d.get("code",0)==0, d.get("raw_log"); print(d["txhash"])')
# wait for inclusion, fail loudly on a DeliverTx error
for _ in $(seq 30); do
  r=$("$Q" q tx "$hash" --node ${QORE_RPC:-https://rpc-testnet.qore.host:443} -o json 2>/dev/null) && {
    echo "$r" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["code"]==0, d["raw_log"]; print(d["height"])' >&2; echo "$hash"; exit 0; }
  sleep 2
done
echo "tx $hash not found after 60s" >&2; exit 1
