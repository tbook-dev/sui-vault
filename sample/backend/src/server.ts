import { serve } from 'bun';
import { bcs } from '@mysten/bcs';
import { getPublicKey, sign } from '@noble/ed25519';

type Allocation = {
	amount: bigint;
	expiresInSeconds: number;
};

type ClaimRequest = {
	address: string;
};

type ClaimResponse = {
	vaultId: string;
	recipient: string;
	amount: string;
	expiration: number;
	signature: string;
	publicKey: string;
	payloadHex: string;
};

const PORT = Number(process.env.PORT ?? 3001);
const VAULT_ID = expectEnv('VAULT_ID');
const PRIVATE_KEY_HEX = expectEnv('ED25519_PRIVATE_KEY');
const ALLOCATION_SECONDS = Number(process.env.CLAIM_EXPIRY_SECONDS ?? 300);

const privateKey = hexToBytes(PRIVATE_KEY_HEX);
if (privateKey.length !== 32) {
	throw new Error('ED25519 private key must be 32 bytes hex encoded');
}

const publicKey = await getPublicKey(privateKey);
const normalizedVaultId = normalizeSuiAddress(VAULT_ID);
const ClaimPermit = bcs.struct('ClaimPermit', {
	vault_id: bcs.bytes(32),
	recipient: bcs.bytes(32),
	amount: bcs.u64(),
	expiration: bcs.u64(),
});

const allocations = new Map<string, Allocation>(
	Object.entries(getAllocationsFromEnv()).map(([address, amount]) => [
		normalizeSuiAddress(address),
		{
			amount: BigInt(amount),
			expiresInSeconds: ALLOCATION_SECONDS,
		},
	]),
);

serve({
	port: PORT,
	async fetch(request) {
		if (request.method === 'OPTIONS') {
			return cors(new Response(null, { status: 204 }));
		}

		const url = new URL(request.url);
		if (url.pathname === '/health') {
			return cors(json({ status: 'ok' }));
		}

		if (url.pathname === '/config' && request.method === 'GET') {
			return cors(
				json({
					vaultId: normalizedVaultId,
					publicKey: toHex(publicKey),
					expirySeconds: ALLOCATION_SECONDS,
					knownRecipients: Array.from(allocations.keys()),
				}),
			);
		}

		if (url.pathname === '/claim' && request.method === 'POST') {
			return cors(await handleClaim(request));
		}

		return cors(new Response('Not found', { status: 404 }));
	},
});

async function handleClaim(request: Request): Promise<Response> {
	let body: ClaimRequest;
	try {
		body = (await request.json()) as ClaimRequest;
	} catch {
		return json({ error: 'Invalid JSON payload' }, 400);
	}

	if (!body.address) {
		return json({ error: 'address is required' }, 400);
	}

	const recipient = normalizeSuiAddress(body.address);
	const entry = allocations.get(recipient);

	if (!entry) {
		return json({ error: 'No allocation for address' }, 404);
	}

	const expiration = Math.floor(Date.now() / 1000) + entry.expiresInSeconds;
	const payload = ClaimPermit.serialize({
		vault_id: hexToBytes(normalizedVaultId),
		recipient: hexToBytes(recipient),
		amount: entry.amount,
		expiration: BigInt(expiration),
	}).toBytes();

	const signature = await sign(payload, privateKey);
	const response: ClaimResponse = {
		vaultId: normalizedVaultId,
		recipient,
		amount: entry.amount.toString(),
		expiration,
		signature: toHex(signature),
		publicKey: toHex(publicKey),
		payloadHex: toHex(payload),
	};

	return json(response);
}

function hexToBytes(hex: string): Uint8Array {
	let value = hex.startsWith('0x') ? hex.slice(2) : hex;
	if (!/^[0-9a-fA-F]*$/.test(value)) {
		throw new Error(`Invalid hex string: ${hex}`);
	}
	if (value.length % 2 !== 0) {
		value = `0${value}`;
	}

	const bytes = new Uint8Array(value.length / 2);
	for (let i = 0; i < bytes.length; i += 1) {
		bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

function toHex(bytes: Uint8Array): string {
	return `0x${Array.from(bytes)
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('')}`;
}

function normalizeSuiAddress(input: string): string {
	let hex = input.trim().toLowerCase();
	if (hex.startsWith('0x')) {
		hex = hex.slice(2);
	}
	if (!/^[0-9a-f]+$/.test(hex)) {
		throw new Error(`Address ${input} contains non-hex characters`);
	}
	if (hex.length > 64) {
		throw new Error(`Address ${input} is too long`);
	}
	return `0x${hex.padStart(64, '0')}`;
}

function expectEnv(key: string): string {
	const value = process.env[key];
	if (!value) {
		throw new Error(`Missing required environment variable ${key}`);
	}
	return value;
}

function getAllocationsFromEnv(): Record<string, string> {
	const raw = process.env.ALLOCATIONS_JSON;
	if (!raw) {
		return {
			'0x3': '1000000000',
			'0x4': '500000000',
		};
	}
	try {
		const parsed = JSON.parse(raw) as Record<string, string | number>;
		return Object.fromEntries(
			Object.entries(parsed).map(([addr, amount]) => [addr, amount.toString()]),
		);
	} catch (error) {
		throw new Error(`Failed to parse ALLOCATIONS_JSON: ${(error as Error).message}`);
	}
}

function cors(response: Response): Response {
	const headers = new Headers(response.headers);
	headers.set('Access-Control-Allow-Origin', '*');
	headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
	headers.set('Access-Control-Allow-Headers', 'Content-Type');
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function json(data: unknown, status = 200): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

console.log(
	`Vault backend listening on http://localhost:${PORT} for contract ${normalizedVaultId}`,
);
