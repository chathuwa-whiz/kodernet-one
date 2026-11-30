import 'server-only';
import * as oidc from 'openid-client';
import { db } from '@/prisma/db';
import { attemptSeconds, issuer, verifiedGoogleIdentity } from './policy';
import { digest, identityWrite, secret } from './store';

export function origin() {
  const raw = process.env.APP_ORIGIN?.trim().replace(/\/+$/, '');
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  const value = raw || (vercelProd ? `https://${vercelProd}` : '');
  if (!value) throw new Error('APP_ORIGIN is required.');
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    value !== url.origin ||
    !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
  )
    throw new Error('Invalid APP_ORIGIN.');
  return url.origin;
}
export function cookieName(kind: 'session' | 'attempt') {
  return (origin().startsWith('https:') ? '__Host-' : '') + 'kodernet-' + kind;
}
export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: origin().startsWith('https:'),
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}
let configuration: Promise<oidc.Configuration> | undefined;
function provider() {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: password } = process.env;
  if (!id || !password)
    throw new Error('Google web client settings are required.');
  return (configuration ??= oidc
    .discovery(new URL(issuer), id, password, undefined, {
      execute: [oidc.enableNonRepudiationChecks],
      timeout: 8,
    })
    .catch((error) => {
      configuration = undefined;
      throw error;
    }));
}
export async function begin() {
  const config = await provider();
  const token = secret();
  const state = oidc.randomState(),
    nonce = oidc.randomNonce(),
    verifier = oidc.randomPKCECodeVerifier();
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: origin() + '/api/auth/google/callback',
    scope: 'openid email profile',
    response_type: 'code',
    state,
    nonce,
    hd: 'kodernet.com',
    code_challenge_method: 'S256',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
  });
  await identityWrite(async (tx) => {
    const attempts = tx.orm.public.SignInAttempt;
    await attempts.where((a) => a.expiresAt.lte(new Date())).deleteAndCount();
    // Bound outstanding attempts across workers with the same transaction lock.
    if (
      await attempts
        .select('digest')
        .orderBy((a) => a.expiresAt.asc())
        .offset(299)
        .first()
    )
      throw new Error('Sign-in queue full.');
    await attempts.create({
      digest: digest(token),
      state,
      nonce,
      verifier,
      expiresAt: new Date(Date.now() + attemptSeconds * 1000),
    });
  });
  return { url, token };
}
export async function consumeAttempt(token: string | undefined) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const removed = await db.orm.public.SignInAttempt.where({
    digest: digest(token),
  }).deleteAll();
  const attempt = removed[0];
  return attempt && attempt.expiresAt > new Date() ? attempt : null;
}
export async function exchange(
  config: oidc.Configuration,
  url: URL,
  attempt: { state: string; nonce: string; verifier: string },
) {
  const response = await oidc.authorizationCodeGrant(config, url, {
    expectedState: attempt.state,
    expectedNonce: attempt.nonce,
    pkceCodeVerifier: attempt.verifier,
    idTokenExpected: true,
  });
  return verifiedGoogleIdentity(response.claims());
}
export async function callbackIdentity(
  url: URL,
  attempt: { state: string; nonce: string; verifier: string },
) {
  const callback = new URL('/api/auth/google/callback', origin());
  callback.search = url.search;
  return exchange(await provider(), callback, attempt);
}
