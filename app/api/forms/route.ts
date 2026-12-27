import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { formFieldError, webUrlOrNull } from '@/lib/forms/web-url';
import { route, type RouteUser } from '@/lib/http/route';
import { can } from '@/lib/auth/roles';

async function handleGET(_req: NextRequest, _ctx: unknown, user: RouteUser) {
  const forms = await db.form.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: { submissions: true },
      },
    },
  });

  // Enrich with Tag details
  const tagIds = forms.map((f) => f.tagId).filter(Boolean) as string[];
  const tags = await db.tag.findMany({
    where: { id: { in: tagIds } },
  });
  const tagMap = new Map(tags.map((t) => [t.id, t]));

  const enriched = forms.map((f) => ({
    ...f,
    tag: f.tagId ? tagMap.get(f.tagId) || null : null,
    conversionRate:
      f.viewsCount > 0
        ? ((f.submissionsCount / f.viewsCount) * 100).toFixed(1)
        : '0.0',
  }));

  // canRelease tells the page whether to show the Release button; the route still enforces it.
  return NextResponse.json({ success: true, data: enriched, canRelease: can(user.role, 'campaigns:send') });
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const {
    name,
    type = 'INLINE',
    title = 'Subscribe to our newsletter',
    description,
    buttonText = 'Subscribe',
    successMessage = 'Thank you for subscribing!',
    redirectUrl,
    tagId,
    doubleOptIn,
    optInTemplateId,
    optInSubject,
    optInHeading,
    optInMessage,
    optInButtonText,
  } = body;

  const fieldError = formFieldError(body);
  if (fieldError) return NextResponse.json({ success: false, error: fieldError }, { status: 400 });

  if (!name) {
    return NextResponse.json({ success: false, error: 'Form name is required' }, { status: 400 });
  }

  const form = await db.form.create({
    data: {
      name,
      type,
      title,
      description: description || null,
      buttonText,
      successMessage,
      redirectUrl: webUrlOrNull(redirectUrl),
      tagId: tagId || null,
      doubleOptIn: Boolean(doubleOptIn),
      optInTemplateId: typeof optInTemplateId === 'string' ? optInTemplateId.trim() || null : null,
      optInSubject: typeof optInSubject === 'string' ? optInSubject.trim() || null : null,
      optInHeading: typeof optInHeading === 'string' ? optInHeading.trim() || null : null,
      optInMessage: typeof optInMessage === 'string' ? optInMessage.trim() || null : null,
      optInButtonText: typeof optInButtonText === 'string' ? optInButtonText.trim() || null : null,
    },
  });

  return NextResponse.json({ success: true, data: form }, { status: 201 });
}

export const GET = route('read', handleGET);
export const POST = route('content:write', handlePOST);
