// Loaded exclusively by Playwright's isolated Next.js server.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
const database = new URL(process.env.DATABASE_URL);
assert.match(database.pathname, /^\/kodernet_test_[a-f0-9]{16}$/);
assert.equal(database.pathname.slice(1), process.env.TEST_DATABASE_NAME);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(database.hostname));
assert.equal(process.env.GOOGLE_CLIENT_ID, 'browser-fixture');
const issuer = 'https://accounts.google.com';
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const key = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'test-key',
  alg: 'RS256',
  use: 'sig',
};
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== issuer) return nativeFetch(input, init);
  if (url.pathname === '/.well-known/openid-configuration')
    return Response.json({
      issuer,
      authorization_endpoint: issuer + '/auth',
      token_endpoint: issuer + '/token',
      jwks_uri: issuer + '/keys',
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
    });
  if (url.pathname === '/keys') return Response.json({ keys: [key] });
  if (url.pathname === '/token') {
    const body = new URLSearchParams(String(init.body));
    const grant = JSON.parse(
      Buffer.from(body.get('code'), 'base64url').toString(),
    );
    assert.equal(
      createHash('sha256')
        .update(body.get('code_verifier'))
        .digest('base64url'),
      grant.challenge,
    );
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: issuer,
      sub: grant.sub,
      aud: 'browser-fixture',
      nonce: grant.nonce,
      iat: now,
      exp: now + 600,
      hd: 'kodernet.com',
      email_verified: true,
      email: grant.email,
      name: grant.name,
    };
    const part = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const jwt = part({ alg: 'RS256', kid: key.kid }) + '.' + part(claims);
    return Response.json({
      token_type: 'Bearer',
      access_token: 'fixture',
      id_token:
        jwt +
        '.' +
        sign('RSA-SHA256', Buffer.from(jwt), privateKey).toString('base64url'),
    });
  }
  throw new Error('Unexpected test provider route');
};
