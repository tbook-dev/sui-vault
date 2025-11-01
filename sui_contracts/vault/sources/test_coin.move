#[allow(duplicate_alias, lint(public_entry))]
module tbook_vault::test_coin;

use std::option;
use sui::coin::{Self as coin, Coin, TreasuryCap};
use sui::transfer;
use sui::tx_context::TxContext;
use sui::url::Url;

/// Coin type and one-time witness used during publish.
public struct TEST_COIN has drop {}

const SYMBOL: vector<u8> = b"TST";
const NAME: vector<u8> = b"Sui Vault Test Coin";
const DESCRIPTION: vector<u8> = b"Utility token minted solely for exercising the tbook_vault contract.";
const DECIMALS: u8 = 9;
const E_AMOUNT_ZERO: u64 = 1;

/// Module initializer invoked automatically after publish. Sends the new
/// `TreasuryCap<TEST_COIN>` to the publisher account so they can mint for tests.
fun init(witness: TEST_COIN, ctx: &mut TxContext) {
    let (treasury_cap, metadata) = coin::create_currency<TEST_COIN>(
        witness,
        DECIMALS,
        SYMBOL,
        NAME,
        DESCRIPTION,
        option::none<Url>(),
        ctx,
    );

    transfer::public_freeze_object(metadata);
    transfer::public_transfer(treasury_cap, ctx.sender());
}

/// Mints `amount` units and transfers them to `recipient`.
public entry fun mint(
    treasury_cap: &mut TreasuryCap<TEST_COIN>,
    amount: u64,
    recipient: address,
    ctx: &mut TxContext,
) {
    assert!(amount > 0, E_AMOUNT_ZERO);
    let coin = coin::mint(treasury_cap, amount, ctx);
    transfer::public_transfer(coin, recipient);
}

/// Faucet helper to mint tokens directly to the caller.
public entry fun faucet(
    treasury_cap: &mut TreasuryCap<TEST_COIN>,
    amount: u64,
    ctx: &mut TxContext,
) {
    mint(treasury_cap, amount, ctx.sender(), ctx);
}

/// Burns the provided coins.
public entry fun burn(treasury_cap: &mut TreasuryCap<TEST_COIN>, coin: Coin<TEST_COIN>) {
    coin::burn(treasury_cap, coin);
}
