import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const template = await db.emailTemplate.findUnique({ where: { id } });
  if (!template) {
    return NextResponse.json({ success: false, error: 'Template not found' }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: template });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { name, subject, designJson, htmlContent, category } = body;

  const existing = await db.emailTemplate.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Template not found' }, { status: 404 });
  }

  const updated = await db.emailTemplate.update({
    where: { id },
    data: {
      ...(name ? { name: String(name).trim() } : {}),
      ...(subject ? { subject: String(subject).trim() } : {}),
      ...(htmlContent !== undefined ? { htmlContent: String(htmlContent) } : {}),
      ...(designJson !== undefined ? { designJson: designJson || null } : {}),
      ...(category ? { category: String(category).trim().toLowerCase() } : {}),
    },
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const existing = await db.emailTemplate.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Template not found' }, { status: 404 });
  }

  await db.emailTemplate.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Template deleted' });
}

export const GET = route('read', handleGET);
export const PUT = route('content:write', handlePUT);
export const DELETE = route('content:write', handleDELETE);
