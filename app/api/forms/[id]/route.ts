import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { formFieldError, webUrlOrNull } from '@/lib/forms/web-url';
import { route } from '@/lib/http/route';
import { resolveAlert } from '@/lib/deliverability/alerts';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const form = await db.form.findUnique({
    where: { id },
    include: {
      submissions: {
        take: 50,
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!form) {
    return NextResponse.json({ success: false, error: 'Form not found' }, { status: 404 });
  }

  let tag = null;
  if (form.tagId) {
    tag = await db.tag.findUnique({ where: { id: form.tagId } });
  }

  return NextResponse.json({ success: true, data: { ...form, tag } });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const {
    name,
    type,
    title,
    description,
    buttonText,
    successMessage,
    redirectUrl,
    tagId,
    status,
    doubleOptIn,
    optInTemplateId,
    optInSubject,
    optInHeading,
    optInMessage,
    optInButtonText,
  } = body;

  const fieldError = formFieldError(body);
  if (fieldError) return NextResponse.json({ success: false, error: fieldError }, { status: 400 });

  const updated = await db.form.update({
    where: { id },
    data: {
      ...(name ? { name } : {}),
      ...(type ? { type } : {}),
      ...(title ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(buttonText ? { buttonText } : {}),
      ...(successMessage ? { successMessage } : {}),
      ...(redirectUrl !== undefined ? { redirectUrl: webUrlOrNull(redirectUrl) } : {}),
      ...(tagId !== undefined ? { tagId } : {}),
      ...(doubleOptIn !== undefined ? { doubleOptIn: Boolean(doubleOptIn) } : {}),
      ...(optInTemplateId !== undefined ? { optInTemplateId: typeof optInTemplateId === 'string' ? optInTemplateId.trim() || null : null } : {}),
      ...(optInSubject !== undefined ? { optInSubject: typeof optInSubject === 'string' ? optInSubject.trim() || null : null } : {}),
      ...(optInHeading !== undefined ? { optInHeading: typeof optInHeading === 'string' ? optInHeading.trim() || null : null } : {}),
      ...(optInMessage !== undefined ? { optInMessage: typeof optInMessage === 'string' ? optInMessage.trim() || null : null } : {}),
      ...(optInButtonText !== undefined ? { optInButtonText: typeof optInButtonText === 'string' ? optInButtonText.trim() || null : null } : {}),
      ...(status ? { status } : {}),
    },
  });

  // Forms without double opt-in are no longer checked, so their alert would stay open.
  if (doubleOptIn !== undefined && !doubleOptIn) await resolveAlert(`confirmation_rate:${id}`);

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await db.form.delete({ where: { id } });
  await resolveAlert(`signup_hold:${id}`);
  await resolveAlert(`confirmation_rate:${id}`);
  return NextResponse.json({ success: true, message: 'Form deleted' });
}

export const GET = route('read', handleGET);
export const PUT = route('content:write', handlePUT);
export const DELETE = route('content:write', handleDELETE);
