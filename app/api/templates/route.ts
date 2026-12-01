import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET() {
  const templates = await db.emailTemplate.findMany({
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ success: true, data: templates });
}

async function handlePOST(req: NextRequest) {
  const { name, subject, designJson, htmlContent, category } = await req.json();

  if (!name || !subject || !htmlContent) {
    return NextResponse.json({ success: false, error: 'Name, subject, and HTML content are required' }, { status: 400 });
  }

  const template = await db.emailTemplate.create({
    data: {
      name,
      subject,
      designJson: designJson || null,
      htmlContent,
      category: category || 'marketing',
    },
  });

  return NextResponse.json({ success: true, data: template });
}

export const GET = route('read', handleGET);
export const POST = route('content:write', handlePOST);
