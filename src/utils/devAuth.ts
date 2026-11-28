import crypto from 'crypto';

export interface ClaimedDevCredential {
  saltHex: string;
  hashHex: string;
  claimedAt: string;
}

export const MIN_DEV_PASSCODE_LENGTH = 8;
export const DEFAULT_DEV_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

export function hashDevPasscode(passcode: string): ClaimedDevCredential {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(passcode, saltHex, 64).toString('hex');
  return {
    saltHex,
    hashHex,
    claimedAt: new Date().toISOString(),
  };
}

export function verifyClaimedPasscode(passcode: string, stored: ClaimedDevCredential): boolean {
  if (!passcode || !stored?.saltHex || !stored?.hashHex) return false;
  try {
    const candidateBuf = crypto.scryptSync(passcode, stored.saltHex, 64);
    const storedBuf = Buffer.from(stored.hashHex, 'hex');
    if (candidateBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(candidateBuf, storedBuf);
  } catch {
    return false;
  }
}

export function verifyEnvPasscode(candidate: string, envPasscode: string): boolean {
  if (!candidate || !envPasscode) return false;
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const envDigest = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(candidateDigest, envDigest);
}

export function verifyDeveloperPasscode(
  candidate: string,
  envPasscode: string | undefined,
  claimed: ClaimedDevCredential | null
): boolean {
  const trimmedEnv = (envPasscode ?? '').trim();
  if (trimmedEnv.length > 0) {
    return verifyEnvPasscode(candidate, trimmedEnv);
  }
  if (!claimed) return false;
  return verifyClaimedPasscode(candidate, claimed);
}

export function createDevSessionToken(
  signingSecret: string,
  tokenVersion: number,
  ttlMs = DEFAULT_DEV_TOKEN_TTL_MS,
  nowMs = Date.now()
): { token: string; expiresAt: number } {
  const expiresAt = nowMs + ttlMs;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt, v: tokenVersion, n: nonce })).toString(
    'base64url'
  );
  const sig = crypto.createHmac('sha256', signingSecret).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyDevSessionToken(
  token: string,
  signingSecret: string,
  expectedVersion: number,
  nowMs = Date.now()
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', signingSecret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
      v?: number;
    };
    if (decoded.v !== expectedVersion) return false;
    if (typeof decoded.exp !== 'number' || decoded.exp <= nowMs) return false;
    return true;
  } catch {
    return false;
  }
}

export function extractBearerToken(authHeader: string | undefined): string {
  if (!authHeader || typeof authHeader !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : '';
}
