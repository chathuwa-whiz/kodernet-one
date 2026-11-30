import { NextResponse } from 'next/server';
import {
  begin,
  cookieName,
  cookieOptions,
  origin,
} from '@/modules/identity/google';
import { attemptSeconds } from '@/modules/identity/policy';

function errorSummary(error: unknown) {
  return {
    errorName: error instanceof Error ? error.name : 'UnknownError',
    errorCode:
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : undefined,
  };
}

export async function POST(request: Request) {
  let appOrigin: string;
  try {
    appOrigin = origin();
  } catch (error) {
    console.error('Google sign-in origin configuration invalid', {
      correlationId: crypto.randomUUID(),
      ...errorSummary(error),
    });
    return Response.json(
      { error: 'Sign-in configuration unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (request.headers.get('origin') !== appOrigin) {
    return new Response(null, {
      status: 403,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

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
  } catch (error) {
    console.error('Google sign-in initiation unavailable', {
      correlationId: crypto.randomUUID(),
      ...errorSummary(error),
    });
    return NextResponse.redirect(
      new URL('/sign-in?error=unavailable', appOrigin),
      303,
    );
  }
}
