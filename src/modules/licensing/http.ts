import 'server-only';
import { NextResponse } from 'next/server';
import { extractClientIp } from './helpers';

export const posCorsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};

export function corsPreflightResponse() {
  return new NextResponse(null, {
    status: 204,
    headers: posCorsHeaders,
  });
}

export async function handlePosPost(
  request: Request,
  handler: (
    payload: Record<string, unknown>,
    ipAddress: string | null,
  ) => Promise<{ status: number; body: Record<string, unknown> }>,
) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: posCorsHeaders },
    );
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json(
      { error: 'Expected JSON object payload.' },
      { status: 400, headers: posCorsHeaders },
    );
  }

  try {
    const result = await handler(
      body as Record<string, unknown>,
      extractClientIp(request),
    );
    return NextResponse.json(result.body, {
      status: result.status,
      headers: posCorsHeaders,
    });
  } catch {
    return NextResponse.json(
      { error: 'License service unavailable. Try again shortly.' },
      { status: 500, headers: posCorsHeaders },
    );
  }
}
