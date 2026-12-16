// test/vault.test.js — Session-scoped vault state and master-password handling
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import {
  getMasterPassword,
  requireMasterPassword,
  isVaultUnlocked,
  setVaultUnlocked,
  encryptSecret,
  decryptSecret,
  presentVaultEntry,
} from '../server/vault-core.js';

describe('Vault core', () => {
  let db;

  before(() => {
    db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id INTEGER, vault_unlocked INTEGER DEFAULT 0);');
    db.prepare('INSERT INTO sessions (id, user_id) VALUES (?,?)').run('session-a', 1);
    db.prepare('INSERT INTO sessions (id, user_id) VALUES (?,?)').run('session-b', 1);
  });

  after(() => db.close());

  it('reads the master password from the X-Master-Password header', () => {
    assert.strictEqual(getMasterPassword({ headers: { 'x-master-password': 'secret' } }), 'secret');
    assert.strictEqual(getMasterPassword({ headers: { 'x-master-password': '  spaced  ' } }), 'spaced');
    assert.strictEqual(getMasterPassword({ headers: { 'x-master-password': ['', ' second '] } }), 'second');
    assert.strictEqual(getMasterPassword({ headers: {} }), null);
    assert.strictEqual(getMasterPassword({ headers: { 'x-master-password': 42 } }), null);
    assert.strictEqual(getMasterPassword({}), null);
  });

  it('requireMasterPassword throws a 400 error when the header is missing', () => {
    assert.throws(
      () => requireMasterPassword({ headers: {} }),
      (error) => error.status === 400 && /X-Master-Password/.test(error.message)
    );
    assert.strictEqual(requireMasterPassword({ headers: { 'x-master-password': 'pw' } }), 'pw');
  });

  it('tracks unlock state per session, not per user', () => {
    assert.strictEqual(isVaultUnlocked(db, 'session-a'), false);
    assert.strictEqual(setVaultUnlocked(db, 'session-a', true), true);
    assert.strictEqual(isVaultUnlocked(db, 'session-a'), true);
    assert.strictEqual(isVaultUnlocked(db, 'session-b'), false, 'another session of the same user stays locked');

    setVaultUnlocked(db, 'session-a', false);
    assert.strictEqual(isVaultUnlocked(db, 'session-a'), false);
    assert.strictEqual(isVaultUnlocked(db, 'missing-session'), false);
    assert.strictEqual(setVaultUnlocked(db, 'missing-session', true), false);
  });

  it('encrypts and decrypts a secret with the master password', () => {
    const ciphertext = encryptSecret('hunter2', 'correct horse');
    assert.notStrictEqual(ciphertext, 'hunter2');
    assert.strictEqual(decryptSecret(ciphertext, 'correct horse'), 'hunter2');
    assert.throws(() => decryptSecret(ciphertext, 'wrong horse'), /Decryption failed/);
    assert.throws(() => encryptSecret('x', ''), /Master password is required/);
  });

  it('shapes entries by lock state and master-password availability', () => {
    const plain = { id: 1, name: 'plain', type: 'note', value: 'visible', encrypted: 0, metadata: '{"a":1}', tags: '["x"]' };
    const plainShaped = presentVaultEntry(plain);
    assert.strictEqual(plainShaped.value, 'visible');
    assert.deepStrictEqual(plainShaped.tags, ['x']);
    assert.deepStrictEqual(plainShaped.metadata, { a: 1 });

    const encrypted = { id: 2, name: 'secret', type: 'token', value: encryptSecret('s3cr3t', 'pw'), encrypted: 1, metadata: '{}', tags: '[]' };

    const locked = presentVaultEntry(encrypted, { unlocked: false });
    assert.strictEqual(locked.value, undefined);
    assert.strictEqual(locked.needsPassword, true);

    const unlockedNoPassword = presentVaultEntry(encrypted, { unlocked: true });
    assert.strictEqual(unlockedNoPassword.value, undefined);
    assert.strictEqual(unlockedNoPassword.needsPassword, true);

    const decrypted = presentVaultEntry(encrypted, { unlocked: true, masterPassword: 'pw' });
    assert.strictEqual(decrypted.value, 's3cr3t');
    assert.strictEqual(decrypted.needsPassword, false);

    const wrong = presentVaultEntry(encrypted, { unlocked: true, masterPassword: 'nope' });
    assert.strictEqual(wrong.value, undefined);
    assert.match(wrong.decryptError, /Decryption failed/);
  });
});
