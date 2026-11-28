import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDevSessionToken,
  extractBearerToken,
  hashDevPasscode,
  verifyDeveloperPasscode,
  verifyDevSessionToken,
} from './devAuth.ts';

test('verifyDeveloperPasscode uses scrypt claimed credential when env passcode is unset', () => {
  const claimed = hashDevPasscode('MySecretPass123');
  assert.equal(verifyDeveloperPasscode('MySecretPass123', '', claimed), true);
  assert.equal(verifyDeveloperPasscode('WrongPass123', '', claimed), false);
});

test('verifyDeveloperPasscode prioritizes env passcode over claimed hash', () => {
  const claimed = hashDevPasscode('ClaimedPass123');
  assert.equal(verifyDeveloperPasscode('EnvOverrideSecret', 'EnvOverrideSecret', claimed), true);
  assert.equal(verifyDeveloperPasscode('ClaimedPass123', 'EnvOverrideSecret', claimed), false);
});

test('createDevSessionToken and verifyDevSessionToken enforce signature, expiry, and revocation version', () => {
  const secret = 'test-signing-secret-32-bytes-minimum';
  const nowMs = 1_700_000_000_000;
  const { token, expiresAt } = createDevSessionToken(secret, 1, 60_000, nowMs);

  assert.equal(expiresAt, nowMs + 60_000);
  assert.equal(verifyDevSessionToken(token, secret, 1, nowMs + 10_000), true);
  assert.equal(verifyDevSessionToken(token, secret, 2, nowMs + 10_000), false);
  assert.equal(verifyDevSessionToken(token, secret, 1, nowMs + 60_001), false);
  assert.equal(verifyDevSessionToken(`${token}tampered`, secret, 1, nowMs + 10_000), false);
  assert.equal(extractBearerToken(`Bearer ${token}`), token);
  assert.equal(extractBearerToken('Basic abc'), '');
});
