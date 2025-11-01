#!/usr/bin/env bash
set -euo pipefail

require() {
  if [ -z "${!1:-}" ]; then
    echo "Missing required env var: $1" >&2
    exit 1
  fi
}

command -v jq >/dev/null || { echo "jq is required"; exit 1; }

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACKAGE_DIR="${PACKAGE_DIR:-$ROOT_DIR/sui_contracts/vault}"
NETWORK="${NETWORK:-testnet}"
GAS_PUBLISH="${GAS_PUBLISH:-500000000}"
GAS_CALL="${GAS_CALL:-20000000}"
FAUCET_AMOUNT="${FAUCET_AMOUNT:-1000000000}"

require PUBLIC_KEY_HEX

sui client switch --env "$NETWORK" >/dev/null
ACTIVE_ADDR="$(sui client active-address)"
OWNER_ADDRESS="${OWNER_ADDRESS:-$ACTIVE_ADDR}"
WHITELIST_MANAGER="${WHITELIST_MANAGER:-$ACTIVE_ADDR}"

echo "Active address: $ACTIVE_ADDR"
echo "Package dir: $PACKAGE_DIR"

pushd "$PACKAGE_DIR" >/dev/null
sui move build >/dev/null

PUBLISH_JSON="$(sui client publish --gas-budget "$GAS_PUBLISH" --json)"
PACKAGE_ID="$(echo "$PUBLISH_JSON" | jq -r '.objectChanges[] | select(.type=="published") | .packageId')"
WHITELIST_ID="$(echo "$PUBLISH_JSON" | jq -r '.objectChanges[] | select(.type=="created" and (.objectType|test("::vault::Whitelist$"))) | .objectId')"
TREASURY_CAP_ID="$(echo "$PUBLISH_JSON" | jq -r '.objectChanges[] | select(.type=="created" and (.objectType|test("::coin::TreasuryCap<.+>$"))) | .objectId')"

echo "Published package: $PACKAGE_ID"
echo "Whitelist object: $WHITELIST_ID"
echo "Treasury cap: $TREASURY_CAP_ID"

sui client call \
  --package "$PACKAGE_ID" \
  --module vault \
  --function whitelist_add \
  --args "$WHITELIST_ID" "$OWNER_ADDRESS" \
  --gas-budget "$GAS_CALL" \
  --json >/dev/null

CREATE_JSON="$(sui client call \
  --package "$PACKAGE_ID" \
  --module vault \
  --function create \
  --type-args "$PACKAGE_ID::test_coin::TEST_COIN" \
  --args "$WHITELIST_ID" "$OWNER_ADDRESS" "0x${PUBLIC_KEY_HEX#0x}" \
  --gas-budget "$GAS_CALL" \
  --json)"

VAULT_ID="$(echo "$CREATE_JSON" | jq -r '.objectChanges[] | select(.type=="created" and (.objectType|test("::vault::Vault<.+>$"))) | .objectId')"
ADMIN_CAP_ID="$(echo "$CREATE_JSON" | jq -r '.objectChanges[] | select(.type=="created" and (.objectType|test("::vault::AdminCap<.+>$"))) | .objectId')"

echo "Vault object: $VAULT_ID"
echo "Admin cap: $ADMIN_CAP_ID"

sui client call \
  --package "$PACKAGE_ID" \
  --module vault \
  --function set_verification_key \
  --type-args "$PACKAGE_ID::test_coin::TEST_COIN" \
  --args "$ADMIN_CAP_ID" "$VAULT_ID" "0x${PUBLIC_KEY_HEX#0x}" \
  --gas-budget "$GAS_CALL" \
  --json >/dev/null

FAUCET_JSON="$(sui client call \
  --package "$PACKAGE_ID" \
  --module test_coin \
  --function faucet \
  --args "$TREASURY_CAP_ID" "$FAUCET_AMOUNT" \
  --gas-budget "$GAS_CALL" \
  --json)"

COIN_ID="$(echo "$FAUCET_JSON" | jq -r '.objectChanges[] | select(.type=="created" and (.objectType|test("::coin::Coin<.+>$"))) | .objectId')"

sui client call \
  --package "$PACKAGE_ID" \
  --module vault \
  --function deposit \
  --type-args "$PACKAGE_ID::test_coin::TEST_COIN" \
  --args "$ADMIN_CAP_ID" "$VAULT_ID" "$COIN_ID" \
  --gas-budget "$GAS_CALL" \
  --json >/dev/null

popd >/dev/null

cat <<EOF
Setup complete.

Summary:
  Package ID:    $PACKAGE_ID
  Whitelist ID:  $WHITELIST_ID
  Vault ID:      $VAULT_ID
  AdminCap ID:   $ADMIN_CAP_ID
  Treasury Cap:  $TREASURY_CAP_ID

Backend env:
  VAULT_ID=$VAULT_ID
  ED25519_PUBLIC_KEY=$PUBLIC_KEY_HEX
EOF
