import { connection, NextRequest, NextResponse } from 'next/server';
import {
  callbackSubject,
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
  let token: string | null = null;
  let knownAttempt = false;
  try {
    const attempt = await consumeAttempt(
      request.cookies.get(cookieName('attempt'))?.value,
    );
    if (attempt) {
      knownAttempt = true;
      const subject = await callbackSubject(request.nextUrl, attempt);
      token = await signIn(subject);
    }
  } catch {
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
        });
      }
    } else
      console.error('Sign-in attempt lookup unavailable', {
        correlationId: crypto.randomUUID(),
      });
  }
  const response = NextResponse.redirect(
    new URL(token ? '/dashboard' : '/access-denied', origin()),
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
