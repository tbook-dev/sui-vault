import { useEffect, useMemo, useState } from 'react';
import {
	ConnectButton,
	useCurrentAccount,
	useSignAndExecuteTransaction,
} from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui.js/transactions';
import './App.css';

const CLOCK_OBJECT_ID = '0x6';

const defaultBackend = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3001';
const defaultPackageId = import.meta.env.VITE_PACKAGE_ID ?? '';
const defaultVaultId = import.meta.env.VITE_VAULT_ID ?? '';
const defaultTokenType = import.meta.env.VITE_TOKEN_TYPE ?? '0x2::sui::SUI';

type BackendConfig = {
	vaultId: string;
	publicKey: string;
	expirySeconds: number;
	knownRecipients: string[];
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

type ClaimResult = {
	digest?: string;
	effects?: string;
	claim: ClaimResponse;
};

export default function App() {
	const { currentAccount } = useCurrentAccount();
	const { mutateAsync: signAndExecuteTransaction } = useSignAndExecuteTransaction();

	const [backendUrl, setBackendUrl] = useState(defaultBackend);
	const [packageId, setPackageId] = useState(defaultPackageId);
	const [vaultId, setVaultId] = useState(defaultVaultId);
	const [tokenType, setTokenType] = useState(defaultTokenType);

	const [backendConfig, setBackendConfig] = useState<BackendConfig | null>(null);
	const [backendStatus, setBackendStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
	const [backendError, setBackendError] = useState<string | null>(null);

	const [isClaiming, setIsClaiming] = useState(false);
	const [claimError, setClaimError] = useState<string | null>(null);
	const [claimResult, setClaimResult] = useState<ClaimResult | null>(null);

	const normalizedBackendUrl = useMemo(() => backendUrl.replace(/\/$/, ''), [backendUrl]);

	useEffect(() => {
		if (!normalizedBackendUrl) {
			setBackendStatus('idle');
			setBackendConfig(null);
			return;
		}

		let cancelled = false;
		setBackendStatus('loading');
		setBackendError(null);

		fetch(`${normalizedBackendUrl}/config`)
			.then(async (response) => {
				if (!response.ok) {
					throw new Error(`Backend responded with ${response.status}`);
				}
				const data = (await response.json()) as BackendConfig;
				if (!cancelled) {
					setBackendStatus('loaded');
					setBackendConfig(data);
					if (!vaultId && data.vaultId) {
						setVaultId(data.vaultId);
					}
				}
			})
			.catch((error: unknown) => {
				if (!cancelled) {
					setBackendStatus('error');
					setBackendConfig(null);
					setBackendError((error as Error).message);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [normalizedBackendUrl, vaultId]);

	const handleClaim = async () => {
		if (!currentAccount) {
			setClaimError('Connect a Sui wallet first.');
			return;
		}
		if (!packageId) {
			setClaimError('Package ID is required.');
			return;
		}
		if (!vaultId) {
			setClaimError('Vault object ID is required.');
			return;
		}
		if (!tokenType) {
			setClaimError('Token type is required.');
			return;
		}

		setIsClaiming(true);
		setClaimError(null);

		try {
			const response = await fetch(`${normalizedBackendUrl}/claim`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ address: currentAccount.address }),
			});

			const payload = (await response.json()) as ClaimResponse | { error: string };

			if (!response.ok) {
				throw new Error((payload as { error?: string }).error ?? 'Claim API failed');
			}

			const claim = payload as ClaimResponse;
			const signatureBytes = Array.from(hexToBytes(claim.signature));

			const tx = new Transaction();
			tx.moveCall({
				target: `${packageId}::vault::claim`,
				typeArguments: [tokenType],
				arguments: [
					tx.object(claim.vaultId || vaultId),
					tx.object(CLOCK_OBJECT_ID),
					tx.pure.u64(BigInt(claim.amount)),
					tx.pure.u64(claim.expiration),
					tx.pure.vector('u8', signatureBytes),
				],
			});

			const result = await signAndExecuteTransaction({
				transaction: tx,
			});

			setClaimResult({
				digest: 'digest' in result ? result.digest : undefined,
				effects: 'effects' in result ? result.effects?.bcs : undefined,
				claim,
			});
		} catch (error) {
			setClaimError((error as Error).message);
		} finally {
			setIsClaiming(false);
		}
	};

	return (
		<div className="app">
			<header className="header">
				<h1>Sui Vault Demo</h1>
				<p>Connect your wallet, fetch a signed claim payload, and execute the Move contract.</p>
				<ConnectButton />
			</header>

			<section className="panel">
				<h2>Configuration</h2>
				<div className="form-grid">
					<label>
						Backend URL
						<input
							type="text"
							value={backendUrl}
							onChange={(event) => setBackendUrl(event.target.value)}
						/>
					</label>
					<label>
						Package ID
						<input
							type="text"
							value={packageId}
							onChange={(event) => setPackageId(event.target.value.trim())}
						/>
					</label>
					<label>
						Vault Object ID
						<input
							type="text"
							value={vaultId}
							onChange={(event) => setVaultId(event.target.value.trim())}
						/>
					</label>
					<label>
						Token Type
						<input
							type="text"
							value={tokenType}
							onChange={(event) => setTokenType(event.target.value.trim())}
						/>
					</label>
				</div>

				<div className="status">
					<span>Status: {backendStatus}</span>
					{backendError && <span className="error">{backendError}</span>}
				</div>
				{backendConfig && (
					<div className="card">
						<p>
							Backend public key: <code>{backendConfig.publicKey}</code>
						</p>
						<p>Signature expiry: {backendConfig.expirySeconds} seconds</p>
						{backendConfig.knownRecipients.length > 0 && (
							<p>
								Known recipients:
								<code>{backendConfig.knownRecipients.join(', ')}</code>
							</p>
						)}
					</div>
				)}
			</section>

			<section className="panel">
				<h2>Claim Tokens</h2>
				<button type="button" onClick={handleClaim} disabled={isClaiming || !currentAccount}>
					{isClaiming ? 'Claiming…' : 'Claim'}
				</button>
				{claimError && <p className="error">{claimError}</p>}
				{claimResult && (
					<div className="card">
						<h3>Latest claim</h3>
						<p>
							Digest: <code>{claimResult.digest ?? 'submitted'}</code>
						</p>
						<p>
							Amount: <strong>{claimResult.claim.amount}</strong>
						</p>
						<p>
							Expires at: {new Date(claimResult.claim.expiration * 1000).toLocaleString()}
						</p>
						<p>
							Payload: <code>{claimResult.claim.payloadHex}</code>
						</p>
						<p>
							Signature: <code>{claimResult.claim.signature}</code>
						</p>
					</div>
				)}
			</section>
		</div>
	);
}

function hexToBytes(hex: string): Uint8Array {
	let value = hex.startsWith('0x') ? hex.slice(2) : hex;
	if (value.length % 2 !== 0) {
		value = `0${value}`;
	}
	const bytes = new Uint8Array(value.length / 2);
	for (let i = 0; i < bytes.length; i += 1) {
		bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}
