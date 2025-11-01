import { bcs } from '@mysten/bcs';
import { getPublicKey, sign } from '@noble/ed25519';
import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha2.js';
ed.hashes.sha512 = sha512;

/**
 * Summary:
  Package ID:    0x74da8b66e919bd1c8fdcd7fa55b8739448ed896f2e4c0dde45a5eaf516034566
  Whitelist ID:  0x8345be1c3d9da310617714424cc72cbce8b6398bea017371272ba1f1c1eb6331
  Vault ID:      0x60eb936909e6a9e7a80863aca51ecb0d2c32da8d002c6fdd641b82f0cd98e880
  AdminCap ID:   0x9a699be666686945a1eda0bf24b17fed43efbfd6e31b54a8711651c67b2cc692
  Treasury Cap:  0x1b6c1d86f7e4d70cfcd921899fd8abb07c084f411759980681df92cddf8a3844

Backend env:
  VAULT_ID=0x60eb936909e6a9e7a80863aca51ecb0d2c32da8d002c6fdd641b82f0cd98e880
  ED25519_PRIVATE_KEY=d6f4f6394d6c7afd3757381728dc0465ddabdf28684e936791db0e4acebbef75
 */

const packageId = "0x74da8b66e919bd1c8fdcd7fa55b8739448ed896f2e4c0dde45a5eaf516034566";
const privateKey = Uint8Array.fromHex("8d2a64d09cd17e03ba0fe5b5b51b6d7fc8a7594a9c1b3d71a8af90157c2850a0");
if (privateKey.length !== 32) {
	throw new Error('ED25519 private key must be 32 bytes hex encoded');
}

const ClaimPermit = bcs.struct('ClaimPermit', {
	vault_id: bcs.bytes(32),
	recipient: bcs.bytes(32),
	amount: bcs.u64(),
	expiration: bcs.u64(),
});

const normalizedVaultId = "60eb936909e6a9e7a80863aca51ecb0d2c32da8d002c6fdd641b82f0cd98e880";
const recipient = "ed4e49108e15c88a88dea773efb5b3d627316739712e7c0cee3af6f3628083a7";
const amount = BigInt(1000);
const expiration = Math.floor(Date.now() / 1000) + 3000;

const payload = ClaimPermit.serialize({
	vault_id: Uint8Array.fromHex(normalizedVaultId),
	recipient: Uint8Array.fromHex(recipient),
	amount: amount,
	expiration: BigInt(expiration)
}).toBytes();

const signature = sign(payload, privateKey);

const cmd = `sui client call \
       --package ${packageId} \
       --module vault \
       --function claim \
       --type-args ${packageId}::test_coin::TEST_COIN \
       --args \
         0x${normalizedVaultId} \
         0x6 \
         ${amount} \
         ${expiration} \
         0x${signature.toHex()} \
       --gas-budget 20000000`


console.log("Run the following command to claim tokens:");
console.log(cmd);

