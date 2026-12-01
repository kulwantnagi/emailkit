import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

export const dynamic = 'force-dynamic';

async function handleGET() {
  try {
    // Quick connectivity probe without exposing table schemas, counts, or user rows
    await db.$queryRawUnsafe('SELECT 1');
    return NextResponse.json(
      {
        status: 'healthy',
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  } catch (err) {
    console.error('Health check probe failed:', err);
    return NextResponse.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  }
}

export const GET = route.public(handleGET);
