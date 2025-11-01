# Devnet/Testnet Deployment Guide

This guide walks through deploying the Sui vault package to devnet or testnet, minting the bundled test coin, and wiring up the backend/frontend demo for manual testing.

## Prerequisites

- [Sui CLI](https://docs.sui.io/guides/developer/setup) installed (`sui --version`)
- A wallet configured for the target network (`devnet` or `testnet`) with enough SUI for gas
- Bun installed for running the backend and frontend demos

To generate an Ed25519 keypair, you can use `openssl`:

```bash
openssl genpkey -algorithm Ed25519 -out ed25519.pem

openssl pkey -in ed25519.pem -outform DER | tail -c 32 | xxd -p -c 64 > private.hex

openssl pkey -in ed25519.pem -pubout -outform DER | tail -c 32 | xxd -p -c 64 > public.hex
```

## 1. Build the Move package

```bash
cd sui_contracts/vault
sui move build
```

Fix any compiler errors before continuing.

## 2. Connect CLI to the desired network

```bash
sui client switch --env devnet   # or testnet
sui client active-address        # confirm the deploying account
```

Fund the active address if needed using the [official faucet](https://docs.sui.io/build/faucet).

## 3. Publish the package

```bash
sui client publish --gas-budget 500000000
```

The command outputs:

- `PackageID`
- `Created Objects`, including:
  - `0x...::vault::Whitelist` (shared whitelist controller)
  - `0x...::vault::Vault<TestCoin>` (shared object)
  - `0x...::vault::AdminCap<TestCoin>` (owned by publisher)
  - `0x...::test_coin::TreasuryCap<TestCoin>`
  - `0x...::test_coin::CoinMetadata<TestCoin>`

Record the package ID, the `Whitelist` shared object ID, the `Vault` shared object ID, and the `AdminCap` / `TreasuryCap` IDs—they are needed in later steps.

## 4. Create a vault instance

Publishing only deploys bytecode—the shared vault object is produced by calling `create`. For each token you plan to distribute:

1. Whitelist the creator address (only the whitelist manager—initially the publisher—can do this):

   ```bash
   sui client call \
     --package <PACKAGE_ID> \
     --module vault \
     --function whitelist_add \
     --args <WHITELIST_ID> <ADDRESS_TO_ALLOW> \
     --gas-budget 20000000
   ```

2. Instantiate the vault:

   ```bash
   sui client call \
     --package <PACKAGE_ID> \
     --module vault \
     --function create \
     --type-args <PACKAGE_ID>::test_coin::TEST_COIN \
     --args <WHITELIST_ID> <OWNER_ADDRESS> 0x<PUBLIC_KEY_HEX> \
     --gas-budget 50000000
   ```

Arguments:

- `<WHITELIST_ID>` – the shared whitelist object created during publish.
- `<OWNER_ADDRESS>` – receives the `AdminCap<TEST_COIN>` and controls deposits/withdrawals.
- `0x<PUBLIC_KEY_HEX>` – Ed25519 public key used to verify backend signatures (can be rotated later with `set_verification_key`).

The call emits two objects: a shared `Vault<TEST_COIN>` and an `AdminCap<TEST_COIN>` owned by `<OWNER_ADDRESS>`.
Record the whitelist, vault, and admin-cap IDs—they will be referenced as `<WHITELIST_ID>`, `<VAULT_ID>`, and `<ADMIN_CAP_ID>` in later steps.

## 5. Register the vault signer key

The backend prints a public key derived from `ED25519_PRIVATE_KEY`. After starting the backend (see section 7) copy the hex key and run:

```bash
sui client call \
  --package <PACKAGE_ID> \
  --module vault \
  --function set_verification_key \
  --type-args <PACKAGE_ID>::test_coin::TEST_COIN \
  --args <ADMIN_CAP_ID> <VAULT_ID> 0x<PUBLIC_KEY_HEX> \
  --gas-budget 50000000
```

## 6. Mint the bundled test token

You now own the `TreasuryCap<TestCoin>` object. Mint a test allocation (example: 1,000 tokens with 9 decimals):

```bash
sui client call \
  --package <PACKAGE_ID> \
  --module test_coin \
  --function faucet \
  --args <TREASURY_CAP_ID> 1000000000 \
  --gas-budget 50000000
```

The command mints coins to your address. You can mint directly to the vault by replacing the faucet with `mint` and specifying the shared vault object (or another recipient address).

> Tip: `scripts/setup_vault.sh` automates steps 3–7. Export `PUBLIC_KEY_HEX` (and optionally `NETWORK`, `OWNER_ADDRESS`, etc.), then run the script from the repo root.

## 7. Deposit test tokens into the vault

Use the minted coin object ID from the previous step:

```bash
sui client call \
  --package <PACKAGE_ID> \
  --module vault \
  --function deposit \
  --type-args <PACKAGE_ID>::test_coin::TEST_COIN \
  --args <ADMIN_CAP_ID> <VAULT_ID> <COIN_OBJECT_ID> \
  --gas-budget 100000000
```

Repeat deposits as needed to top up the vault. You can pause/unpause the vault with `set_paused` if required.

## 8. Run the backend signer

```bash
cd demo/backend
cp .env.example .env
```

Populate `.env` with:

- `VAULT_ID=<VAULT_SHARED_OBJECT>`
- `ED25519_PRIVATE_KEY=<32-byte hex secret seed>`
- `ALLOCATIONS_JSON={"0xYourAddress": "100000000"}` (adjust amounts as needed)
- Optional overrides (`CLAIM_EXPIRY_SECONDS`, `PORT`)

After editing `.env`:

```bash
bun install
bun run src/server.ts
```

The service displays its derived public key (use it in step 5) and exposes `/config` and `/claim` endpoints.

## 9. Configure and run the frontend

```bash
cd demo/frontend
cp .env.example .env
```

Set the following in `.env`:

- `VITE_BACKEND_URL=http://localhost:3001`
- `VITE_PACKAGE_ID=<PACKAGE_ID>`
- `VITE_VAULT_ID=<VAULT_SHARED_OBJECT>`
- `VITE_TOKEN_TYPE=<PACKAGE_ID>::test_coin::TEST_COIN`
- `VITE_NETWORK=devnet` (or testnet)

Then start the dev server:

```bash
bun install
bun dev
```

Open the printed URL, connect a wallet (choose the same network), and click **Claim**. If the backend has an allocation for your address the UI submits the `vault::claim` transaction.

## 10. Verify on-chain state

Use the Sui CLI or explorers to inspect:

- `sui client object <VAULT_ID>` for vault balance and claimed map
- Transaction digests from the frontend (displayed after claiming)
- Events emitted (`ClaimEvent`, `DepositEvent`, `WithdrawEvent`)

## Switching between networks

Repeat the same flow for `testnet` by switching environments in step 2 and using testnet funding sources. All commands remain the same; only package/object IDs change after publishing.
