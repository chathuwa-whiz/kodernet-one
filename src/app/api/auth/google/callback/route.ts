import { connection, NextRequest, NextResponse } from 'next/server';
import {
  callbackIdentity,
  consumeAttempt,
  cookieName,
  cookieOptions,
  origin,
} from '@/modules/identity/google';
import { sessionSeconds } from '@/modules/identity/policy';
import { audit, signIn } from '@/modules/identity/store';
import { db } from '@/prisma/db';

export async function GET(request: NextRequest) {
  await connection();
  let appOrigin: string;
  try {
    appOrigin = origin();
  } catch {
    console.error('Google sign-in callback origin configuration invalid', {
      correlationId: crypto.randomUUID(),
    });
    return Response.json(
      { error: 'Sign-in configuration unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let token: string | null = null;
  let knownAttempt = false;
  try {
    const attempt = await consumeAttempt(
      request.cookies.get(cookieName('attempt'))?.value,
    );
    if (attempt) {
      knownAttempt = true;
      const identity = await callbackIdentity(request.nextUrl, attempt);
      token = await signIn(identity);
    }
  } catch (error) {
    const errorCode =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : undefined;
    if (knownAttempt) {
      try {
        await db.transaction((tx) =>
          audit(
            tx,
            null,
            'signin.denied',
            'google',
            'Callback validation failed',
          ),
        );
      } catch {
        console.error('Sign-in audit unavailable', {
          correlationId: crypto.randomUUID(),
          errorCode,
        });
      }
    } else {
      console.error('Sign-in attempt lookup unavailable', {
        correlationId: crypto.randomUUID(),
        errorCode,
      });
    }
  }
  const response = NextResponse.redirect(
    new URL(token ? '/dashboard' : '/access-denied', appOrigin),
    303,
  );
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.cookies.set(cookieName('attempt'), '', cookieOptions(0));
  if (token)
    response.cookies.set(
      cookieName('session'),
      token,
      cookieOptions(sessionSeconds),
    );
  return response;
}
