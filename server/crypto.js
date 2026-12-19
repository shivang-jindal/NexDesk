// crypto.js — AES-GCM encryption for vault and sensitive data
// Uses Node.js built-in crypto module (no external deps)
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// Encryption configuration
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit IV for GCM
const SALT_LENGTH = 32;
const KEY_LENGTH = 32; // 256-bit key
const TAG_LENGTH = 16;
const ITERATIONS = 100000; // PBKDF2 iterations

/**
 * Derive encryption key from password using PBKDF2
 * @param {string} password - User's master password
 * @param {Buffer} salt - Random salt
 * @returns {Buffer} - 32-byte key
 */
export function deriveKey(password, salt) {
  return scryptSync(password, salt, KEY_LENGTH, { N: 16384, r: 8, p: 1 }); // scrypt for better security
}

/**
 * Encrypt data with AES-256-GCM
 * @param {string|Buffer} plaintext - Data to encrypt
 * @param {string} password - Master password
 * @returns {string} - Base64 encoded: salt:iv:ciphertext:tag
 */
export function encrypt(plaintext, password) {
  const salt = randomBytes(SALT_LENGTH);
  const iv = randomBytes(IV_LENGTH);
  const key = deriveKey(password, salt);
  
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  
  const data = Buffer.from(plaintext, 'utf8');
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const authTag = cipher.getAuthTag();
  
  // Format: salt:iv:ciphertext:authTag (all base64)
  return [
    salt.toString('base64'),
    iv.toString('base64'),
    encrypted.toString('base64'),
    authTag.toString('base64')
  ].join(':');
}

/**
 * Decrypt data with AES-256-GCM
 * @param {string} encryptedData - Base64 encoded: salt:iv:ciphertext:tag
 * @param {string} password - Master password
 * @returns {string} - Decrypted plaintext
 * @throws {Error} - If decryption fails (wrong password or tampered data)
 */
export function decrypt(encryptedData, password) {
  const parts = encryptedData.split(':');
  if (parts.length !== 4) {
    throw new Error('Invalid encrypted data format');
  }
  
  const [saltB64, ivB64, ciphertextB64, tagB64] = parts;
  const salt = Buffer.from(saltB64, 'base64');
  const iv = Buffer.from(ivB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  
  // Wrong sizes mean corrupted data or a wrong-format value; fail with the
  // same message as a wrong password instead of a raw OpenSSL error.
  if (salt.length !== SALT_LENGTH || iv.length !== IV_LENGTH || authTag.length !== TAG_LENGTH) {
    throw new Error('Decryption failed: wrong password or corrupted data');
  }
  
  const key = deriveKey(password, salt);
  
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (e) {
    throw new Error('Decryption failed: wrong password or corrupted data');
  }
}

/**
 * Generate a secure random password
 * @param {number} length - Password length (default 32)
 * @returns {string} - Random password
 */
export function generatePassword(length = 32) {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  const bytes = randomBytes(length);
  return Array.from(bytes, b => charset[b % charset.length]).join('');
}

/**
 * Hash password for storage (using scrypt)
 * @param {string} password - Plain password
 * @returns {string} - salt:hash (base64)
 */
export function hashPassword(password) {
  const salt = randomBytes(SALT_LENGTH);
  const hash = scryptSync(password, salt, KEY_LENGTH, { N: 16384, r: 8, p: 1 });
  return `${salt.toString('base64')}:${hash.toString('base64')}`;
}

/**
 * Verify password against hash
 * @param {string} password - Plain password to verify
 * @param {string} storedHash - Stored salt:hash
 * @returns {boolean} - True if password matches
 */
export function verifyPassword(password, storedHash) {
  const [saltB64, hashB64] = storedHash.split(':');
  if (!saltB64 || !hashB64) return false;
  
  const salt = Buffer.from(saltB64, 'base64');
  const hash = Buffer.from(hashB64, 'base64');
  const derived = scryptSync(password, salt, KEY_LENGTH, { N: 16384, r: 8, p: 1 });
  
  // timingSafeEqual throws on different lengths: a truncated or corrupted
  // stored hash must read as "does not match", not crash the login route.
  if (hash.length !== derived.length) return false;
  return timingSafeEqual(hash, derived);
}

/**
 * Check if data appears to be encrypted (has our format)
 * @param {string} data - Data to check
 * @returns {boolean}
 */
export function isEncrypted(data) {
  if (typeof data !== 'string') return false;
  const parts = data.split(':');
  if (parts.length !== 4) return false;
  const [salt, iv, ciphertext, tag] = parts.map(p => Buffer.from(p, 'base64'));
  // A plain value that happens to contain three colons is not encrypted data.
  return salt.length === SALT_LENGTH && iv.length === IV_LENGTH && tag.length === TAG_LENGTH && ciphertext.length > 0;
}

/**
 * Encrypt object as JSON
 * @param {object} obj - Object to encrypt
 * @param {string} password - Master password
 * @returns {string} - Encrypted JSON string
 */
export function encryptJSON(obj, password) {
  return encrypt(JSON.stringify(obj), password);
}

/**
 * Decrypt JSON object
 * @param {string} encryptedData - Encrypted data
 * @param {string} password - Master password
 * @returns {object} - Decrypted object
 */
export function decryptJSON(encryptedData, password) {
  return JSON.parse(decrypt(encryptedData, password));
}