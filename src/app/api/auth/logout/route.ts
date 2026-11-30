import { NextRequest, NextResponse } from 'next/server';
import { origin, cookieName, cookieOptions } from '@/modules/identity/google';
import { revoke } from '@/modules/identity/store';

export async function POST(request: NextRequest) {
  let appOrigin: string;
  try {
    appOrigin = origin();
  } catch {
    return Response.json(
      { error: 'Sign-out configuration unavailable.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (request.headers.get('origin') !== appOrigin)
    return new Response(null, { status: 403 });
  await revoke(request.cookies.get(cookieName('session'))?.value);
  const response = NextResponse.redirect(new URL('/sign-in', appOrigin), 303);
  response.cookies.set(cookieName('session'), '', cookieOptions(0));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
