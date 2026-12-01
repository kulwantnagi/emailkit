import { db } from '@/lib/db';
import { createHash } from 'node:crypto';

/**
 * Call before deleting contacts. Anyone who had unsubscribed or bounced goes on the
 * suppression list, so deleting them (or re-importing an old file) can't quietly
 * subscribe them again. One statement per call; a bounce outranks an unsubscribe.
 */
export async function rememberOptOuts(contactIds: string[]): Promise<void> {
  if (contactIds.length === 0) return;
  await db.$executeRawUnsafe(
    `INSERT INTO "Suppression" ("id", "email", "reason", "createdAt")
     SELECT lower(hex(randomblob(12))), "email",
            CASE WHEN "status" = 'BOUNCED' THEN 'BOUNCED' ELSE 'UNSUBSCRIBED' END,
            strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       FROM "Contact"
      WHERE "id" IN (SELECT value FROM json_each(?)) AND "status" IN ('UNSUBSCRIBED', 'BOUNCED')
     ON CONFLICT("email") DO UPDATE SET "reason" = CASE
       WHEN "Suppression"."reason" = 'UNSUBSCRIBED' AND excluded."reason" = 'BOUNCED' THEN 'BOUNCED'
       ELSE "Suppression"."reason" END`,
    JSON.stringify(contactIds)
  );
}

/**
 * Anonymizes PII in historical logs (BroadcastRecipient, EmailLog, UnsubscribeFeedback)
 * for deleted contacts to comply with DPDPA 2023 Section 8(7) and GDPR Article 17 (Right to Erasure).
 * Aggregate metrics and counts remain valid while personal identifiers are irreversibly purged.
 */
export async function anonymizeContactLogs(contactIds: string[]): Promise<void> {
  if (contactIds.length === 0) return;

  try {
    const contacts = await db.contact.findMany({
      where: { id: { in: contactIds } },
      select: { id: true, email: true },
    });

    for (const contact of contacts) {
      const maskedEmail = `erased_${createHash('sha256').update(contact.email).digest('hex').slice(0, 12)}@anonymized.invalid`;

      // 1. Mask BroadcastRecipient PII
      await db.broadcastRecipient.updateMany({
        where: {
          OR: [{ contactId: contact.id }, { email: contact.email }],
        },
        data: {
          name: null,
          email: maskedEmail,
        },
      });

      // 2. Mask EmailLog PII
      await db.emailLog.updateMany({
        where: {
          OR: [{ contactId: contact.id }, { toEmail: contact.email }],
        },
        data: {
          toEmail: maskedEmail,
          contactId: null,
        },
      });

      // 3. Clear free-text survey comments that might contain personal data
      await db.unsubscribeFeedback.updateMany({
        where: { contactId: contact.id },
        data: { comment: null },
      });
    }
  } catch (error) {
    console.error('Failed to anonymize historical contact logs:', error);
  }
}

