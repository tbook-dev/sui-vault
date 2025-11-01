# Vault Frontend

React + Vite UI that connects to Sui wallets via `@mysten/dapp-kit`, fetches signed payloads from the backend, and executes the `vault::claim` Move call.

## Commands

```bash
bun install
bun dev
```

### Environment variables

Copy `.env.example` to `.env` and fill in:

- `VITE_BACKEND_URL` – backend origin (e.g. `http://localhost:3001`).
- `VITE_PACKAGE_ID` – Move package ID containing `tbook_vault::vault`.
- `VITE_VAULT_ID` – shared `Vault` object ID.
- `VITE_TOKEN_TYPE` – fully-qualified coin type (e.g. `0x2::sui::SUI`).
- `VITE_NETWORK` – Sui network (`testnet`, `devnet`, or `mainnet`).

Visit the app at `http://localhost:5173`, connect your wallet, and press **Claim** to execute the flow end-to-end.
