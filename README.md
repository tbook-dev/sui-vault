# TBook Vault (Sui)

## Introduction

TBook Vault ports a signature-gated “claim what you own” in Sui blockchain. The repository bundles everything you need to reproduce the experience:

- **Move contracts** (`sui_contracts/vault`)
  - `tbook_vault::vault`: shared vault objects, signature-based claims, whitelisted instantiation, and admin controls.
  - `tbook_vault::test_coin`: lightweight faucet token to seed vaults during testing.
- **Bun backend** (`sample/backend`): issues Ed25519-signed claim permits that the contract verifies on-chain.
- **React + Vite frontend** (`sample/frontend`): connects to any Sui wallet (via Mysten Dapp Kit), fetches backend permits, and submits the `claim` transaction.
- **Utility scripts** (`scripts/`): one-shot automation for publishing, configuring, and funding a vault.

## Usage

### Prerequisites

- Sui CLI ≥ 1.56 (`sui --version`)
- Bun ≥ 1.2 (`bun --version`)
- `jq`, `curl`, `openssl` (or another Ed25519 key generator)
- A funded Sui address on your target network (`devnet`, `testnet`, or `mainnet`)

### Quickstart Script

To spin up a complete test vault (publish → whitelist → create → mint → deposit) in one command, export your Ed25519 public key and run:

```bash
export PUBLIC_KEY_HEX=<your_ed25519_public_key_hex>
./scripts/setup_vault.sh
```

Optional overrides: `NETWORK`, `OWNER_ADDRESS`, `FAUCET_AMOUNT`, `GAS_PUBLISH`, `GAS_CALL`, `PACKAGE_DIR`.

The script prints the resulting `PACKAGE_ID`, `WHITELIST_ID`, `VAULT_ID`, `ADMIN_CAP_ID`, and `TREASURY_CAP_ID`, which you can drop straight into the backend and frontend `.env` files.

### Manual Flow (overview)

1. **Build & publish** the Move package (`sui_contracts/vault`).
2. **Whitelist** the address that should own the vault and call `vault::create` with the Ed25519 public key. This emits the shared `Vault<Token>` plus an `AdminCap<Token>`.
3. **Register the signing key** with `set_verification_key` (or rotate it later if needed).
4. **Mint & deposit** tester coins via `test_coin::faucet` and `vault::deposit`.
5. **Run the backend** (`sample/backend`) with env vars:
   ```env
   VAULT_ID=0x...
   ED25519_PRIVATE_KEY=<32-byte hex seed>
   ALLOCATIONS_JSON={"0x...": "1000000000"}
   PORT=3001
   ```
   ```bash
   bun install
   bun run src/server.ts
   ```
6. **Start the frontend** (`sample/frontend`) with matching config:
   ```env
   VITE_BACKEND_URL=http://localhost:3001
   VITE_PACKAGE_ID=0x...
   VITE_VAULT_ID=0x...
   VITE_TOKEN_TYPE=<PACKAGE_ID>::test_coin::TEST_COIN
   VITE_NETWORK=devnet
   ```
   ```bash
   bun install
   bun dev
   ```

Full command breakdown lives in [`docs/deployment.md`](docs/deployment.md).

## Example: CLI Claim Test

Once the backend is running and has an allocation for your address, you can validate the on-chain contract directly from the CLI.

1. Fetch a signed permit:
   ```bash
   curl -s -X POST http://localhost:3001/claim \
     -H 'Content-Type: application/json' \
     -d '{"address": "<YOUR_SUI_ADDRESS>"}' |
     tee claim.json
   ```

2. Extract the response values (vault ID, amount, expiration, signature).

3. Call the Move function:
   ```bash
   sui client call \
     --package <PACKAGE_ID> \
     --module vault \
     --function claim \
     --type-args <PACKAGE_ID>::test_coin::TEST_COIN \
     --args <VAULT_ID> 0x6 <AMOUNT> <EXPIRATION> <SIGNATURE_HEX> \
     --gas-budget 20000000
   ```

If successful, your address now holds the test coin amount specified in the permit.

## Project Layout

```
.
├── sample/
│   ├── backend/        # Bun signing service
│   └── frontend/       # React client with Mysten Dapp Kit
├── docs/
│   └── deployment.md   # Detailed devnet/testnet walkthrough
├── scripts/
│   └── setup_vault.sh  # Automated provisioning helper
└── sui_contracts/
    └── vault/
        ├── Move.toml
        └── sources/
            ├── vault.move      # Core vault module (previously airdrop.move)
            └── test_coin.move  # Faucet token module
```

## Key Links

- Scripted setup: [`scripts/setup_vault.sh`](scripts/setup_vault.sh)
- Manual deployment guide: [`docs/deployment.md`](docs/deployment.md)
- Vault contract entry point: [`sui_contracts/vault/sources/vault.move`](sui_contracts/vault/sources/vault.move)

Happy hacking—and PRs welcome!
