import { NextRequest, NextResponse } from 'next/server';
import { origin, cookieName, cookieOptions } from '@/modules/identity/google';
import { revoke } from '@/modules/identity/store';

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== origin())
    return new Response(null, { status: 403 });
  await revoke(request.cookies.get(cookieName('session'))?.value);
  const response = NextResponse.redirect(new URL('/sign-in', origin()), 303);
  response.cookies.set(cookieName('session'), '', cookieOptions(0));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
