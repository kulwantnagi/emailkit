import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { contactIntake } from '@/lib/contacts/intake';
import { route } from '@/lib/http/route';

async function handlePOST(req: NextRequest) {
  const { contactIds, tagId, action } = await req.json();

  if (!Array.isArray(contactIds) || contactIds.length === 0 || !tagId) {
    return NextResponse.json({ success: false, error: 'contactIds array and tagId are required' }, { status: 400 });
  }

  if (action === 'remove') {
    await db.contactTag.deleteMany({
      where: {
        tagId,
        contactId: { in: contactIds },
      },
    });
    return NextResponse.json({ success: true, message: `Tag removed from ${contactIds.length} subscribers` });
  }

  // Default action: 'add'
  for (const contactId of contactIds) {
    await contactIntake.tag(contactId, { id: tagId }, { kind: 'API' });
  }

  return NextResponse.json({ success: true, message: `Tag added to ${contactIds.length} subscribers` });
}

export const POST = route('audience:write', handlePOST);
