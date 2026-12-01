import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  confirmationUrl,
  confirmationEmailHtml,
  renderOptInTemplate,
  startDoubleOptIn,
} from './opt-in';

vi.mock('@/lib/db', () => ({
  db: {
    contact: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    emailSetting: {
      findUnique: vi.fn(),
    },
    emailTemplate: {
      findUnique: vi.fn(),
    },
    form: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@/lib/contacts/suppression', () => ({
  getSuppression: vi.fn().mockResolvedValue(null),
  isHardSuppression: vi.fn().mockReturnValue(false),
  liftForOptIn: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/contacts/intake', () => ({
  contactIntake: {
    capture: vi.fn().mockResolvedValue({
      contact: { id: 'contact-123', email: 'user@example.com', firstName: 'Alex' },
      created: true,
    }),
  },
}));

vi.mock('@/lib/email/delivery', () => ({
  sendEmail: vi.fn().mockResolvedValue({ ok: true }),
}));

import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email/delivery';

describe('Double Opt-In Template Rendering', () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = 'test-auth-secret-key-32-chars-long!!';
  });

  it('replaces template variables accurately', () => {
    const template = 'Hello {{firstName}}, welcome to {{senderName}}! Confirm at {{confirmUrl}}.';
    const rendered = renderOptInTemplate(template, {
      firstName: 'Alex',
      senderName: 'EmailKit',
      confirmUrl: 'https://emailkit.online/confirm',
    });
    expect(rendered).toBe('Hello Alex, welcome to EmailKit! Confirm at https://emailkit.online/confirm.');
  });

  it('handles spaces inside curly braces and null firstName', () => {
    const template = 'Confirm {{ senderName }} - {{ firstName }}';
    const rendered = renderOptInTemplate(template, {
      senderName: 'AGS',
      firstName: null,
    });
    expect(rendered).toBe('Confirm AGS - ');
  });

  it('renders default confirmation email HTML when custom fields are omitted', () => {
    const html = confirmationEmailHtml({
      firstName: 'Sarah',
      confirmUrl: 'https://example.com/confirm?c=1',
      senderName: 'Newsletter Pro',
    });
    expect(html).toContain('Confirm your subscription');
    expect(html).toContain('Hi Sarah,');
    expect(html).toContain('Please confirm that you want to receive emails from Newsletter Pro.');
    expect(html).toContain('Yes, subscribe me');
    expect(html).toContain('https://example.com/confirm?c=1');
  });

  it('renders custom heading, message, and buttonText and escapes HTML', () => {
    const html = confirmationEmailHtml({
      firstName: 'Sarah',
      confirmUrl: 'https://example.com/confirm?c=1',
      senderName: 'Newsletter Pro',
      heading: 'Almost inside <VIP>!',
      message: 'Click below to get the exclusive blueprint.\n\nSee you inside!',
      buttonText: 'Confirm & Access Now',
    });
    expect(html).toContain('Almost inside &lt;VIP&gt;!');
    expect(html).toContain('Click below to get the exclusive blueprint.</p>');
    expect(html).toContain('<p style="font-size: 15px; line-height: 1.6; margin: 0 0 16px;">See you inside!</p>');
    expect(html).toContain('Confirm &amp; Access Now');
    expect(html).not.toContain('<script>');
  });
});

describe('startDoubleOptIn Customization Precedence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH_SECRET = 'test-auth-secret-key-32-chars-long!!';
  });

  it('uses form-level custom confirmation subject, heading, message, buttonText', async () => {
    (db.contact.findUnique as any).mockResolvedValue(null);
    (db.contact.update as any).mockResolvedValue({});
    (db.emailSetting.findUnique as any).mockResolvedValue({
      fromName: 'Global Sender',
      optInSubject: 'Global Subject {{senderName}}',
      optInHeading: 'Global Heading',
      optInMessage: 'Global Message',
      optInButtonText: 'Global Button',
    });

    const outcome = await startDoubleOptIn(
      { email: 'user@example.com', firstName: 'Alex' },
      {
        id: 'form-custom',
        optInSubject: 'VIP Confirm: Welcome {{firstName}} to {{senderName}}',
        optInHeading: 'Special VIP Access',
        optInMessage: 'Welcome {{firstName}}! Tap the button below to verify your email.',
        optInButtonText: 'Join the VIP Club',
      },
      'https://example.com'
    );

    expect(outcome).toBe('pending');
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'VIP Confirm: Welcome Alex to Global Sender',
        html: expect.stringContaining('Special VIP Access'),
        text: expect.stringContaining('Welcome Alex! Tap the button below to verify your email.'),
      })
    );
    const callArgs = (sendEmail as any).mock.calls[0][0];
    expect(callArgs.html).toContain('Join the VIP Club');
  });

  it('falls back to global email settings when form fields are not provided', async () => {
    (db.contact.findUnique as any).mockResolvedValue(null);
    (db.contact.update as any).mockResolvedValue({});
    (db.emailSetting.findUnique as any).mockResolvedValue({
      fromName: 'AI Growth Skool',
      optInSubject: 'Global Subject for {{senderName}}',
      optInHeading: 'Global Confirmation Header',
      optInMessage: 'Please confirm for {{senderName}}.',
      optInButtonText: 'Activate Now',
    });

    const outcome = await startDoubleOptIn(
      { email: 'user@example.com', firstName: 'Alex' },
      { id: 'form-standard' },
      'https://example.com'
    );

    expect(outcome).toBe('pending');
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Global Subject for AI Growth Skool',
        html: expect.stringContaining('Global Confirmation Header'),
        text: expect.stringContaining('Activate Now:'),
      })
    );
  });

  it('falls back to default hardcoded strings when neither form nor settings specify templates', async () => {
    (db.contact.findUnique as any).mockResolvedValue(null);
    (db.contact.update as any).mockResolvedValue({});
    (db.emailSetting.findUnique as any).mockResolvedValue({
      fromName: 'AI Growth Skool',
    });

    const outcome = await startDoubleOptIn(
      { email: 'user@example.com', firstName: 'Alex' },
      { id: 'form-standard' },
      'https://example.com'
    );

    expect(outcome).toBe('pending');
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Please confirm your subscription to AI Growth Skool',
        html: expect.stringContaining('Confirm your subscription'),
        text: expect.stringContaining('Please confirm your subscription to AI Growth Skool:'),
      })
    );
  });

  it('uses a pre-created EmailTemplate when optInTemplateId is specified', async () => {
    (db.contact.findUnique as any).mockResolvedValue(null);
    (db.contact.update as any).mockResolvedValue({});
    (db.emailSetting.findUnique as any).mockResolvedValue({
      fromName: 'AI Growth Skool',
    });
    (db.emailTemplate.findUnique as any).mockResolvedValue({
      id: 'template-welcome',
      name: 'Custom Welcome Template',
      subject: 'Welcome to the inner circle, {{firstName}}!',
      htmlContent: '<html><body><h1>Welcome {{firstName}} to {{senderName}}</h1><p><a href="{{confirmUrl}}">Click to verify</a></p></body></html>',
    });

    const outcome = await startDoubleOptIn(
      { email: 'user@example.com', firstName: 'Alex' },
      { id: 'form-with-template', optInTemplateId: 'template-welcome' },
      'https://example.com'
    );

    expect(outcome).toBe('pending');
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Welcome to the inner circle, Alex!',
        html: expect.stringContaining('Welcome Alex to AI Growth Skool'),
      })
    );
    const callArgs = (sendEmail as any).mock.calls[0][0];
    expect(callArgs.html).toContain('https://example.com/api/confirm?c=contact-123');
  });

  it('auto-injects confirm button into template html if {{confirmUrl}} is not in template', async () => {
    (db.contact.findUnique as any).mockResolvedValue(null);
    (db.contact.update as any).mockResolvedValue({});
    (db.emailSetting.findUnique as any).mockResolvedValue({
      fromName: 'AI Growth Skool',
    });
    (db.emailTemplate.findUnique as any).mockResolvedValue({
      id: 'template-simple',
      name: 'Simple Letter',
      subject: 'Hey {{firstName}}',
      htmlContent: '<html><body><p>Thanks for joining!</p></body></html>',
    });

    await startDoubleOptIn(
      { email: 'user@example.com', firstName: 'Alex' },
      { id: 'form-auto-inject', optInTemplateId: 'template-simple', optInButtonText: 'Confirm Your Email Now' },
      'https://example.com'
    );

    const callArgs = (sendEmail as any).mock.calls[0][0];
    expect(callArgs.html).toContain('Confirm Your Email Now');
    expect(callArgs.html).toContain('https://example.com/api/confirm?c=contact-123');
  });
});
