// test/crypto.test.js - encryption helpers must fail closed, never crash
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { decrypt, encrypt, hashPassword, isEncrypted, verifyPassword } from '../server/crypto.js';

describe('crypto helpers', () => {
  it('round-trips a value through encrypt/decrypt', () => {
    const ciphertext = encrypt('hello', 'pw');
    assert.strictEqual(decrypt(ciphertext, 'pw'), 'hello');
    assert.throws(() => decrypt(ciphertext, 'other'), /Decryption failed/);
  });

  it('verifyPassword returns false for a malformed stored hash instead of throwing', () => {
    // A truncated or corrupted hash must read as "does not match", not crash
    // the login route with a RangeError from timingSafeEqual.
    assert.strictEqual(verifyPassword('pw', 'not-a-hash'), false);
    assert.strictEqual(verifyPassword('pw', 'AAAA:BBBB'), false);

    const valid = hashPassword('pw');
    assert.strictEqual(verifyPassword('pw', valid), true);
    assert.strictEqual(verifyPassword('wrong', valid), false);
  });

  it('decrypt rejects malformed ciphertext with the same friendly error', () => {
    assert.throws(() => decrypt('AAAA:AAAA:AAAA:AAAA', 'pw'), /Decryption failed/);
    assert.throws(() => decrypt('nonsense', 'pw'), /Invalid encrypted data format/);
  });

  it('isEncrypted recognises the real format, not any four colon-separated parts', () => {
    assert.strictEqual(isEncrypted(encrypt('x', 'pw')), true);
    assert.strictEqual(isEncrypted('alpha:beta:gamma:delta'), false);
    assert.strictEqual(isEncrypted('not encrypted'), false);
    assert.strictEqual(isEncrypted(null), false);
  });
});
