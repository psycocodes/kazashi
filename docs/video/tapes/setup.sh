# Sourced (hidden) at the start of every tape. Read-only: it never writes to the repo and never sends
# a transaction. It needs no secrets.
cd "$(git rev-parse --show-toplevel)" || return 1
export KAZASHI_REPO=$PWD
# A fresh device with its own scratch state, so the repo's .kazashi/ is never touched.
export KAZASHI_HOME=$(mktemp -d)
cp -r .kazashi/. "$KAZASHI_HOME/" && rm -f "$KAZASHI_HOME/device.json"
export PATH="$PWD/target/release:$PATH"
# `rollup.mjs receipt` rewrites chain/receipt-2.json, so the node commands run in a copy of chain/.
export STAGE=$(mktemp -d)
cp -r chain "$STAGE/"
# Read-only lookups of the testnet transactions listed in PROOF.md.
API=https://api-testnet.qore.host/cosmos/tx/v1beta1/txs
tx() { curl -s "$API/$1" | jq -r '.tx_response | "\(.txhash[0:16])…  height \(.height)  code \(.code)  \(if .code == 0 then "included" else .raw_log | sub(".*: "; "refused: ") end)"'; }
fraud() { curl -s "$API/$1" | jq -r '.tx_response | "\(.txhash[0:16])…  height \(.height)  " + (.events[] | select(.type == "rdk_fraud_upheld") | .attributes | map({(.key): .value}) | add | "fraud upheld on batch \(.batch_index)\n    challenger \(.challenger)\n    slashed    \(.slashed)")'; }
# PROOF.md §1: withdrawal #0 of batch 0, paid; then the same withdrawal again, refused.
WITHDRAW=B9B8C141FC2F8946F9C7992DD9D37285E81F3E56A299024D5C65A78F22246190
WITHDRAW_AGAIN=CAA492CD2B078ED9A6255CD3F3C399628AD0D0FBAFA5EA3229B4F56EFEFC3B3C
# PROOF.md §3: wrong batch 3; the independent watchtower's challenge; our wrong batch + our 4,930 B fraud proof.
WRONG_BATCH=51284906F60B5C05AFF20B8C4CCE09E3773099BD90939D947C0D325540AF8DCC
THEIR_CHALLENGE=F755624D2E3F18D1C54A6DC4BE697B1AAF5D7B25F1C2FA8C29DA313001362946
OUR_FRAUD_PROOF=99A3189B434DBCDBF0BDB8C6A9D419152CC3BA07A74E370D1AEBBB8E037F1D0E
PS1='\[\e[38;5;242m\]$\[\e[0m\] '
