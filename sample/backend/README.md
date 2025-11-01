# Vault Signing Backend

This Bun service issues signed payloads that the Move contract verifies before releasing tokens.

## Commands

```bash
bun install
bun run src/server.ts
```

Configuration lives in `.env` (see `.env.example`).

### Environment variables

- `VAULT_ID` – 0x-prefixed Sui object ID for the deployed `Vault`.
- `ED25519_PRIVATE_KEY` – 32-byte hex private key used to sign payloads.
- `ALLOCATIONS_JSON` – optional JSON map of `address: amount` values.
- `CLAIM_EXPIRY_SECONDS` – optional signature TTL (defaults to 300).
- `PORT` – listen port (defaults to 3001).

The service exposes `GET /config` and `POST /claim` as described in the top-level README.
