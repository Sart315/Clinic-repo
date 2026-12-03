import crypto from 'node:crypto';

const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_MS = 30 * 1000; // 30 seconds

// Ephemeral in-memory signing secret (falls back cleanly without writing files)
const globalForAuth = globalThis as unknown as {
  __clinicSecretarySigningKey?: Buffer;
  __clinicPinAttempts?: Map<string, { count: number; lockedUntil: number }>;
};

const SIGNING_KEY =
  globalForAuth.__clinicSecretarySigningKey ??
  (globalForAuth.__clinicSecretarySigningKey = crypto.randomBytes(32));

const pinAttempts =
  globalForAuth.__clinicPinAttempts ??
  (globalForAuth.__clinicPinAttempts = new Map<string, { count: number; lockedUntil: number }>());

function getConfiguredPin(): string {
  const envPin = process.env.SECRETARY_PIN?.trim();
  // Demo Prototype fallback PIN per blueprint specification (server-side only)
  return envPin && envPin.length >= 4 ? envPin : '1234';
}

export function checkPinRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const entry = pinAttempts.get(clientKey);
  if (!entry) return { allowed: true, retryAfterSec: 0 };

  const now = Date.now();
  if (entry.lockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }

  if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
    pinAttempts.delete(clientKey);
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedPinAttempt(clientKey: string): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = pinAttempts.get(clientKey) ?? { count: 0, lockedUntil: 0 };
  const nextCount = prev.count + 1;
  if (nextCount >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = now + COOLDOWN_MS;
    pinAttempts.set(clientKey, { count: nextCount, lockedUntil });
    return { locked: true, retryAfterSec: Math.ceil(COOLDOWN_MS / 1000) };
  }
  pinAttempts.set(clientKey, { count: nextCount, lockedUntil: 0 });
  return { locked: false, retryAfterSec: 0 };
}

export function clearPinAttempts(clientKey: string): void {
  pinAttempts.delete(clientKey);
}

/**
 * Constant-time PIN verification to prevent timing side channels.
 */
export function verifySecretaryPin(inputPin: string): boolean {
  if (typeof inputPin !== 'string') return false;
  const trimmed = inputPin.trim();
  const expected = getConfiguredPin();

  const a = crypto.createHash('sha256').update(trimmed).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Issues a short-lived HMAC-SHA256 Bearer token held strictly in client memory.
 */
export function issueSecretaryToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(JSON.stringify({ role: 'secretary', exp: expiresAt, nonce })).toString(
    'base64url'
  );
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

/**
 * Verifies the Bearer token signature and expiration.
 */
export function verifySecretaryToken(authHeader: string | null): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const raw = authHeader.slice('Bearer '.length).trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return false;

  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    if (parsed.role !== 'secretary') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}
