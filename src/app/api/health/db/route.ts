import { db } from '@/prisma/db';

export async function GET() {
    try {
        await db.orm.public.User.all();

        return Response.json({
            status: 'ok',
            database: 'connected',
        });
    } catch (error) {
        console.error('Database connection error:', error);
        return Response.json({
            status: 'error',
            database: 'disconnected',
        }, { status: 503 });
    }
}