// SPDX-License-Identifier: Apache-2.0

#[allow(duplicate_alias, lint(public_entry))]
module tbook_vault::vault;

use std::option;
use sui::balance;
use sui::bcs;
use sui::clock;
use sui::coin;
use sui::ed25519;
use sui::event;
use sui::object;
use sui::table;
use sui::transfer;
use sui::tx_context;

const E_ALREADY_CLAIMED: u64 = 0;
const E_PAUSED: u64 = 1;
const E_INVALID_SIGNATURE: u64 = 2;
const E_SIGNATURE_EXPIRED: u64 = 3;
const E_INVALID_AMOUNT: u64 = 4;
const E_NOT_AUTHORIZED: u64 = 5;

/// One-time witness enabling module initialization on publish.
public struct VAULT has drop {}

public struct Whitelist has key, store {
    id: object::UID,
    manager: address,
    entries: table::Table<address, bool>,
}

public struct ClaimPermit has copy, drop {
    vault_id: address,
    recipient: address,
    amount: u64,
    expiration: u64,
}

public struct Vault<phantom Token> has key, store {
    id: object::UID,
    owner: address,
    paused: bool,
    verification_key: vector<u8>,
    claims: table::Table<address, u64>,
    vault: balance::Balance<Token>,
}

public struct AdminCap<phantom Token> has key {
    id: object::UID,
    vault_id: object::ID,
}

public struct ClaimEvent<phantom Token> has copy, drop {
    recipient: address,
    amount: u64,
}

public struct DepositEvent<phantom Token> has copy, drop {
    sender: address,
    amount: u64,
}

public struct WithdrawEvent<phantom Token> has copy, drop {
    recipient: address,
    amount: u64,
}

fun init(_witness: VAULT, ctx: &mut tx_context::TxContext) {
    let mut entries = table::new<address, bool>(ctx);
    table::add(&mut entries, tx_context::sender(ctx), true);
    let whitelist = Whitelist {
        id: object::new(ctx),
        manager: tx_context::sender(ctx),
        entries,
    };
    transfer::share_object(whitelist);
}

public entry fun create<Token>(
    whitelist: &Whitelist,
    owner: address,
    verification_key: vector<u8>,
    ctx: &mut tx_context::TxContext,
) {
    assert!(owner == tx_context::sender(ctx), E_NOT_AUTHORIZED);
    enforce_whitelisted(whitelist, owner);

    let claims = table::new<address, u64>(ctx);
    let vault = balance::zero<Token>();
    let vault = Vault<Token> {
        id: object::new(ctx),
        owner,
        paused: false,
        verification_key,
        claims,
        vault,
    };

    let admin_cap = AdminCap<Token> {
        id: object::new(ctx),
        vault_id: object::uid_to_inner(&vault.id),
    };

    transfer::transfer(admin_cap, owner);
    transfer::share_object(vault);
}

public entry fun claim<Token>(
    vault: &mut Vault<Token>,
    clock: &clock::Clock,
    amount: u64,
    expiration: u64,
    signature: vector<u8>,
    ctx: &mut tx_context::TxContext,
) {
    assert!(!vault.paused, E_PAUSED);
    assert!(amount > 0, E_INVALID_AMOUNT);

    let now_secs = clock::timestamp_ms(clock) / 1000;
    assert!(now_secs <= expiration, E_SIGNATURE_EXPIRED);

    let recipient = tx_context::sender(ctx);
    assert!(!table::contains(&vault.claims, recipient), E_ALREADY_CLAIMED);

    let permit = ClaimPermit {
        vault_id: object::uid_to_address(&vault.id),
        recipient,
        amount,
        expiration,
    };
    let message = bcs::to_bytes(&permit);
    assert!(
        ed25519::ed25519_verify(&signature, &vault.verification_key, &message),
        E_INVALID_SIGNATURE
    );

    table::add(&mut vault.claims, recipient, amount);

    let coin = coin::take(&mut vault.vault, amount, ctx);
    transfer::public_transfer(coin, recipient);

    event::emit(ClaimEvent<Token> { recipient, amount });
}

public entry fun deposit<Token>(
    cap: &AdminCap<Token>,
    vault: &mut Vault<Token>,
    coin: coin::Coin<Token>,
    ctx: &mut tx_context::TxContext,
) {
    assert_admin_for_vault(cap, vault);
    let amount = coin::value(&coin);
    balance::join(&mut vault.vault, coin::into_balance(coin));
    event::emit(DepositEvent<Token> {
        sender: tx_context::sender(ctx),
        amount,
    });
}

public entry fun withdraw<Token>(
    cap: &AdminCap<Token>,
    vault: &mut Vault<Token>,
    recipient: address,
    amount: u64,
    ctx: &mut tx_context::TxContext,
) {
    assert_admin_for_vault(cap, vault);
    assert!(amount > 0, E_INVALID_AMOUNT);
    let coin = coin::take(&mut vault.vault, amount, ctx);
    transfer::public_transfer(coin, recipient);
    event::emit(WithdrawEvent<Token> { recipient, amount });
}

public entry fun set_paused<Token>(
    cap: &AdminCap<Token>,
    vault: &mut Vault<Token>,
    paused: bool,
) {
    assert_admin_for_vault(cap, vault);
    vault.paused = paused;
}

public entry fun set_verification_key<Token>(
    cap: &AdminCap<Token>,
    vault: &mut Vault<Token>,
    new_key: vector<u8>,
) {
    assert_admin_for_vault(cap, vault);
    vault.verification_key = new_key;
}

public fun has_claimed<Token>(vault: &Vault<Token>, account: address): bool {
    table::contains(&vault.claims, account)
}

public fun claimed_amount<Token>(vault: &Vault<Token>, account: address): option::Option<u64> {
    if (!table::contains(&vault.claims, account)) {
        option::none()
    } else {
        option::some(*table::borrow(&vault.claims, account))
    }
}

public fun verification_key<Token>(vault: &Vault<Token>): &vector<u8> {
    &vault.verification_key
}

public fun owner<Token>(vault: &Vault<Token>): address {
    vault.owner
}

public fun paused<Token>(vault: &Vault<Token>): bool {
    vault.paused
}

public fun remaining<Token>(vault: &Vault<Token>): u64 {
    balance::value(&vault.vault)
}

public fun is_whitelisted(whitelist: &Whitelist, addr: address): bool {
    table::contains(&whitelist.entries, addr)
}

fun enforce_whitelisted(whitelist: &Whitelist, addr: address) {
    assert!(is_whitelisted(whitelist, addr), E_NOT_AUTHORIZED);
}

public entry fun whitelist_add(
    whitelist: &mut Whitelist,
    addr: address,
    ctx: &mut tx_context::TxContext,
) {
    assert_manager(whitelist, ctx);
    if (!table::contains(&whitelist.entries, addr)) {
        table::add(&mut whitelist.entries, addr, true);
    }
}

public entry fun whitelist_remove(
    whitelist: &mut Whitelist,
    addr: address,
    ctx: &mut tx_context::TxContext,
) {
    assert_manager(whitelist, ctx);
    if (table::contains(&whitelist.entries, addr)) {
        let _ = table::remove(&mut whitelist.entries, addr);
    }
}

public entry fun whitelist_set_manager(
    whitelist: &mut Whitelist,
    new_manager: address,
    ctx: &mut tx_context::TxContext,
) {
    assert_manager(whitelist, ctx);
    whitelist.manager = new_manager;
}

fun assert_manager(whitelist: &Whitelist, ctx: &tx_context::TxContext) {
    assert!(whitelist.manager == tx_context::sender(ctx), E_NOT_AUTHORIZED);
}

fun assert_admin_for_vault<Token>(cap: &AdminCap<Token>, vault: &Vault<Token>) {
    assert!(
        cap.vault_id == object::uid_to_inner(&vault.id),
        E_NOT_AUTHORIZED
    );
}
