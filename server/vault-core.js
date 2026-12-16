// vault-core.js — Session-scoped vault unlock state and master-password handling
// Kept free of the app-wide DB import so it can be unit-tested against a temp DB.
import { decrypt, encrypt } from './crypto.js';

export const MASTER_PASSWORD_HEADER = 'x-master-password';

// Reads the master password from the X-Master-Password header. The vault never
// accepts it from a GET body: bodies on GET requests are not reliably parsed and
// putting secrets there leaks them into logs/proxies more easily.
export function getMasterPassword(req) {
  const raw = req?.headers?.[MASTER_PASSWORD_HEADER];
  if (Array.isArray(raw)) return raw.find(v => typeof v === 'string' && v.trim())?.trim() || null;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

export function requireMasterPassword(req) {
  const password = getMasterPassword(req);
  if (!password) {
    const error = new Error('Master password required in the X-Master-Password header');
    error.status = 400;
    throw error;
  }
  return password;
}

export function isVaultUnlocked(database, sessionId) {
  if (!database || !sessionId) return false;
  const row = database.prepare('SELECT vault_unlocked FROM sessions WHERE id = ?').get(sessionId);
  return !!row?.vault_unlocked;
}

export function setVaultUnlocked(database, sessionId, unlocked) {
  if (!database || !sessionId) return false;
  const result = database.prepare('UPDATE sessions SET vault_unlocked = ? WHERE id = ?').run(unlocked ? 1 : 0, sessionId);
  return result.changes > 0;
}

// Encrypt a secret for storage. Callers decide whether a locked vault stores
// plaintext; the encryption itself is centralized here.
export function encryptSecret(value, masterPassword) {
  if (!masterPassword) throw new Error('Master password is required to encrypt vault values');
  return encrypt(String(value), masterPassword);
}

// Decrypt a stored value. Throws with an explicit message when the password is
// wrong instead of silently returning ciphertext.
export function decryptSecret(value, masterPassword) {
  if (!masterPassword) throw new Error('Master password is required to decrypt vault values');
  return decrypt(value, masterPassword);
}

// Shape a vault row for API responses. `value` is only included when it is
// readable: plaintext entries always, encrypted entries only when unlocked and
// successfully decrypted.
export function presentVaultEntry(entry, { unlocked = false, masterPassword = null } = {}) {
  let value;
  let needsPassword = false;
  let decryptError = null;

  if (!entry.encrypted) {
    value = entry.value;
  } else if (!unlocked) {
    needsPassword = true;
  } else if (!masterPassword) {
    needsPassword = true;
  } else {
    try {
      value = decryptSecret(entry.value, masterPassword);
    } catch (error) {
      decryptError = error.message;
    }
  }

  return {
    id: entry.id,
    name: entry.name,
    type: entry.type,
    value,
    encrypted: !!entry.encrypted,
    needsPassword,
    ...(decryptError ? { decryptError } : {}),
    metadata: parseJSON(entry.metadata, {}),
    tags: parseJSON(entry.tags, []),
    created_at: entry.created_at,
    updated_at: entry.updated_at,
  };
}

function parseJSON(value, fallback) {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}
