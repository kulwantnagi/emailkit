import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding EmailKit platform...');

  // 1. Email Settings
  await prisma.emailSetting.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      provider: 'SES',
      fromName: process.env.DEFAULT_FROM_NAME || 'EmailKit',
      fromEmail: process.env.DEFAULT_FROM_EMAIL || 'mail@emailkit.online',
      smtpHost: '',
      smtpPort: 587,
      smtpSecure: false,
    },
    update: {},
  });

  // 2. Default Tags
  const tagNames = ['newsletter', 'vip', 'webinar-lead', 'welcome-sequence', 'course-student'];
  for (const name of tagNames) {
    await prisma.tag.upsert({
      where: { name },
      create: { name, color: '#6366f1' },
      update: {},
    });
  }

  // 3. Default Email Templates
  const templates = [
    {
        name: 'Welcome & Onboarding Series',
        subject: 'Welcome to EmailKit! 🎉 Here is your starter guide',
        category: 'onboarding',
        htmlContent: `<div style="max-width: 600px; margin: 0 auto; font-family: -apple-system, sans-serif; background: #ffffff; padding: 36px; border-radius: 12px; border: 1px solid #e2e8f0; color: #1e293b;">
  <h1 style="color: #4f46e5; margin: 0 0 16px; font-size: 24px; font-weight: 800;">Welcome aboard, {{firstName}}! 🚀</h1>
  <p style="font-size: 15px; line-height: 1.6; color: #475569;">We are thrilled to have you with us. We build actionable, high-impact strategies to help you reach your goals faster.</p>
  <div style="background: #f8fafc; border-left: 4px solid #6366f1; border-radius: 8px; padding: 16px; margin: 24px 0;">
    <h3 style="margin: 0 0 8px; font-size: 16px; color: #0f172a;">What to expect:</h3>
    <ul style="margin: 0; padding-left: 20px; font-size: 14px; color: #475569; line-height: 1.8;">
      <li>Actionable insights delivered weekly</li>
      <li>Curated playbooks and case studies</li>
      <li>First access to new tools and automations</li>
    </ul>
  </div>
  <p style="font-size: 14px; color: #64748b; margin-top: 24px;">To your success,<br/><strong>The EmailKit Team</strong></p>
  <div style="border-top: 1px solid #f1f5f9; margin-top: 32px; padding-top: 16px; text-align: center; font-size: 12px; color: #94a3b8;">
    <a href="{{unsubscribeUrl}}" style="color: #64748b;">Unsubscribe</a>
  </div>
</div>`,
      },
      {
        name: 'Product & Course Announcement',
        subject: 'New Release: EmailKit Marketing Platform is Live! 🔥',
        category: 'announcement',
        htmlContent: `<div style="max-width: 600px; margin: 0 auto; font-family: -apple-system, sans-serif; background: #ffffff; padding: 36px; border-radius: 12px; border: 1px solid #e2e8f0; color: #1e293b;">
  <div style="text-align: center; margin-bottom: 24px;">
    <span style="background: #eef2ff; color: #4f46e5; padding: 6px 14px; border-radius: 9999px; font-size: 12px; font-weight: 700;">NEW PLATFORM</span>
    <h1 style="font-size: 26px; font-weight: 800; margin: 16px 0 8px; color: #0f172a;">Special Announcement for {{firstName}}!</h1>
  </div>
  <p style="font-size: 15px; color: #475569; line-height: 1.6;">Our brand-new email marketing and workflow automation platform is live.</p>
  <div style="text-align: center; margin: 32px 0;">
    <a href="https://emailkit.online" style="background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">Explore the Platform →</a>
  </div>
  <p style="text-align: center; font-size: 12px; color: #94a3b8; margin-top: 32px;">
    <a href="{{unsubscribeUrl}}" style="color: #94a3b8;">Unsubscribe</a>
  </p>
</div>`,
      },
    ];

    for (const tpl of templates) {
      const exists = await prisma.emailTemplate.findFirst({ where: { name: tpl.name } });
      if (!exists) {
        await prisma.emailTemplate.create({ data: tpl });
      }
    }

  // 4. Default Welcome Workflow
  const existingWf = await prisma.workflow.findFirst({
    where: { name: 'Automated Subscriber Welcome Series' },
  });

  if (!existingWf) {
    await prisma.workflow.create({
      data: {
        name: 'Automated Subscriber Welcome Series',
        description: 'Auto-sends welcome email to new subscribers, waits 2 days, and tags them as onboarded.',
        triggerType: 'SUBSCRIBER_CREATED',
        status: 'ACTIVE',
        steps: {
          create: [
            {
              stepNumber: 1,
              stepType: 'TRIGGER',
              actionType: 'SUBSCRIBER_CREATED',
              config: {},
            },
            {
              stepNumber: 2,
              stepType: 'ACTION',
              actionType: 'SEND_EMAIL',
              config: {
                emailSubject: `Welcome to ${process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit'}! 🎉 (Read this first)`,
                emailBody: '<p>Hi {{firstName}},</p><p>Welcome to our community! We are excited to support your growth.</p>',
              },
            },
            {
              stepNumber: 3,
              stepType: 'DELAY',
              actionType: 'DELAY_DURATION',
              config: {
                amount: 2,
                unit: 'days',
              },
            },
            {
              stepNumber: 4,
              stepType: 'ACTION',
              actionType: 'ASSIGN_TAG',
              config: {
                tagName: 'welcome-sequence-completed',
              },
            },
          ],
        },
      },
    });
  }

  console.log('✅ Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
