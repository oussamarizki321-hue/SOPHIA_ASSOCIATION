const crypto = require('node:crypto');

/**
 * Hash a password or secret code using scrypt with a random 16-byte salt.
 */
function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verify a plain password or secret code against a stored salt:hash string.
 */
function verifySecret(plain, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Generate a cryptographically secure random token.
 */
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate a unique certificate verification code.
 */
function generateCertificateCode() {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `SOFIA-${new Date().getFullYear()}-${rand}`;
}

module.exports = {
  hashSecret,
  verifySecret,
  generateToken,
  generateCertificateCode,
};
