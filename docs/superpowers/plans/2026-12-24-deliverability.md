# Deliverability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make EmailKit protect its sending reputation on its own: pause or stop bad sends, measure only real readers, keep bad addresses out, check before sending, and ramp new domains and contacts.

**Architecture:** Each decision lives in a pure function under a new `lib/deliverability/` folder, tested without a database. Thin wiring calls these from the existing modules: the campaign queue (`lib/campaigns/queue.ts`), the outbox (`lib/email/outbound.ts`), the provider webhook (`app/api/webhooks/[provider]/route.ts`), contact intake (`lib/contacts/intake.ts`) and the one-minute tick (`lib/scheduling/tick.ts`). Each schema change is one SQL migration plus a `schema.prisma` edit.

**Tech Stack:** Next.js 16, Prisma 6 (SQLite locally, Cloudflare D1 in production), Vitest, aws4fetch for SES, DNS over HTTPS through Cloudflare.

**Spec:** [docs/superpowers/specs/2026-12-24-deliverability-gaps.md](../specs/2026-12-24-deliverability-gaps.md). The requirement ids (R1.1 and so on) and the threshold table there are binding.

## Global Constraints

- Both runtimes must work: Cloudflare Workers with D1 (mail.aigrowthskool.com) and Node with SQLite (kit.koursely.com on OpenShip). No new npm dependency without a reason stated in its task.
- Stay on npm. OpenShip's build runs npm, so this project must not switch to pnpm.
- Migrations: the next free numbers from `prisma/migrations/0012_…sql`, one file per task that changes the schema. SQLite-compatible `ALTER TABLE … ADD COLUMN` / `CREATE TABLE`, mirrored in `prisma/schema.prisma`. Never edit an earlier migration.
- Statuses stay strings with a comment in `schema.prisma` listing every value, as in the existing models.
- Tests sit next to their code as `*.test.ts` and run with `npx vitest run <path>`. The full suite is `npm test` and must stay green (currently 254 tests).
- Thresholds are the numbers in the spec's table, in one place: `lib/deliverability/limits.ts`. No other file hard-codes them.
- UI copy is plain and short, says what to do, and matches existing settings pages.
- Never send the same email twice. When the outcome of a send is unknown, it counts as sent.
- Opt-in confirmations, password resets, team invites and alerts are never blocked by R1.2, R5.2 or R5.3.

## Review Focus

1. **Small sends:** 1 complaint in a 40-email campaign must not pause it. The minimum counts in `LIMITS` gate every rate. Test: Task 1 `does not pause below the minimum count`.
2. **Resume loop:** a campaign resumed after a pause must not pause again at once on the same old counts. Resume sets `pauseOverrideAt`, and later judging counts only emails sent after it. Test: Task 2 `resumed campaign judges only emails sent after resume`.
3. **Late webhooks:** bounces arriving after a campaign is `SENT` must not flip it to `PAUSED`. They still count toward the 7-day block. Test: Task 2 `late bounce on a sent campaign does not pause it`.
4. **Ambiguous failures:** a timeout or a 5xx from the provider might have been accepted, so it is never retried. Only throttle-class errors are. Test: Task 4 `5xx is final, Throttling is retried`.
5. **Missing data fails safe:** no user agent counts as a machine, a DNS lookup failure never marks an address invalid, and a Postmaster API failure never stops sending. Tests: Task 7 `missing user agent is machine`, Task 17 `DNS failure gives unknown, not invalid`, Task 13 `API error leaves sending as it was`.

---

## File structure

```
lib/deliverability/
  limits.ts              thresholds (spec table), the only place they live
  rate-levels.ts         judgeRates(counts, level) → verdict
  campaign-guard.ts      counts for one campaign + pause decision (DB)
  sending-stop.ts        instance stop: judge 7 days, read/clear the stop (DB)
  transient.ts           isRetryableSendError(error)
  pace.ts                batch size and spacing from provider limits
  alerts.ts              raise/resolve alerts, email admins once (DB)
  machine.ts             isLikelyMachine(...)
  bounce-reasons.ts      classifyBounce(text), safeReason(text)
  inbox-provider.ts      inboxProviderOf(email)
  headers.ts             feedbackId(...), listId(...)
  postmaster.ts          Google OAuth + Postmaster calls (fetch injected)
  blocklist.ts           blocklist refusal counting
  presend.ts             runPresendChecks(...)
  address-check.ts       checkAddress(email, deps)
  data/typos.ts, data/role-locals.ts, data/disposable-domains.txt
  turnstile.ts           verifyTurnstile(token, ip, secret, fetch)
  signup-health.ts       form bounce hold and confirmation rate
  cleanup.ts             sunset candidates + last-chance flow
  dead-mailboxes.ts      full/abandoned mailboxes, MX recheck
  first-send.ts          staged steps for never-emailed contacts
  warmup.ts              Gmail daily cap
  backoff.ts             inbox back-off decisions
lib/email/ses-account.ts  SES GetAccount + GetEmailIdentity (SigV4, as ses.ts)
```

---

## Phase 1: Reputation guards (R1)

Ships alone. After this phase a bad list can no longer burn the domain in one send.

### Task 1: Thresholds and rate judging

**Files:**
- Create: `lib/deliverability/limits.ts`, `lib/deliverability/rate-levels.ts`
- Test: `lib/deliverability/rate-levels.test.ts`

**Interfaces:**
- Produces:
  - `LIMITS` (the spec table: `pause`, `block`, `postmaster`, `FIRST_SEND`, `GMAIL_WARMUP`, `BACKOFF`, `SCANNER_WINDOW_MS = 120_000`, `FULL_MAILBOX_DAYS = 7`, `MAX_EMAIL_BYTES = 100_000`)
  - `type RateCounts = { sent: number; bounced: number; complained: number; refused: number; unsubscribed: number }`
  - `type Metric = 'bounce' | 'complaint' | 'refusal' | 'unsubscribe'`
  - `type RateVerdict = { level: 'pause' | 'block'; metric: Metric; rate: number; limit: number } | null`
  - `judgeRates(counts: RateCounts, level: 'pause' | 'block'): RateVerdict`
  - `describeVerdict(v: NonNullable<RateVerdict>): string`, e.g. `"Bounce rate of 3.00% (limit 2.50%)"`

- [ ] **Step 1: Write the failing tests**

```ts
it('pauses past 2.5% bounces with at least 5', () =>
  expect(judgeRates({ sent: 200, bounced: 6, complained: 0, refused: 0, unsubscribed: 0 }, 'pause'))
    .toEqual({ level: 'pause', metric: 'bounce', rate: 0.03, limit: 0.025 }));
it('does not pause below the minimum count', () =>
  expect(judgeRates({ sent: 40, bounced: 0, complained: 1, refused: 0, unsubscribed: 0 }, 'pause')).toBeNull());
it('blocks past 0.3% complaints with at least 3', () =>
  expect(judgeRates({ sent: 900, bounced: 0, complained: 3, refused: 0, unsubscribed: 0 }, 'block')?.metric).toBe('complaint'));
it('block level ignores unsubscribes', () =>
  expect(judgeRates({ sent: 100, bounced: 0, complained: 0, refused: 0, unsubscribed: 50 }, 'block')).toBeNull());
it('checks bounce before complaint', () =>
  expect(judgeRates({ sent: 100, bounced: 10, complained: 5, refused: 0, unsubscribed: 0 }, 'pause')?.metric).toBe('bounce'));
it('zero sent is null', () => expect(judgeRates({ sent: 0, bounced: 9, complained: 9, refused: 9, unsubscribed: 9 }, 'pause')).toBeNull());
it('describes a verdict', () =>
  expect(describeVerdict({ level: 'pause', metric: 'bounce', rate: 0.03, limit: 0.025 })).toBe('Bounce rate of 3.00% (limit 2.50%)'));
```

- [ ] **Step 2:** Run `npx vitest run lib/deliverability/rate-levels.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement both files. A metric is over a level when its limit exists for that level, `count >= min` and `count / sent > rate`. Metrics are checked in the order bounce, complaint, refusal, unsubscribe.
- [ ] **Step 4:** Run the test again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): thresholds and rate judging`

### Task 2: Campaign auto-pause and resume (R1.1)

**Files:**
- Create: `prisma/migrations/0012_campaign_pause.sql`, `lib/deliverability/campaign-guard.ts`, `app/api/campaigns/[id]/resume/route.ts`
- Modify: `prisma/schema.prisma` (Broadcast), `lib/campaigns/queue.ts` (`processCampaign`, `processDueCampaigns`), `lib/email/bounces.ts` (`recordDeliveryProblem`), `app/api/unsubscribe/route.ts`, campaign detail page under `app/campaigns/[id]/` (paused banner + Resume button), `app/api/campaigns/[id]/cancel/route.ts` (allow cancelling PAUSED)
- Test: `lib/deliverability/campaign-guard.test.ts`, `app/api/campaigns/[id]/resume/route.test.ts`

**Schema:** `Broadcast.status` gains `PAUSED`. New columns: `pausedAt DateTime?`, `pausedReason String?`, `pauseOverrideAt DateTime?`.

**Interfaces:**
- Consumes: `judgeRates`, `describeVerdict` (Task 1)
- Produces:
  - `campaignCounts(broadcastId: string, since?: Date | null): Promise<RateCounts>`. Built from `EmailLog` rows with origin CAMPAIGN whose `originId` belongs to the broadcast. `sent` = status SENT, `bounced` = status BOUNCED, `complained` = COMPLAINED, `unsubscribed` = `unsubscribedAt` set, `refused` = 0 until Task 10. With `since`, only rows created after it count.
  - `checkCampaignHealth(broadcastId: string): Promise<RateVerdict>`. Does nothing unless the status is SENDING. Judges `campaignCounts(id, pauseOverrideAt)` at `pause`. On a verdict, sets status PAUSED, `pausedAt` and `pausedReason = describeVerdict(v)`, releases `lockedUntil`, and calls `raiseAlert` (Task 6, a no-op stub until then).
  - `POST /api/campaigns/[id]/resume` (admin/editor): PAUSED → SENDING, `pauseOverrideAt = now`, clears `pausedReason`. Any other status → 409.

- [ ] **Step 1: Write failing tests** with the db mocked as in `lib/email/soft-bounces.test.ts`:
  - `pauses a sending campaign past the bounce level`: counts {sent 200, bounced 6}, so the update has status PAUSED and a reason containing `"Bounce rate of 3.00%"`.
  - `late bounce on a sent campaign does not pause it`: status SENT, so no update.
  - `resumed campaign judges only emails sent after resume`: `campaignCounts` is called with `pauseOverrideAt`.
  - resume route: PAUSED → 200 with SENDING; SENT → 409.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. Call `checkCampaignHealth` (a) in `processCampaign` before each 25-contact page, stopping the loop when the campaign is no longer SENDING, and (b) at the end of `recordDeliveryProblem` and of the unsubscribe handler, for the broadcast behind the email. `processDueCampaigns` already selects only SENDING, so PAUSED campaigns sit still.
- [ ] **Step 4:** Run the tests, then `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): pause a send past bounce, complaint or unsubscribe limits`

### Task 3: Instance sending stop (R1.2)

**Files:**
- Create: `prisma/migrations/0013_sending_stop.sql`, `lib/deliverability/sending-stop.ts`, `app/api/settings/sending-stop/route.ts`
- Modify: `prisma/schema.prisma` (EmailSetting: `sendingStoppedAt DateTime?`, `sendingStoppedReason String?`), `lib/campaigns/queue.ts`, `lib/sequences-processor.ts`, `lib/workflows/executor.ts` (its email step), `lib/scheduling/tick.ts`, `app/settings/delivery/page.tsx` (stop banner with a Lift button), `components/dashboard/*` health card (show the stop)
- Test: `lib/deliverability/sending-stop.test.ts`

**Interfaces:**
- Consumes: `judgeRates` (Task 1), `raiseAlert` (Task 6)
- Produces:
  - `instanceCounts(days = 7): Promise<RateCounts>`, over all EmailLog rows of the last 7 days
  - `evaluateSendingStop(now?: Date): Promise<RateVerdict>`. Judges `instanceCounts(7)` at `block`. On a verdict, with no stop already on, sets the stop and raises an alert.
  - `sendingStopped(): Promise<{ stopped: boolean; reason: string | null }>`
  - `liftSendingStop(userId: string): Promise<void>`. Clears the stop and writes an audit log entry. After a lift, `evaluateSendingStop` ignores the counts from before the lift, which needs a `sendingStopLiftedAt` column added in this migration.
  - `DELETE /api/settings/sending-stop` (super_admin, admin) → `liftSendingStop`

- [ ] **Step 1: Failing tests:**
  - `stops past 5% bounces over 7 days`
  - `does not stop twice` (a stop already set means no second update and no second alert)
  - `lift ignores counts from before it`
  - `sendingStopped reads the setting`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The tick calls `evaluateSendingStop` once every 10 minutes (`now.getMinutes() % 10 === 0`). `processDueCampaigns`, `processDueSequences` and the workflow email step return early while `sendingStopped().stopped`, with workflow runs staying RUNNING so they continue after a lift. `sendEmail` in `lib/email/delivery.ts` is not gated (Global Constraints).
- [ ] **Step 4:** Run the tests and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): stop all marketing sending past block levels`

### Task 4: Retry throttled sends (R1.3)

**Files:**
- Create: `prisma/migrations/0014_send_retry.sql`, `lib/deliverability/transient.ts`
- Modify: `prisma/schema.prisma` (BroadcastRecipient: status `RETRY`, `attempts Int @default(0)`, `nextAttemptAt DateTime?`), `lib/email/delivery.ts` (`SendEmailResult` gains `retryable?: boolean`), `lib/email/ses.ts` (keep `x-amzn-errortype` and the HTTP status on the result), `lib/campaigns/queue.ts`
- Test: `lib/deliverability/transient.test.ts`, extend `lib/email/ses.test.ts`

**Interfaces:**
- Produces:
  - `isRetryableSendError(e: { status?: number; type?: string; message?: string }): boolean`. True only for HTTP 429, an SES type of `TooManyRequestsException`, `Throttling` or `LimitExceededException`, a message matching `/maximum sending rate exceeded|rate exceeded|throttl/i`, or a connection refused before any request was written (`ECONNREFUSED`). Everything else is false, including 5xx and timeouts.
  - `RETRY_DELAYS_MIN = [1, 5, 15]`, `MAX_ATTEMPTS = 3`
  - `SesResult` / `SendEmailResult` gain `status?: number`, `errorType?: string`, `retryable?: boolean`

- [ ] **Step 1: Failing tests:**
  - `Throttling is retried`, `429 is retried`
  - `5xx is final, Throttling is retried` (`{status:500}` gives false)
  - `timeout is final`
  - ses: a 429 response gives `{ ok:false, retryable:true }`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. In `deliverTo`, a retryable failure with `attempts + 1 < MAX_ATTEMPTS` sets status RETRY, increments `attempts` and sets `nextAttemptAt = now + RETRY_DELAYS_MIN[attempts]`, then stops the current batch (the provider is throttling). Otherwise the recipient is FAILED, as now. Each `processCampaign` run first sends due RETRY rows (`nextAttemptAt <= now`, take 25). A campaign isn't finished while it has RETRY rows. The stranded-PENDING rule is unchanged.
- [ ] **Step 4:** Run the tests and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): retry sends the provider throttled`

### Task 5: Pace to the provider's limits (R1.4)

**Files:**
- Create: `lib/email/ses-account.ts`, `lib/deliverability/pace.ts`
- Modify: `lib/campaigns/queue.ts` (`configuredBatchSize` → `planBatch`), `lib/email/settings.ts` + `app/settings/delivery/page.tsx` (`sendBatchSize` 0 means "Automatic (from Amazon SES limits)", the default for SES)
- Test: `lib/email/ses-account.test.ts`, `lib/deliverability/pace.test.ts`

**Interfaces:**
- Produces:
  - `getSesAccount(creds: SesCredentials, fetcher?): Promise<{ maxSendRate: number; max24HourSend: number; sentLast24Hours: number; productionAccess: boolean; enforcementStatus: string; sendingEnabled: boolean } | { error: string }>`. Calls `GET https://email.{region}.amazonaws.com/v2/email/account`, signed like `sendViaSes`. Fields: `SendQuota.MaxSendRate`, `SendQuota.Max24HourSend`, `SendQuota.SentLast24Hours`, `ProductionAccessEnabled`, `EnforcementStatus`, `SendingEnabled`.
  - `planBatch(input: { configured: number; provider: string; ses?: { maxSendRate: number; remaining24h: number } | { error: string }; windowSeconds: number }): { size: number; spacingMs: number }`. Rules: configured ≥ 1 gives that size (capped at 500) with spacing 0. Automatic with SES data gives `size = min(floor(maxSendRate × windowSeconds × 0.8), remaining24h, 2000)` and `spacingMs = ceil(1000 / maxSendRate)`. Automatic with no data or an error gives 40 and 0.
- [ ] **Step 1: Failing tests:**
  - `14/s for 40 s gives 448 at 72 ms`
  - `remaining quota caps the batch` (remaining 100 gives 100)
  - `SES error falls back to 40`
  - `configured 120 is kept`
  - ses-account parses a fixture JSON
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. `processDueCampaigns` reads the SES account once per tick (on SES with automatic size) and sleeps `spacingMs` between `deliver` calls. The tick's 40-second window stays.
- [ ] **Step 4:** Run the tests and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): size batches from the SES send rate and daily quota`

### Task 6: Alerts (R1.5)

**Files:**
- Create: `prisma/migrations/0015_alerts.sql`, `lib/deliverability/alerts.ts`, `app/api/alerts/route.ts` (GET open alerts; POST `{id}` dismiss), `components/dashboard/AlertBanner.tsx`
- Modify: `prisma/schema.prisma` (new `DeliverabilityAlert { id, kind String, key String @unique, message String, createdAt, resolvedAt DateTime?, emailedAt DateTime? }`), the dashboard page (mount the banner), `lib/deliverability/campaign-guard.ts` and `sending-stop.ts` (replace the stub)
- Test: `lib/deliverability/alerts.test.ts`

**Interfaces:**
- Produces:
  - `type AlertKind = 'campaign_paused' | 'sending_stopped' | 'blocklist' | 'postmaster_spam' | 'signup_hold' | 'confirmation_rate'`
  - `raiseAlert(kind: AlertKind, key: string, message: string, deps?: { send?: typeof sendEmail; now?: Date }): Promise<void>`. Upserts by `key`. Emails every user with role super_admin or admin only when the alert is new or was resolved before. The email goes through `sendEmail` with subject `EmailKit: <message>` and a link to `APP_URL`.
  - `resolveAlert(key: string): Promise<void>`
- [ ] **Step 1: Failing tests:**
  - `emails admins once for the same key`
  - `emails again after it was resolved`
  - `a send failure doesn't throw` (the alert is still stored)
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Keys: `campaign_paused:<broadcastId>`, `sending_stopped`, `blocklist:<list>:<yyyy-mm-dd>`, `postmaster_spam:<domain>`. Resume resolves `campaign_paused:<id>`. A lift resolves `sending_stopped`.
- [ ] **Step 4:** Run the tests and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): admin alerts by email and on the dashboard`

---

## Phase 2: Honest measurement (R2)

Phase 4's cleanup and Phase 5's ramps decide from these numbers, so this phase must land first.

### Task 7: Machine opens and clicks (R2.1)

**Files:**
- Create: `prisma/migrations/0016_machine_events.sql`, `lib/deliverability/machine.ts`
- Modify: `prisma/schema.prisma` (EmailLog `machineOpenAt DateTime?`, `sentAt` read from `createdAt`; EmailClick `machine Boolean @default(false)`), `app/api/track/open/[id]/route.ts`, `app/api/track/click/[id]/route.ts`, `lib/email/outbound.ts` (`recordOpen(id, signal)`, `recordClick(id, url, signal)`), `app/l/[id]/*` (link triggers)
- Test: `lib/deliverability/machine.test.ts`, extend `app/api/track/click/[id]/route.test.ts`

**Interfaces:**
- Produces:
  - `type EventSignal = { userAgent: string | null; now?: number }`
  - `isLikelyMachine(input: { userAgent: string | null; sentAt: Date; deliveredAt?: Date | null; now?: number }): boolean`. True when the user agent is missing, or matches `/bot|crawl|spider|preview|scan|proofpoint|mimecast|barracuda|safelinks|python|curl|wget|java\/|okhttp|go-http|headless/i`, or less than `LIMITS.SCANNER_WINDOW_MS` has passed since `deliveredAt ?? sentAt`.
  - `recordOpen(trackingId: string, signal?: EventSignal)` and `recordClick(trackingId: string, url?: string, signal?: EventSignal)`. A machine open sets only `machineOpenAt`. A machine click stores an EmailClick with `machine: true` and nothing else: no counters, no engagement, no implied open. Callers without a signal behave as now, for tests and old callers.
- [ ] **Step 1: Failing tests:**
  - `missing user agent is machine`
  - `Safe Links user agent is machine`
  - `a person after 3 minutes is not machine`
  - `a person within 120 s is machine`
  - `GoogleImageProxy after the window counts as a person`, because Gmail's proxy fetches only when a reader opens
  - click route: a machine click still redirects (302) and leaves `clickedCount` unchanged
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The routes pass `req.headers.get('user-agent')`. Link triggers skip their action on a machine click but still redirect.
- [ ] **Step 4:** Run the tests and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(tracking): leave scanner and machine opens and clicks out of stats`

### Task 8: Full provider events (R2.2)

**Files:**
- Create: `prisma/migrations/0017_delivery_events.sql`
- Modify: `prisma/schema.prisma` (EmailLog `deliveredAt DateTime?`, `deferredCount Int @default(0)`, `lastDeferralAt DateTime?`, `lastDeferral String?`, `refusedAt DateTime?`, `bounceKind String?`), `lib/email/bounces.ts`, `app/api/webhooks/[provider]/route.ts`
- Test: extend `lib/email/bounces.test.ts`

**Interfaces:**
- Produces:
  - `DeliveryProblemKind` widens to `type DeliveryEventKind = 'delivered' | 'deferred' | 'rejected' | 'hard_bounce' | 'soft_bounce' | 'complaint'`, and `DeliveryProblem` is renamed `DeliveryEvent { email; kind: DeliveryEventKind; reason: string; messageId?: string; at?: string }`. The old names stay as type aliases so nothing else breaks.
  - `parseSesEvent` also maps `Delivery` → delivered, `DeliveryDelay` → deferred (reason `deliveryDelay.delayType` + diagnostic), `Reject` and `Rendering Failure` → rejected. Bounce subtypes `NoEmail` and `Suppressed` stay hard, `General` stays by type.
  - `parseResendEvent` maps `email.delivered` and `email.delivery_delayed`. `parseBrevoEvent` maps `delivered` and `deferred`; Brevo `deferred` moves out of the soft-bounce mapping.
  - `recordDeliveryEvent(e: DeliveryEvent): Promise<void>` (renamed from `recordDeliveryProblem`, old name re-exported). delivered sets `deliveredAt`. deferred increments `deferredCount` and sets `lastDeferralAt` and `lastDeferral`. rejected sets status FAILED with the error. The rest behave as today.
- [ ] **Step 1: Failing tests:** one fixture per new event type for each of the 3 providers, asserting the parsed kind. Then `deferred does not count as a soft bounce`, and `rejected marks the email failed, not bounced`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The settings help text for SES says to publish Delivery, DeliveryDelay, Reject and Rendering Failure events to the SNS topic, in addition to bounces and complaints.
- [ ] **Step 4:** Run the tests and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(webhooks): record delivered, delayed and rejected events`

### Task 9: Bounce reasons (R2.3)

**Files:**
- Create: `lib/deliverability/bounce-reasons.ts`
- Modify: `lib/email/bounces.ts` (set `bounceKind`), contact drawer and campaign recipients list (show `safeReason`)
- Test: `lib/deliverability/bounce-reasons.test.ts`

**Interfaces:**
- Produces:
  - `type BounceKind = 'unsolicited' | 'blocklist' | 'mailbox_full' | 'abandoned' | 'no_such_user' | 'rate_limited' | 'other'`
  - `classifyBounce(text: string): { kind: BounceKind; list?: string }`. Patterns, with the first match winning:
    - blocklist: `spamhaus|barracuda|spamcop|sorbs|uceprotect|surbl|blocklist|blacklist|block list`. `list` is the first list name found, lowercased.
    - unsolicited: `5\.7\.1.*(unsolicited|spam)|550-5\.7\.1|policy reasons|bulk mail|message has been blocked|considered spam`
    - rate_limited: `4\.7\.28|421-4\.7\.0|rate limited|too many|try again later|temporarily deferred`
    - abandoned: `inactive|disabled|abandoned|no longer (active|available)|account (has been )?suspended|mailbox unavailable.*inactive`
    - mailbox_full: `5\.2\.2|4\.2\.2|mailbox (is )?full|over quota|quota exceeded|insufficient storage`
    - no_such_user: `5\.1\.1|user unknown|no such user|does not exist|recipient not found|invalid recipient|address rejected`
  - `safeReason(text: string): string | null`. At most 160 characters. Removes anything that looks like a URL path, a key or token (`[A-Za-z0-9_-]{24,}`) or an IP address. null when nothing is left.
- [ ] **Step 1: Failing tests**, one per kind with real-world strings:
  - `550-5.7.1 [x] Our system has detected that this message is likely unsolicited` → unsolicited
  - `554 5.7.1 Service unavailable; Client host blocked using zen.spamhaus.org` → blocklist with list `spamhaus`
  - `452 4.2.2 The email account that you tried to reach is over quota` → mailbox_full
  - `550 5.1.1 The email account that you tried to reach does not exist` → no_such_user
  - `421-4.7.28 ... unusual rate of unsolicited mail` → rate_limited, because 4.7.28 is checked before unsolicited
  - `safeReason strips tokens and IPs`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Order the patterns: blocklist, rate_limited, unsolicited, abandoned, mailbox_full, no_such_user, other.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): sort bounce text into kinds and show a safe reason`

### Task 10: Refusal rate in the guards (R2.4)

**Files:**
- Modify: `lib/email/bounces.ts` (a hard or soft bounce of kind `unsolicited` also sets `refusedAt`, and an unsolicited soft bounce never counts toward the 3-soft-bounce retirement), `lib/deliverability/campaign-guard.ts` (`refused` = rows with `refusedAt`), `lib/deliverability/sending-stop.ts`
- Test: extend `campaign-guard.test.ts` with `pauses past 2% refusals with at least 10`, and `bounces.test.ts` with `unsolicited refusal does not retire the address`
- [ ] **Step 1:** Write the failing tests. **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): count inbox refusals toward the pause level`

### Task 11: Results by inbox provider (R2.5)

**Files:**
- Create: `prisma/migrations/0018_inbox_provider.sql`, `lib/deliverability/inbox-provider.ts`
- Modify: `prisma/schema.prisma` (EmailLog `inboxProvider String?` + index), `lib/email/outbound.ts` (`DeliveryLog.open` stores it), `lib/analytics/reports.ts` (`providerBreakdown(broadcastId)`), the campaign report page (table: provider, sent, delivered, opened (people), clicked, bounced, refused, complained)
- Test: `lib/deliverability/inbox-provider.test.ts`, extend `lib/analytics/reports.test.ts`

**Interfaces:**
- Produces:
  - `type InboxProvider = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'other'`
  - `inboxProviderOf(email: string): InboxProvider`, by domain only:
    - gmail: gmail.com, googlemail.com
    - outlook: outlook.*, hotmail.*, live.*, msn.com
    - yahoo: yahoo.*, ymail.com, rocketmail.com, aol.com
    - icloud: icloud.com, me.com, mac.com
  - Google Workspace and Microsoft 365 company domains stay `other`. Telling them apart needs MX lookups, which this plan leaves out.
  - `providerBreakdown(broadcastId: string): Promise<Array<{ provider: InboxProvider } & RateCounts & { opened: number; clicked: number }>>`
- [ ] **Step 1: Failing tests:** `hotmail.co.uk is outlook`, `GMAIL.com is gmail`, `example.com is other`, and a breakdown from fixture rows.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(reports): results by inbox provider`

### Task 12: Feedback-ID and List-Id headers (R2.6)

**Files:**
- Create: `lib/deliverability/headers.ts`
- Modify: `lib/email/outbound.ts` (merge into `headers` next to List-Unsubscribe)
- Test: `lib/deliverability/headers.test.ts`, extend `lib/email/outbound.test.ts`

**Interfaces:**
- Produces:
  - `feedbackId(origin: DeliveryOrigin, sourceId: string, appUrl: string): string`. Format `<sourceId>:<kind lowercased>:<instance>:emailkit`. `sourceId` is the broadcast id, the sequence id or the workflow id (never a per-email id), and `instance` is the APP_URL hostname with dots as dashes. Each field holds only `[A-Za-z0-9-]`, and the whole value is at most 120 characters.
  - `listId(companyName: string | null, appUrl: string): string`, e.g. `AI Growth Skool <newsletter.mail-aigrowthskool-com>`
  - `DeliveryOrigin` gains the source id: `CAMPAIGN` carries `broadcastId`, `SEQUENCE` carries `sequenceId`, `WORKFLOW` carries `workflowId`. Update the three callers.
- [ ] **Step 1: Failing tests:**
  - `campaign feedback id`: `feedbackId({kind:'CAMPAIGN',…,broadcastId:'ckx1'},'ckx1','https://mail.aigrowthskool.com')` gives `'ckx1:campaign:mail-aigrowthskool-com:emailkit'`
  - `strips characters Gmail won't accept`
  - the outbox sends both headers
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(email): Feedback-ID and List-Id on marketing email`

### Task 13: Google Postmaster Tools (R2.7)

**Files:**
- Create: `prisma/migrations/0019_postmaster.sql`, `lib/deliverability/postmaster.ts`, `app/api/postmaster/connect/route.ts` (redirect to Google), `app/api/postmaster/callback/route.ts`, `app/settings/delivery/` card "Gmail spam rate"
- Modify: `prisma/schema.prisma` (new `PostmasterConnection { id @default("default"), refreshToken String (vault-encrypted), domain String, connectedAt, lastReadAt DateTime?, lastSpamRate Float?, lastError String? }`), `lib/scheduling/tick.ts` (daily at 06:00 UTC), `wrangler.example.jsonc` and `README.md` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
- Test: `lib/deliverability/postmaster.test.ts`

**Interfaces:**
- Consumes: `encryptSecret`/`decryptSecret` (`lib/crypto/vault.ts`), `raiseAlert`, the stop from Task 3
- Produces:
  - `postmasterAuthUrl(state: string, redirectUri: string): string`. Scope `https://www.googleapis.com/auth/postmaster.readonly`, `access_type=offline`, `prompt=consent`.
  - `exchangeCode(code, redirectUri, fetcher): Promise<{ refreshToken: string }>`
  - `readSpamRate(refreshToken, domain, fetcher): Promise<{ date: string; spamRate: number } | { error: string }>`, for the latest day Google reports
  - `judgePostmaster(rate: number): 'block' | 'pause' | null`. ≥ 0.003 gives block, ≥ 0.0008 gives pause.
  - `runPostmasterCheck(now): Promise<void>`. Block sets the instance stop (Task 3) with reason `Gmail spam rate of X% (limit 0.30%)`. Pause moves SENDING campaigns to PAUSED with that reason. Both raise `postmaster_spam:<domain>`.
- [ ] **Step 0:** Before writing the client, read Google's current Postmaster Tools API reference with the source-driven-development skill. Mailcheap's comment says v2 replaced v1's `trafficStats`. Pin the exact endpoint and response field for the user-reported spam rate in this task's code comment, and build the test fixtures from the documented response.
- [ ] **Step 1: Failing tests:**
  - `0.0008 pauses`, `0.003 blocks`, `0.0007 is fine`
  - `API error leaves sending as it was` (stores `lastError`, no stop, no pause)
  - `auth url asks for offline access`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): read Gmail's spam rate from Postmaster Tools`

### Task 14: Blocklist detection (R2.8)

**Files:**
- Create: `lib/deliverability/blocklist.ts`
- Modify: `lib/email/bounces.ts` (on `kind: 'blocklist'`, store `bounceKind='blocklist:<list>'` and call `checkBlocklist`)
- Test: `lib/deliverability/blocklist.test.ts`

**Interfaces:**
- Produces:
  - `blocklistDomainsLastHour(list: string, now: Date): Promise<number>`, the distinct recipient domains among EmailLog rows with that `bounceKind` in the last 60 minutes
  - `checkBlocklist(list: string, now?: Date): Promise<void>`. At ≥ 3 domains it raises `blocklist:<list>:<yyyy-mm-dd>` with "Receiving servers say your sending server is listed on <list>. Check your provider's dashboard; with Amazon SES, open a support case."
- Note: no direct DNSBL queries. Spamhaus refuses lookups through public resolvers such as Cloudflare DoH, so the bounce text is the only reliable signal on this stack.
- [ ] **Step 1: Failing tests:** `2 domains stay quiet`, `3 domains alert once a day`.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(deliverability): alert when refusals name a blocklist`

---

## Phase 3: Pre-send review (R3)

### Task 15: Pre-send checklist (R3.1)

**Files:**
- Create: `lib/deliverability/presend.ts`, `app/api/campaigns/[id]/checks/route.ts` (GET), checklist panel in the campaign composer (`components/campaigns/`)
- Modify: `app/api/campaigns/send/route.ts` (run the checks; any `block` gives 422 `{ checks }`)
- Test: `lib/deliverability/presend.test.ts`

**Interfaces:**
- Consumes: `renderForRecipient` (`lib/email/outbound.ts`), `checkSenderDomain` (`lib/email/domain-check.ts`), `MAX_EMAIL_BYTES`
- Produces:
  - `type PresendCheck = { id: string; severity: 'block' | 'warn'; message: string }`
  - `runPresendChecks(input: { subject: string; previewText: string | null; html: string; renderedHtml: string; fromEmail: string; knownMergeFields: string[]; domainChecks: DomainCheckItem[] | null }): PresendCheck[]`. The ids and severities:

| id | severity | rule |
|---|---|---|
| `size` | block | UTF-8 byte length of `renderedHtml` > 100,000 |
| `subject_missing` | block | subject is blank after trimming |
| `merge_unknown` | block | a `{{name}}` that is neither known nor a custom field |
| `dmarc_missing` | block | the domain check's dmarc state is `fail` |
| `spf_or_dkim` | warn | spf or dkim state is `fail` |
| `subject_long` | warn | subject > 120 chars |
| `preview_missing` | warn | no preview text |
| `image_only` | warn | visible text < 500 chars and at least one `<img>` |
| `shortener` | warn | a link to `bit.ly`, `tinyurl.com`, `t.co`, `goo.gl`, `ow.ly`, `is.gd` or `buff.ly` |
| `http_link` | warn | an `http://` link |

  Unsubscribe link and postal address are not checked here: render adds the footer, and the send route already enforces the address.
- [ ] **Step 1: Failing tests:** one per id, plus `a clean email has no checks`. Size uses a 100,001-byte rendered string.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): pre-send checklist that blocks clipped or broken emails`

### Task 16: SES identity and account checks (R3.2)

**Files:**
- Modify: `lib/email/ses-account.ts` (Task 5), `lib/email/domain-check.ts`, `app/api/settings/email/domain-check/route.ts`, `components/settings/SenderDomainCard.tsx`
- Test: extend `lib/email/ses-account.test.ts` and `lib/email/domain-check.test.ts`

**Interfaces:**
- Produces:
  - `getSesIdentity(creds, domain, fetcher?): Promise<{ verified: boolean; dkim: 'SUCCESS' | 'PENDING' | 'FAILED' | 'TEMPORARY_FAILURE' | 'NOT_STARTED'; mailFromDomain: string | null; mailFromStatus: string | null } | { error: string }>`. Calls `GET /v2/email/identities/{domain}`. Fields: `VerifiedForSendingStatus`, `DkimAttributes.Status`, `MailFromAttributes.MailFromDomain`, `MailFromAttributes.MailFromDomainStatus`.
  - `checkSenderDomain` gains optional `ses?: { identity; account }`. On SES: DKIM passes when `SUCCESS`. A new `mailfrom` item warns when there's no custom MAIL FROM (SPF then aligns only with amazonses.com, which fails DMARC alignment for SPF). A new `account` item fails when `productionAccess` is false ("Your SES account is in the sandbox: it can only send to verified addresses") or `enforcementStatus` isn't `HEALTHY`.
- [ ] **Step 1: Failing tests:**
  - `SES DKIM SUCCESS passes`
  - `no MAIL FROM warns`
  - `sandbox fails`
  - `identity error leaves DKIM unknown`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(domain-check): read DKIM, MAIL FROM and sandbox status from SES`

---

## Phase 4: List quality (R4)

### Task 17: Address check at every entry point (R4.1)

**Files:**
- Create: `prisma/migrations/0020_domain_checks.sql`, `lib/deliverability/address-check.ts`, `lib/deliverability/data/typos.ts`, `lib/deliverability/data/role-locals.ts`, `lib/deliverability/data/disposable-domains.txt` (from github.com/disposable-email-domains/disposable-email-domains, CC0; record the commit used in a header comment), `scripts/update-disposable-domains.mjs`
- Modify: `prisma/schema.prisma` (new `DomainCheck { domain String @id, hasMx Boolean?, checkedAt DateTime, failedAt DateTime?, registeredAt DateTime?, registryCheckedAt DateTime? }`), `lib/contacts/intake.ts` (`capture`), `lib/contacts/bulk-import.ts`, `app/api/forms/[id]/submit/route.ts` (422 with `suggestion`), `app/embed/form/*` ("Did you mean …?"), `components/contacts/ImportWizard.tsx` (left-out counts by reason, with "Include role and throwaway addresses anyway")
- Test: `lib/deliverability/address-check.test.ts`, extend `lib/contacts/intake.test.ts`

**Interfaces:**
- Produces:
  - `type AddressVerdict = { verdict: 'ok' | 'risky' | 'invalid' | 'unknown'; reason: 'syntax' | 'typo' | 'role' | 'disposable' | 'trap' | 'no_mx' | null; suggestion: string | null }`
  - `checkAddress(email: string, deps: { lookupMx: (domain: string) => Promise<boolean | null> }): Promise<AddressVerdict>`
    - syntax: a dot-atom local part, labels `[a-z0-9-]`, a TLD of letters or `xn--`. Fails as invalid/syntax.
    - typo: a domain in the `TYPOS` map, or a TLD in `.con`, `.cmo`, `.comm`, `.coom`, `.c0m`. Gives invalid/typo with a suggestion.
    - trap: a local part matching `/spam[._-]?trap|honey[._-]?pot/`. Gives invalid/trap.
    - no_mx: `lookupMx` returns false. Gives invalid/no_mx. A null result gives unknown, never invalid.
    - role: the local part before `+` is in `ROLE_LOCALS` (mailcheap's list: abuse, admin, billing, contact, hello, help, info, marketing, noreply, no-reply, postmaster, sales, support and the rest of `import-checks.js`). Gives risky/role.
    - disposable: the domain or a parent domain is in the list. Gives risky/disposable.
  - `cachedMxLookup(domain): Promise<boolean | null>`. DoH `type=MX` through `lookupViaDoh`'s resolver. A null MX (`0 .`) means false. With no MX, an A record means true (RFC 5321 fallback). Results are cached in `DomainCheck` for 7 days, and a lookup error isn't cached.
  - Wiring: FORM and API sources reject invalid with an error that carries the suggestion. IMPORT sets `emailValidation` to INVALID or RISKY and leaves invalid rows out. Role and disposable rows are left out unless the import is told to include them. WEBHOOK, WORKFLOW, RULE and LINK store the verdict without rejecting. A stronger verdict from a verifier's CSV column wins.
- [ ] **Step 1: Failing tests:**
  - `jane@gmial.com is a typo of jane@gmail.com`
  - `info@acme.com is risky (role)`
  - `x@mailinator.com is risky (disposable)`
  - `a@sub.mailinator.com is disposable`
  - `DNS failure gives unknown, not invalid`
  - `null MX is invalid`
  - `quoted local part is a syntax error`
  - intake: `form signup with a typo is refused with the suggestion`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(contacts): check addresses for typos, role, throwaway, traps and MX`

### Task 18: Form bot protection and signup health (R4.2)

**Files:**
- Create: `prisma/migrations/0021_form_protection.sql`, `lib/deliverability/turnstile.ts`, `lib/deliverability/signup-health.ts`
- Modify: `prisma/schema.prisma` (EmailSetting `turnstileSiteKey String?`, `turnstileSecret String?` (vault); Form `emailsHeldAt DateTime?`, `emailsHeldReason String?`; Contact `formSignupAt DateTime?`), `app/api/forms/[id]/submit/route.ts`, `app/embed/form/*` (Turnstile widget when a site key is set; a hidden `website` honeypot input), `lib/contacts/opt-in.ts` (`startDoubleOptIn` returns `'held'` while the form is held), `lib/email/bounces.ts` (after a bounce of an opt-in email, call `checkSignupBounces(formId)`), `lib/scheduling/tick.ts` (hourly `checkConfirmationRates`), the forms page (held banner, Release button) and `app/settings/integrations` (Turnstile keys)
- Test: `lib/deliverability/turnstile.test.ts`, `lib/deliverability/signup-health.test.ts`, extend `app/api/forms/[id]/submit/route.test.ts`

**Interfaces:**
- Produces:
  - `verifyTurnstile(token: string | null, ip: string | null, secret: string, fetcher?): Promise<'pass' | 'fail' | 'error'>`. POSTs to `https://challenges.cloudflare.com/turnstile/v0/siteverify`.
  - Submit route: a filled honeypot gives 200 and stores nothing (bots see success). `fail` gives 403. `error` (Turnstile unreachable) lets the signup through, rate-limited as today. No secret set skips the check.
  - `SIGNUP_LIMITS = { lookback: 50, minBounced: 10, bounceShare: 0.2, confirmLookback: 100, confirmMinAgeHours: 48, minConfirmRate: 0.05 }`
  - `checkSignupBounces(formId: string): Promise<boolean>`. Over the last 50 opt-in emails for the form, ≥ 10 bounced and > 20% holds the form's emails and raises `signup_hold:<formId>`. New signups still join as PENDING.
  - `releaseForm(formId: string): Promise<void>`. Sends the held confirmations, at most the batch size per tick.
  - `checkConfirmationRates(): Promise<void>`. Per form, of the last 100 confirmation emails older than 48 h, a confirm rate below 5% raises `confirmation_rate:<formId>` (alert only).
- [ ] **Step 1: Failing tests:**
  - `honeypot filled stores nothing and answers 200`
  - `Turnstile fail is 403`
  - `Turnstile error lets the signup through`
  - `10 of 40 bounced holds the form`
  - `9 bounced does not hold`
  - `3% confirm rate alerts`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(forms): Turnstile, honeypot, and a hold on signups that bounce`

### Task 19: Automatic list cleanup (R4.3)

Depends on Task 7: engagement must count people only.

**Files:**
- Create: `prisma/migrations/0022_list_cleanup.sql`, `lib/deliverability/cleanup.ts`, `app/api/keep/route.ts` (signed "Keep me subscribed" link), `app/kept/page.tsx` (thank-you page)
- Modify: `prisma/schema.prisma` (Contact status `DORMANT`, `lastChanceSentAt DateTime?`; EmailSetting `cleanupEnabled Boolean @default(true)`, `cleanupIssues Int @default(6)`, `cleanupDays Int @default(180)`), `lib/segments/audience.ts` (no change: `SENDABLE_CONTACT` is `status: 'SUBSCRIBED'`, so DORMANT is already left out; add a test that pins it), `lib/email/links.ts` (`LinkPurpose` gains `'keep'`), `lib/email/outbound.ts` (a person's open or click on a DORMANT contact sets SUBSCRIBED), `lib/contacts/intake.ts` (a FORM signup reactivates DORMANT), `lib/scheduling/tick.ts` (daily at 03:00 UTC), `app/settings/delivery` (cleanup settings), the contacts list (status filter DORMANT)
- Test: `lib/deliverability/cleanup.test.ts`

**Interfaces:**
- Produces:
  - `CLEANUP_DEFAULTS = { issues: 6, days: 180, neverEngaged: { issues: 3, days: 30 }, graceDays: 14 }`
  - `isCold(c: { lastEngagedAt: Date | null; createdAt: Date; campaignsSinceEngaged: number; formSignupAt: Date | null }, s: { issues: number; days: number }, now: Date): boolean`. Engaged before: `campaignsSinceEngaged >= issues` and `now - lastEngagedAt >= days`. Never engaged: `campaignsSinceEngaged >= 3`, and `createdAt` (or `formSignupAt`) at least 30 days ago.
  - `runCleanup(now: Date, outbox: Outbox): Promise<{ lastChance: number; dormant: number }>`
    - Contacts who are cold and have `lastChanceSentAt` null get one last-chance email through the outbox (origin `WORKFLOW` with workflowId `cleanup`) and have `lastChanceSentAt` set.
    - Contacts whose `lastChanceSentAt` is more than 14 days ago with no person-engagement since become DORMANT.
    - Each run handles at most 500 contacts and respects the sending stop.
  - Last-chance copy (fixed): subject `Do you still want emails from {{companyName}}?`. Body: one paragraph and a button `Yes, keep sending them` → `/api/keep?c=<contactId>&s=<sig>`.
  - `GET /api/keep`: verifies the signature, clears `lastChanceSentAt`, sets `lastEngagedAt = now` and SUBSCRIBED, then redirects to `/kept`.
- [ ] **Step 1: Failing tests:**
  - `6 ignored campaigns over 180 days is cold`
  - `5 ignored is not`
  - `never engaged after 3 campaigns and 30 days is cold`
  - `new signup is never cold`
  - `last chance goes once`
  - `no click in 14 days makes dormant`
  - `a machine click does not save them`, because the keep link is reached through the signed route and machine clicks never touch engagement
  - `stop pauses cleanup`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. `campaignsSinceEngaged` = count of BroadcastRecipient rows with DELIVERED (or a later status) after `lastEngagedAt`. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(contacts): automatic list cleanup with a last-chance email`

### Task 20: Dead mailboxes and dead domains (R4.4)

**Files:**
- Create: `lib/deliverability/dead-mailboxes.ts`
- Modify: `lib/email/bounces.ts` (`abandoned` soft bounce means `markBounced`), `lib/scheduling/tick.ts` (daily full-mailbox sweep, weekly MX recheck on Sunday at 04:00 UTC)
- Test: `lib/deliverability/dead-mailboxes.test.ts`

**Interfaces:**
- Consumes: `classifyBounce` (Task 9), `cachedMxLookup` and `DomainCheck` (Task 17)
- Produces:
  - `sweepFullMailboxes(now): Promise<number>`. A contact whose first `mailbox_full` bounce is at least 7 days old, with no `deliveredAt` email to them since, becomes BOUNCED.
  - `recheckDomains(now, lookupMx): Promise<{ checked: number; dead: number; aborted: boolean }>`. Checks the distinct domains of SUBSCRIBED contacts, at most 200 per run, oldest `checkedAt` first. A domain is dead only after two `false` results at least 24 hours apart (`failedAt` then confirmed). Its contacts become BOUNCED and are suppressed. If more than 20% of a run's lookups come back false, the run aborts and changes nothing, because that's DNS trouble on our side.
- [ ] **Step 1: Failing tests:**
  - `full for 7 days with nothing delivered retires the contact`
  - `a delivery since saves it`
  - `one MX failure only marks failedAt`
  - `second failure 24 h later retires the domain`
  - `25% failing aborts the run`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(contacts): retire abandoned mailboxes and domains without mail`

---

## Phase 5: Ramped sending (R5)

Depends on Tasks 8 (deferrals), 10 (refusals), 11 (inbox provider) and 17 (DomainCheck).

### Task 21: Staged first sends (R5.1)

**Files:**
- Create: `prisma/migrations/0023_first_send.sql`, `lib/deliverability/first-send.ts`
- Modify: `prisma/schema.prisma` (BroadcastRecipient `firstSend Boolean @default(false)`; Broadcast `firstSendStep Int @default(0)`, `firstSendStepEndedAt DateTime?`), `lib/campaigns/queue.ts`, the campaign page (progress line "Sending to new contacts in steps: step 2 of 3, waiting for results")
- Test: `lib/deliverability/first-send.test.ts`

**Interfaces:**
- Consumes: `judgeRates`, `LIMITS.FIRST_SEND`
- Produces:
  - `stepSizes(total: number): number[]`. Step 1 is `min(1000, total)`. Step 2 is `clamp(Math.round(total × 0.3), 1000, 5000)` capped at what's left. Step 3 is the rest, with empty steps dropped. Example: `stepSizes(9335)` gives `[1000, 2801, 5534]`.
  - `stepReady(s: { sent: number; withResult: number; lastSentAt: Date }, now: Date): boolean`. Needs at least 30 minutes since `lastSentAt`, and then either `withResult / sent >= 0.9`, or 60 minutes have passed with `withResult / sent >= 0.5`. An email has a result when it has `deliveredAt`, `bouncedAt`, `refusedAt` or a FAILED status.
  - A new contact is one with no EmailLog row from any origin.
  - Queue: contacts who were emailed before go first, in id order as now. New contacts follow in id order, flagged `firstSend`. When a step's count is reached, the campaign stops taking new contacts until `stepReady`, then judges that step's counts at `pause` (via `checkCampaignHealth`, restricted to `firstSend` rows of the step) before starting the next one.
- Note: contacts are taken in id order, not at random. Ids are time-ordered cuids, so step 1 is the oldest new contacts. That's acceptable: the steps exist to cap the damage, not to sample.
- [ ] **Step 1: Failing tests:**
  - `stepSizes(9335)` gives `[1000, 2801, 5534]`
  - `stepSizes(800)` gives `[800]`
  - `stepSizes(1500)` gives `[1000, 500]`
  - `not ready before 30 minutes`
  - `ready at 90% results`
  - `ready at 60 minutes with 50%`
  - `bad step pauses the campaign`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): send to never-emailed contacts in steps`

### Task 22: Gmail warm-up for new domains (R5.2)

**Files:**
- Create: `prisma/migrations/0024_warmup.sql`, `lib/deliverability/warmup.ts`, `lib/deliverability/domain-age.ts`
- Modify: `prisma/schema.prisma` (new `SenderDomain { domain String @id, warmupSkippedAt DateTime?, startCap Int?, backoffUntil DateTime?, restartCap Int?, yahooBackoffUntil DateTime? }`; BroadcastRecipient status `WAITING` with `nextAttemptAt`), `lib/campaigns/queue.ts`, `app/settings/domain` (warm-up status: "Gmail today: 1,240 of 4,000"; a "This domain already sends this much elsewhere" toggle with a start level)
- Test: `lib/deliverability/warmup.test.ts`, `lib/deliverability/domain-age.test.ts`

**Interfaces:**
- Consumes: `inboxProviderOf` (Task 11), `DomainCheck.registeredAt` (Task 17), `LIMITS.GMAIL_WARMUP`
- Produces:
  - `domainRegisteredAt(domain, fetcher): Promise<Date | null>`. Uses `https://rdap.org/domain/<registrable domain>`, sent with a `User-Agent: EmailKit` header (rdap.org refuses requests without one). Reads the `events[]` entry with `eventAction: 'registration'`. Cached in `DomainCheck`: retried after a week when the registry had no date, and after a day when it didn't answer.
  - `needsWarmup(d: { registeredAt: Date | null; firstSentAt: Date | null; skipped: boolean }, now): boolean`. Skipped gives false. Otherwise true when the domain was registered in the last 30 days, or when there's no registration date, or when EmailKit's first send from it was within the last 45 days.
  - `gmailCap(history: Array<{ day: string; gmailSent: number; bad: boolean }>, startCap: number | null): number`. Day one is `startCap ?? 2000`. After a good day: `best × 2` while best < 16,000, then `best × 1.5`. After a bad day the cap stays at the previous cap. Days are UTC.
  - Queue: on a warm-up domain, once today's Gmail count reaches the cap, Gmail recipients become WAITING with `nextAttemptAt` at the next 00:05 UTC. Other providers keep going. A campaign isn't finished while it has WAITING rows.
- [ ] **Step 1: Failing tests:**
  - `first day is 2000`
  - `doubles after a good day`
  - `x1.5 past 16000`
  - `a bad day holds the cap`
  - `old domain with history skips warm-up`
  - `rdap registration date is read`
  - `rdap down gives null`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): daily Gmail cap while a new domain warms up`

### Task 23: Inbox back-off (R5.3)

**Files:**
- Create: `lib/deliverability/backoff.ts`
- Modify: `lib/email/bounces.ts` (after a `deferred` or `rate_limited` event, call `checkBackoff(domain, provider)`), `lib/campaigns/queue.ts` (a provider in back-off makes its recipients WAITING until `backoffUntil`), the campaign page ("Gmail asked us to slow down. Sending to Gmail resumes at 14:20.")
- Test: `lib/deliverability/backoff.test.ts`

**Interfaces:**
- Consumes: `SenderDomain` (Task 22), `gmailCap`, `LIMITS.BACKOFF`
- Produces:
  - `shouldBackOff(w: { deferred: number; sent: number }): boolean`. True when `deferred >= 20` and `deferred / sent >= 0.1`, within the last 60 minutes, for one sending domain and inbox provider.
  - `checkBackoff(sendingDomain: string, provider: 'gmail' | 'yahoo', now: Date): Promise<void>`. Starts a back-off unless one is already running: `backoffUntil = now + 6h`. For Gmail it also sets `restartCap = max(200, floor(gmailSentPrevious24h / 2))`, which `gmailCap` uses as that day's cap. Yahoo has no restart cap. Raises an alert.
- [ ] **Step 1: Failing tests:**
  - `19 deferred does not back off`
  - `20 of 150 backs off`
  - `20 of 300 does not` (6.7%)
  - `restart cap is half of yesterday, at least 200`
  - `a running back-off is not restarted`
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(campaigns): back off when Gmail or Yahoo defers mail`

---

## After each phase

- [ ] `npm test`, `npx tsc --noEmit` and `npm run build:worker` pass.
- [ ] Apply the phase's migrations to both sites: D1 for aigrowthskool with `wrangler d1 migrations apply`; SQLite for koursely through its OpenShip build. Deploy both, as in earlier releases.
- [ ] Smoke test on one site: send a campaign to a test segment and check the new behavior for that phase (paused banner, provider table, checklist, and so on).
- [ ] Update `README.md` → Features and a short "Sending well" section that names each protection and its threshold.

## Coverage against the spec

R1.1 T2 · R1.2 T3 · R1.3 T4 · R1.4 T5 · R1.5 T6 · R2.1 T7 · R2.2 T8 · R2.3 T9 · R2.4 T10 · R2.5 T11 · R2.6 T12 · R2.7 T13 · R2.8 T14 · R3.1 T15 · R3.2 T16 · R4.1 T17 · R4.2 T18 · R4.3 T19 · R4.4 T20 · R5.1 T21 · R5.2 T22 · R5.3 T23
