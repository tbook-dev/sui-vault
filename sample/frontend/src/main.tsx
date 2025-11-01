import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import '@mysten/dapp-kit/dist/index.css';
import {
	SuiClientProvider,
	WalletProvider,
	createNetworkConfig,
} from '@mysten/dapp-kit';

const { networkConfig, listedActions } = createNetworkConfig({
	testnet: { url: 'https://fullnode.testnet.sui.io' },
	devnet: { url: 'https://fullnode.devnet.sui.io' },
	mainnet: { url: 'https://fullnode.mainnet.sui.io' },
});

const defaultNetwork = (import.meta.env.VITE_NETWORK as keyof typeof networkConfig | undefined) ?? 'testnet';

ReactDOM.createRoot(document.getElementById('root')!).render(
	React.createElement(React.StrictMode, null,
		React.createElement(
			SuiClientProvider,
			{ networks: networkConfig, defaultNetwork, actions: listedActions },
			React.createElement(WalletProvider, { autoConnect: true }, React.createElement(App)),
		),
	),
);
