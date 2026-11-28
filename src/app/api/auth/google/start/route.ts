import { NextResponse } from 'next/server';
import {
  begin,
  cookieName,
  cookieOptions,
  origin,
} from '@/modules/identity/google';
import { attemptSeconds } from '@/modules/identity/policy';

export async function POST(request: Request) {
  if (request.headers.get('origin') !== origin())
    return new Response(null, { status: 403 });
  try {
    const { url, token } = await begin();
    const response = NextResponse.redirect(url, 303);
    response.headers.set('Cache-Control', 'no-store');
    response.cookies.set(
      cookieName('attempt'),
      token,
      cookieOptions(attemptSeconds),
    );
    return response;
  } catch {
    console.error('Google sign-in initiation unavailable', {
      correlationId: crypto.randomUUID(),
    });
    return NextResponse.redirect(
      new URL('/sign-in?error=unavailable', origin()),
      303,
    );
  }
}
