import test from 'node:test';
import assert from 'node:assert/strict';
import { findSecrets, redact } from '../src/redact.js';

test('redacts common credentials without hiding normal output', () => {
  const input = 'API_KEY=abc123verysecret token: "anothersecret" test passed ghp_12345678901234567890';
  const output = redact(input);
  assert.doesNotMatch(output, /abc123verysecret|anothersecret|ghp_12345678901234567890/);
  assert.match(output, /test passed/);
});

test('redacts bearer, quoted, JWT and npm credentials', () => {
  const jwt = 'eyJabcdefgh.ijklmnopqr.stuvwxyz12';
  const input = 'Authorization: Bearer very-secret-credential token: "two words secret" npm_12345678901234567890 ' + jwt;
  const output = redact(input);
  assert.doesNotMatch(output, /very-secret-credential|two words secret|npm_12345678901234567890|eyJabcdefgh/);
  assert.ok(findSecrets(input).length >= 4);
});

test('detects composite keys, npm/netrc credentials, and Docker auth', () => {
  const samples = [
    '_auth=very-secret-password',
    '_authToken=very-secret-password',
    'password very-secret-password',
    'client_secret=very-secret-password',
    'access_token=very-secret-password',
    'refresh_token: "very-secret-password"',
    'clientSecret=very-secret-password',
    'accessToken=very-secret-password',
    'refreshToken: "very-secret-password"',
    '--token very-secret-password',
    '--api-key very-secret-password',
    '--client-secret very-secret-password',
    '{"auth":"dmVyeS1zZWNyZXQtcGFzc3dvcmQ="}',
  ];
  for (const sample of samples) {
    assert.ok(findSecrets(sample).length > 0, sample);
    assert.doesNotMatch(redact(sample), /very-secret-password|dmVyeS1zZWNyZXQtcGFzc3dvcmQ=/);
  }
  assert.equal(findSecrets('author=clair and authentication discussion').length, 0);
  assert.equal(findSecrets('--tokenize value').length, 0);
});
