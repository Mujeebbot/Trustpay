#!/usr/bin/env bash
# Deploys a fresh contract to TESTNET with throwaway accounts and exercises it. Run from the project root.
set -euo pipefail
WASM=contracts/escrow/target/wasm32v1-none/release/escrow.wasm
TOKEN=CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
N="--network testnet"; R=$(date +%s)
[ "$(stellar contract id asset --asset native $N)" = "$TOKEN" ] || { echo "Token address mismatch"; exit 1; }
for who in client free res back; do stellar keys generate "$who$R" $N --fund; done
C=client$R; F=free$R; A=res$R; B=back$R
CID=$(stellar contract deploy --wasm "$WASM" --source-account $C $N -- --token $TOKEN)
echo "CONTRACT $CID"

inv() { local who=$1; shift; stellar contract invoke --id "$CID" --source-account "$who" $N -- "$@"; }
rejects() { local code=$1 out; shift
  if out=$(inv "$@" 2>&1); then echo "FAIL: accepted: $*"; exit 1; fi
  grep -q "#$code" <<<"$out" || { echo "FAIL: wrong error for $*: $out"; exit 1; }
  echo "OK rejected #$code: $2"; }

fetched=$(mktemp); stellar contract fetch --id "$CID" $N --out-file "$fetched"
cmp "$WASM" "$fetched" && echo "OK deployed code matches local build"
inv $C get_token | grep -q $TOKEN && echo "OK token address"

FAR=$((R+86400)); SOON=$(($(date +%s)+300)); X=100000000 # 10 XLM
H=$(printf rehearsal | sha256sum | cut -c1-64)
# --backup is Option<Address>: the CLI requires JSON there (a quoted address), unlike plain Address arguments.
BACKUP_JSON="\"$(stellar keys address $B)\""
ID=$(inv $C create --client $C --freelancer $F --resolver $A --backup "$BACKUP_JSON" --terms $H --total 400000000 \
  --inputs "[{\"amount\":\"$X\",\"deadline\":$FAR},{\"amount\":\"$X\",\"deadline\":$FAR},{\"amount\":\"$X\",\"deadline\":$FAR},{\"amount\":\"$X\",\"deadline\":$SOON}]" | tr -d '"')
inv $F accept --id $ID
inv $C fund --id $ID --amount 400000000
rejects 3 $C fund --id $ID --amount 400000000
rejects 4 $C claim_missed --id $ID --index 3

inv $F submit --id $ID --index 0 --evidence $H
rejects 4 $F claim_inactive --id $ID --index 0
inv $C approve --id $ID --index 0
rejects 3 $C approve --id $ID --index 0

for i in 1 2; do inv $F submit --id $ID --index $i --evidence $H; inv $C dispute --id $ID --index $i --caller $C; done
rejects 4 $B resolve --id $ID --index 1 --caller $B --release true
inv $A resolve --id $ID --index 1 --caller $A --release true

CONTRACT_ID=$CID AGREEMENT_ID=$ID INDEX=2 TO_FREELANCER=40000000 \
CLIENT_SECRET=$(stellar keys secret $C) FREELANCER_SECRET=$(stellar keys secret $F) node frontend/scripts/settle.mjs

while [ "$(date +%s)" -le $((SOON+30)) ]; do sleep 10; done
inv $C claim_missed --id $ID --index 3
rejects 3 $C claim_missed --id $ID --index 3
stellar contract invoke --id "$CID" --source-account $C $N --send=yes -- extend --id $ID
inv $C get --id $ID
LEFT=$(stellar contract invoke --id $TOKEN --source-account $C $N -- balance --id "$CID" | tr -d '"')
[ "$LEFT" = "0" ] && echo "PASS: contract balance is 0" || { echo "FAIL: balance $LEFT"; exit 1; }
