import 'server-only';
import { connection } from 'next/server';
import { db } from '@/prisma/db';

export async function GET() {
  await connection();
  try {
    await db.orm.public.User.select('id').first();
    return Response.json(
      { status: 'ok', database: 'connected' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Database health probe failed', {
      correlationId: crypto.randomUUID(),
      errorName: error instanceof Error ? error.name : 'UnknownError',
      errorCode:
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : undefined,
    });
    return Response.json(
      { status: 'error', database: 'disconnected' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
