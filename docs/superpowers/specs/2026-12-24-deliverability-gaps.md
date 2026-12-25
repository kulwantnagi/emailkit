# Deliverability gaps: what EmailKit needs to send like a world-class platform

Date: 24 Dec 2026. Source: a code comparison with marclou/mailcheap (commit 73dad0f, 23 Dec 2026), a newsletter app that
runs on Amazon SES. Feature parity is not the goal. This lists the sending and deliverability behavior EmailKit lacks.

## Where EmailKit stands

It already has one-click unsubscribe (RFC 8058) and signed unsubscribe and click links. Hard bounces and complaints
suppress the address. Three soft bounces within 30 days retire it. It checks SPF, DKIM (not on SES) and DMARC, supports
double opt-in, refuses to send without a postal address and shows a health card. It sends campaigns in batches from a
one-minute tick ([lib/campaigns/queue.ts](../../../lib/campaigns/queue.ts)).

The common gap: EmailKit reports problems but never acts on them. Bad rates don't stop a send. Throttling and deferrals
are ignored. Machine opens count as readers. Bad addresses get in.

## Requirements

### R1. Reputation guards
- **R1.1 Campaign auto-pause.** A sending campaign pauses once its own counts pass any **pause** level. Its owner can
  resume it.
- **R1.2 Instance sending stop.** All marketing sending (campaigns, sequences, workflow emails) stops once the last 7
  days pass any **block** level. Only an admin can lift it. Opt-in confirmations, password resets, team invites and
  alerts keep going.
- **R1.3 Retry when throttled.** A send the provider refused for rate or throttling, before accepting it, is tried again
  later, never more than 3 times. Any other failure is final, as now. Nothing that may have been accepted is sent twice.
- **R1.4 Provider pace.** On SES, the batch size and the pace come from the account's `MaxSendRate` and remaining
  24-hour quota. Other providers keep the configured batch size.
- **R1.5 Alerts.** A pause, a stop, a blocklist listing or a high Gmail spam rate emails every super_admin and admin
  once, and shows as a banner on the dashboard until resolved.

### R2. Honest measurement
- **R2.1 Machine opens and clicks.** Opens and clicks from scanners, or from no user agent, or within 120 seconds of the
  send, are recorded as machine events. They don't count in stats or engagement, and they don't fire link triggers.
- **R2.2 Full provider events.** SES (Delivery, DeliveryDelay, Reject, Rendering Failure, Bounce subtypes), Resend
  (`email.delivered`, `email.delivery_delayed`) and Brevo (`delivered`, `deferred`) events are all recorded on the email.
- **R2.3 Bounce reasons.** Provider bounce text is sorted into a kind: unsolicited refusal, blocklist, mailbox full,
  abandoned mailbox, no such user, rate limited or other. The dashboard shows a short, safe reason.
- **R2.4 Refusal rate.** "Refused as unsolicited" counts toward the pause level.
- **R2.5 Inbox providers.** Every email records its inbox provider (gmail, outlook, yahoo, icloud, other). Campaign
  reports break results down by provider.
- **R2.6 Headers.** Every marketing email carries `Feedback-ID` and `List-Id`.
- **R2.7 Google Postmaster Tools.** An admin connects it once with Google OAuth. Each day EmailKit reads the domain's
  Gmail spam rate. At or above the pause level, campaigns pause; at or above the block level, sending stops (R1.2).
- **R2.8 Blocklist detection.** Refusals that name a blocklist, from 3 or more recipient domains within an hour, raise
  an alert (R1.5).

### R3. Pre-send review
- **R3.1 Checklist.** Before a send or schedule, checks run, and blocking ones refuse the send. The size check is part of
  it: rendered email over 100,000 bytes (Gmail clips at 102 KB and hides the unsubscribe link).
- **R3.2 SES identity and account.** The domain check reads SES DKIM status, MAIL FROM status, production access
  (sandbox) and enforcement status from the SES API, instead of saying it can't check.

### R4. List quality
- **R4.1 Address check.** Every new address, from forms, the API, imports and webhooks, gets a syntax check, typo fix
  (`gmial.com` → `gmail.com`), role, throwaway and spam-trap checks, and an MX lookup.
- **R4.2 Form bot protection.** Cloudflare Turnstile and a honeypot field on forms. A form whose confirmation or welcome
  emails bounce heavily stops sending them until an admin releases it.
- **R4.3 Automatic list cleanup.** A reader who ignored 6 campaigns over 180 days, or never engaged after 3 campaigns
  over 30 days, gets one "still want this?" email. No click within 14 days means `DORMANT`: no more marketing until they
  engage or sign up again.
- **R4.4 Dead mailboxes and domains.** A bounce saying the mailbox is abandoned, or a mailbox still full 7 days later
  with nothing delivered since, retires the contact. A weekly MX recheck retires contacts whose domain lost its mail
  server, after two failures at least 24 hours apart.

### R5. Ramped sending
- **R5.1 Staged first sends.** Contacts EmailKit never emailed go out in steps: 1,000, then 30% (at least 1,000, at most
  5,000), then the rest. Each step waits for its results, and the campaign pauses if they pass the pause levels.
- **R5.2 Domain warm-up.** A sending domain registered in the last 30 days, or with no EmailKit sending history, has a
  daily Gmail cap: 2,000 on day one, doubling after each good day up to 16,000, then ×1.5.
- **R5.3 Inbox back-off.** If Gmail or Yahoo defers at least 20 emails and at least 10% of those sent to it within 60
  minutes, sending to that provider waits 6 hours. Gmail then restarts at half the previous day's Gmail volume (at least
  200).

### Not in scope
Mailcheap's multi-tenant protections: sender review, AI content moderation, account blocking, a cross-account
suppression list, and billing. Each EmailKit instance has a single owner.

## Thresholds (copied from mailcheap's `lib/config.js`)

| Level | Bounce | Complaint | Refusal | Unsubscribe |
|---|---|---|---|---|
| pause (campaign) | > 2.5% with ≥ 5 | > 0.08% with ≥ 2 | > 2% with ≥ 10 | > 2% with ≥ 20 |
| block (instance, 7 days) | > 5% with ≥ 10 | > 0.3% with ≥ 3 | — | — |
| Gmail Postmaster spam rate | pause ≥ 0.08% | block ≥ 0.3% | | |

Staged first sends: waitMinutes 30, resultsShare 0.9, resultsWaitMinutes 60, minResultsShare 0.5. Gmail warm-up:
firstDay 2000, growth 2, slowGrowth 1.5, fastUntil 16000, lookbackDays 45, newDomainDays 30. Back-off: hours 6,
minFirstDay 200, minDeferred 20, minDeferredShare 0.1, windowMinutes 60. Scanner window: 120 s. Full mailbox: 7 days.
Max email size: 100,000 bytes.
