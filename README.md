![EmailKit Banner](./docs/screenshots/banner.svg)

# EmailKit

Self-hosted email marketing, broadcast campaigns, visual automations, drip sequences, and audience management — built for **Next.js 16**, **Prisma (SQLite / Cloudflare D1)**, and **Cloudflare Workers**.

## Features

- **Broadcast Campaigns**: Rich slash-command editor + raw HTML mode, desktop/mobile live preview, test sends, and resend-to-unopens.
- **Template Builder**: Full-page template editor with `/` block commands, merge tag helper (`{{firstName}}`, `{{confirmUrl}}`, `{{unsubscribeUrl}}`), and reusable library.
- **Visual Automations & Sequences**: Triggered workflows (`SUBSCRIBER_CREATED`, webhooks, link triggers, tags) and multi-step drip sequences processed via cron.
- **Forms & Double Opt-In**: Embeddable inline/modal signup forms with customizable confirmation emails or pre-built double opt-in templates.
- **Audience & Segments**: Tagging, dynamic rule-based segments, CSV import/export, engagement scoring, and cold-subscriber pruning.
- **Multi-Provider Delivery**: Amazon SES, Resend, and Brevo with encrypted credential storage (`VAULT_KEY`), open/click tracking, bounce/complaint webhooks, and one-click unsubscribe (`RFC 8058`).
- **Team & RBAC**: Super Admin, Admin, Editor, and Viewer roles with email invitations and audit logging.
- **Sending well**: campaigns pause themselves on high bounce, complaint or unsubscribe rates, all sending stops when the last 7 days look bad, throttled sends are retried, the SES batch size follows your account's limits, and admins get alerts. See [Sending well](#sending-well).
- **Pre-send review**: every campaign and resend is checked before it goes out. An email Gmail would clip, an empty subject, an unknown merge field or a domain without DMARC is refused; weaker problems are shown as warnings in the composer. For Amazon SES, Settings → Domain reads DKIM, MAIL FROM, sandbox and account status straight from SES. See [Pre-send checks](#sending-well).
- **List quality**: every new address is checked for typos (`gmial.com` → `gmail.com`), role inboxes, throwaway domains, spam-trap names and a working mail server; forms suggest the fix and imports leave bad rows out. Signup forms have a hidden bot trap and optional Cloudflare Turnstile, and a form whose confirmation emails bounce heavily is held until an admin releases it. See [Sending well](#sending-well).
- **Honest measurement**: opens and clicks by security scanners are left out, delivered, delayed and refused events are recorded, every bounce gets a plain reason, spam and blocklist refusals are counted apart from bounces (without suppressing the address), and each campaign's results are split by inbox provider (Gmail, Outlook, Yahoo, iCloud). Gmail's own spam rate is read daily from Google Postmaster Tools, and admins are alerted when refusals name a blocklist.

---

## Sending well

EmailKit watches its own sending and holds back before your provider or the inbox providers do. The numbers below live in `lib/deliverability/limits.ts`.

> **This needs the bounce and complaint webhook.** Auto-pause and the sending stop count the bounce and complaint events your provider sends back. For Amazon SES those events must reach EmailKit through SNS (Settings → Domain shows the address and steps). Without them the counts stay at 0 and neither guard ever fires. Also publish Delivery, DeliveryDelay, Reject and Rendering Failure events to the same SNS topic, so EmailKit knows what was delivered, delayed or refused. With Resend or Brevo, subscribe the webhook to the delivered and delayed events as well as bounces and complaints.

**Campaign auto-pause.** Before every page of 25 recipients, a sending campaign is checked. It pauses when any of these is passed (rate is of the emails it has sent, and the count must be reached too):

| Signal | Pauses above | With at least |
| --- | --- | --- |
| Hard bounces | 2.5% | 5 |
| Spam complaints | 0.08% | 2 |
| Refused (spam or blocklist) | 2% | 10 |
| Unsubscribes | 2% | 20 |

A paused campaign shows why on its page. Fix the cause, then press **Resume** (admins and super admins). Only emails sent after the resume count toward the next pause.

**Sending stop (last 7 days).** Every 10 minutes the whole installation is judged over the last 7 days. Above 5% hard bounces (with at least 10) or 0.3% complaints (with at least 3), marketing sending stops: no campaign starts or continues, and sending a new campaign or a resend is refused. Opt-in confirmations, password resets, team invites and alerts still go out. The stop stays on until an admin or super admin presses **Lift the stop** in Settings → Delivery. Emails sent before the lift no longer count toward the next check.

**Pre-send checks.** Before a campaign or resend is sent or scheduled, EmailKit checks it. These block the send: an email over 100 KB (Gmail cuts it off), an empty subject, a merge field no contact has, and a From domain with no DMARC record. The rest only warn: SPF or DKIM not set up, a subject over 120 characters, no preview text, mostly images, shortened or `http://` links, and `{{…}}` text that is not a field name. A failed DNS lookup or contact read never blocks a send. The composer shows the list as you write and keeps **Send** disabled while a blocking check fails; the server checks again what it actually sends. A merge field counts as known when it is a built-in field or a custom field found on your newest 5,000 contacts; on a larger list an unknown field only warns.

**Preview text.** The preview text you set on a campaign or sequence email is sent as hidden text at the top of the email, so inbox apps show it next to the subject.

**Domain check (Settings → Domain).** SPF, DKIM and DMARC are looked up in DNS; a temporary DNS error shows as "couldn't check", and a subdomain without its own DMARC record is checked against each parent (so `news.brand.co.uk` finds `brand.co.uk`). With Amazon SES the card also reads the identity and the account from SES: DKIM status (and whether signing is on), whether a custom MAIL FROM domain is set up (without one, SPF does not align for DMARC), and whether the account is in the sandbox, under review, or paused. This needs `ses:GetEmailIdentity` and `ses:GetAccount`; if SES refuses, the card names the missing permission.

**Address check.** Every new address, from forms, the API, imports, webhooks and workflows, is checked before it is saved:

| Check | Example | Verdict |
| --- | --- | --- |
| Not a valid address | `jane@@acme`, a quoted local part | Invalid |
| Common typo of a big provider | `jane@gmial.com`, `jane@acme.con` | Invalid, with the fix suggested |
| Spam-trap name | `spamtrap@`, `honeypot@` | Invalid |
| No mail server on the domain | the domain has no MX (or a null MX) and no A record | Invalid |
| Role inbox | `info@`, `sales@`, `support+news@` | Risky |
| Throwaway domain (or a subdomain of one) | `mailinator.com` and 12,700 others | Risky |

A signup form refuses an invalid address and offers "Did you mean …?" with one click to fill it in; `POST /api/contacts` answers 422 with the suggestion. An import leaves invalid rows out, and role and throwaway rows too unless you tick **Include role and throwaway addresses anyway**; the wizard shows how many were left out and why. Webhooks, workflows, rules and link triggers save the address with its verdict instead of refusing it. Invalid addresses are never emailed. Contacts already on your list are not re-checked. A verdict from a verifier column in your CSV wins when it is stronger.

Mail-server answers are cached per domain for 7 days. A DNS lookup that fails or times out leaves the address unchecked; it never makes it invalid. A large import with many new domains checks as many as it can in 15 seconds per batch (on the Workers free plan, about 50 lookups), and the rest are imported unchecked. The throwaway list is the CC0 list from [disposable-email-domains](https://github.com/disposable-email-domains/disposable-email-domains); refresh it with `node scripts/update-disposable-domains.mjs`.

**Signup forms.** Every form has a hidden field that people never see; a bot that fills it gets a normal "check your inbox" answer and nothing is saved. For stronger protection, add Cloudflare Turnstile keys in Settings → Integrations (the secret is stored encrypted and never shown again); the form then shows the check, a failed check is refused, and if Cloudflare can't be reached the signup goes through. With Turnstile on, posts to a form's submit API must carry a Turnstile token.

**Signup hold.** If 10 or more of a form's last 50 confirmation emails bounced, and that is over 20%, the form stops sending confirmations and admins get an alert. People can still sign up; they wait as pending. Find the cause (a bot, a bought list, a broken embed), then press **Release** on the Forms page: the held confirmations go out, 40 a minute, each once. A held confirmation the provider refuses outright (a bad key, say) stays held and is tried again. Bounces from before a release do not hold the form again. Separately, a form whose last 100 confirmation emails (older than 48 hours) were confirmed less than 5% of the time raises an alert, without holding anything.

**List cleanup.** Once a day, from 03:00 UTC, EmailKit looks for people who have stopped reading: 6 campaigns delivered and no open or click for 180 days (both numbers can be changed in Settings → Delivery), or, for someone who never opened or clicked anything, 3 campaigns and 30 days. Each gets one last-chance email with a **Yes, keep sending them** button. Without the button, an open or a click within 14 days they become **dormant** and get no more marketing until they engage or sign up again. At most 2% of your subscribers are asked a day (never fewer than 20 or more than 500), so a large backlog is spread over days or weeks; the card shows how many are due now. Cleanup is on by default. It needs open or click tracking and a postal address, and it waits while sending is stopped. Readers using Apple Mail Privacy Protection who never click look as if they never read, so they must click or press the button to stay.

**Dead mailboxes and domains.** A mailbox reported as inactive or disabled is retired (marked bounced and suppressed) at once. A full mailbox is retired after two such bounces at least 7 days apart within 30 days, with no delivery, open or click in between. On Sundays, from 04:00 UTC, the mail server of every subscriber domain is looked up, and a domain that has none on two checks at least 24 hours apart is retired. Big inbox providers are never retired, and a batch where more than 20% of the lookups error, or find no mail server, retires nothing and leaves the other domains to later weeks. That also means a list with fewer than 5 subscriber domains can't retire a dead domain.

**Throttle retries.** When the provider says "slow down" (HTTP 429, an SES `Throttling` error, a 4xx throttling reply, or a refused connection), the email was not accepted, so it is tried again: after 1 minute, then after 5 minutes. A third throttle marks it failed. Every other failure, including every 5xx and every timeout (each provider call gives up after 30 seconds), is final, because an email that might have been accepted is never sent twice.

**Feedback-ID and List-Id.** Campaign, sequence and workflow emails carry a `List-Id` naming your company and instance, and a `Feedback-ID` naming the campaign, sequence or workflow, so Google Postmaster Tools can break complaints down by it. Amazon SES writes its own `Feedback-ID`, so sends through the SES API carry only `List-Id` ([AWS note](https://aws.amazon.com/about-aws/whats-new/2024/06/amazon-ses-custom-values-feedback-header/)).

**Automatic batch size (Amazon SES).** Settings → Delivery → Emails per minute. Automatic reads your SES account (`ses:GetAccount`; the domain check also needs `ses:GetEmailIdentity`) on every tick: one tick sends up to 80% of your SES send rate for 40 seconds (e.g. 448 at 14/s), capped by what is left of your 24-hour quota and at 2,000, with the sends spaced at the same 80% of the rate. When the daily quota is used up, campaigns wait and Settings → Delivery says so. If EmailKit can't read the account it sends 40 a minute. Choose "A fixed number" (1 to 500) to set the size yourself; other providers send 40 a minute unless you set a number.

**Gmail spam rate (Google Postmaster Tools).** Once a day, from 06:00 UTC, EmailKit reads the spam rate Gmail reports for your From domain. Once an admin has confirmed the figure (step 5), at 0.08% or more every sending campaign pauses, and at 0.30% or more all marketing sending stops (as above). If Google can't be read, the error shows in Settings → Delivery and sending is left as it was. To set it up:

1. Verify your sending domain in [Postmaster Tools](https://postmaster.google.com) with a Google account.
2. In Google Cloud, enable the Gmail Postmaster Tools API and create an OAuth client ID of type *Web application*. Add the redirect URI `<APP_URL>/api/postmaster/callback`, where `<APP_URL>` is your `NEXT_PUBLIC_APP_URL` (e.g. `https://mail.example.com/api/postmaster/callback`).
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (on Cloudflare: `npx wrangler secret put GOOGLE_CLIENT_ID`, then the same for the secret), and redeploy.
4. In Settings → Delivery → Gmail spam rate, an admin presses **Connect** and signs in with the Google account from step 1. EmailKit asks only for read access to traffic stats (`postmaster.traffic.readonly`) and keeps the refresh token encrypted.
5. After the first read, the card shows the rate and asks you to check it against postmaster.google.com. Google does not document whether the API gives a ratio or a percent, so until an admin presses **Confirm**, EmailKit only shows the rate and never pauses or stops sending. Confirming acts on the figure on screen straight away: if it is over a limit, campaigns pause or sending stops at once. Connecting again (another account or domain) asks for confirmation again.

Each day's figure acts once: if Google still reports the same day the next morning, nothing happens again. If acting fails (say the database is busy), or another stop is on when a figure says stop, the stored figure is tried again every 10 minutes, all day, without asking Google again. A Postmaster stop that an admin lifts is not made again by the same figure or an older one, but a newer figure over the limit stops sending again. Lifting any other stop (a bounce stop, say) does not exempt a Postmaster figure. A campaign the check paused for a figure and an admin then resumed is not paused again by that figure or an older one; a campaign resumed from another pause (a bounce pause, say) is still paused by a new Postmaster figure. The read runs on the first tick of 06:00 to 06:59 UTC that day; a failed read is retried every 10 minutes within that hour.

**Refused mail.** When an inbox provider refuses an email as spam, or because a blocklist names your sending server, the email counts as refused, not as a bounce. The address is not suppressed: the problem is the sender, not the mailbox. The one exception: an address that refuses as spam 3 times within 30 days is retired (marked bounced and suppressed), and the refused email says why. Blocklist refusals never retire an address. A bounce that says the mailbox does not exist is always a bounce and suppresses the address, whatever else the text says. A blocklist is recognised when the refusal names Spamhaus, Barracuda, SpamCop, SORBS, UCEPROTECT or SURBL, or says "blocklist"/"blacklist" in its text; a list named only by its host (for example `bl.blocklist.de`) is not yet recognised and is treated as an ordinary bounce.

**By inbox provider.** Each campaign's page splits its results by the recipient's provider (Gmail, Outlook, Yahoo, iCloud, Other): sent, delivered, opened, clicked, bounced, refused and complained. Delivered shows "—" when your provider sends no delivery events for that campaign.

**Opens and clicks are people only.** Opens and clicks by security scanners and link-preview fetchers (a known scanner user agent, no user agent, or within 2 minutes of delivery) are recorded but left out of open and click stats. Expect open rates to drop after upgrading: the old figures counted these machines.

**Admin alerts.** Each alert is shown on the dashboard and emailed to every admin and super admin when it is raised. Admins can dismiss a banner.

| Alert | Raised when | Clears when |
| --- | --- | --- |
| Campaign paused | A campaign passes an auto-pause level | The campaign is resumed |
| Sending stopped | The 7-day check stops all marketing sending | The stop is lifted |
| Gmail spam rate | A confirmed Postmaster figure is over a limit (one alert per day's figure, so each new figure over the limit emails again) | A later figure is under the limit, the stop is lifted, or the last campaign paused for a Gmail figure is resumed. After a lift or a resume it stays while another campaign is still paused for a Gmail figure or sending is still stopped for one |
| Signup hold | A form's confirmation emails bounce as described above | An admin releases the form, or the form is deleted |
| Low confirmation rate | Under 5% of a form's last 100 confirmations were confirmed | The rate recovers, double opt-in is turned off, or the form is deleted |
| Blocklist | Bounces naming the same blocklist (Spamhaus, Barracuda, SpamCop, SORBS, UCEPROTECT, SURBL) come from 3 or more recipient domains within an hour. At most once a day per list | Dismissed by an admin |

---

## Screenshots

### Dashboard
Delivery health, 30-day totals, the last campaign and running automations.

![EmailKit Dashboard](./docs/screenshots/dashboard.webp)

### Campaigns
Every campaign with its status, audience and results.

![EmailKit Campaigns](./docs/screenshots/campaigns.webp)

### Campaign Builder & Slash Editor
![EmailKit Campaign Builder & Slash Editor](./docs/screenshots/campaign-builder.webp)

### Template Library
![EmailKit Template Library](./docs/screenshots/templates.webp)

### Subscribers, Segments & Tags
![EmailKit Subscribers, Segments & Tags](./docs/screenshots/subscribers.webp)

### Automations
![EmailKit Automations](./docs/screenshots/automations.webp)

### Sequences
![EmailKit Sequences](./docs/screenshots/sequences.webp)

### Embeddable Forms & Landing Pages
![EmailKit Embeddable Forms & Landing Pages](./docs/screenshots/forms.webp)

### Analytics
![EmailKit Analytics](./docs/screenshots/analytics.webp)

### Multi-Provider Settings (Amazon SES, Resend, Brevo)
![EmailKit Multi-Provider Settings (Amazon SES, Resend, Brevo)](./docs/screenshots/settings.webp)

### Sign-in
![EmailKit Sign-in](./docs/screenshots/sign-in.webp)

---

## Tech Stack

- **Framework**: Next.js 16 (App Router) + React 19 + Tailwind CSS
- **Database**: Prisma ORM (SQLite locally, Cloudflare D1 in production)
- **Deployment**: Cloudflare Workers via `@opennextjs/cloudflare` + R2 + Cron Triggers
- **Testing**: Vitest 5

---

## Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Update `AUTH_SECRET`, `CRON_SECRET`, and `VAULT_KEY` in `.env` with strong random values (`openssl rand -base64 32`).

3. **Initialize the local SQLite database**
   ```bash
   npx prisma db push
   npx tsx prisma/seed.ts
   ```

4. **Start the dev server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

5. **Run tests**
   ```bash
   npm test
   ```

---

## Deploying to Cloudflare Workers (`emailkit.online` or your domain)

1. **Copy the example Wrangler config**
   ```bash
   cp wrangler.example.jsonc wrangler.jsonc
   ```

2. **Create Cloudflare D1 & R2 resources**
   ```bash
   npx wrangler d1 create emailkit-d1
   npx wrangler r2 bucket create emailkit-assets
   npx wrangler r2 bucket create emailkit-opennext-cache
   ```
   Paste the returned `database_id` into `wrangler.jsonc` and uncomment/update `routes` with your domain.

3. **Apply the database migrations**

   `wrangler.jsonc` has no `migrations_dir` and the SQL files live in `prisma/migrations`, so run each file once, in order:
   ```bash
   for f in prisma/migrations/0*.sql; do npx wrangler d1 execute emailkit-d1 --remote --file "$f"; done
   ```

4. **Set production secrets**
   ```bash
   npx wrangler secret put AUTH_SECRET
   npx wrangler secret put CRON_SECRET
   npx wrangler secret put VAULT_KEY
   ```

5. **Build and deploy**
   ```bash
   npm run build:worker
   npm run deploy
   ```

---

## Upgrading

Each file in `prisma/migrations` runs once, in number order. The files only add columns and tables, so running one a second time fails with "duplicate column" or "already exists": apply only the files your database doesn't have yet. Back up the database first.

### Deliverability (migrations 0012 to 0016)

| File | What it does |
| --- | --- |
| `0012_campaign_pause.sql` | Campaign pause columns and an index on `EmailLog` |
| `0013_sending_stop.sql` | Sending stop columns on `EmailSetting` |
| `0014_send_retry.sql` | Retry columns on `BroadcastRecipient` |
| `0015_automatic_batch_size.sql` | Data only: SES installs still at the default 40 switch to Automatic (see the note below) |
| `0016_alerts.sql` | The `DeliverabilityAlert` table |

**Cloudflare Workers + D1** (use your `database_name` from `wrangler.jsonc`):
```bash
npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/0012_campaign_pause.sql
npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/0013_sending_stop.sql
npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/0014_send_retry.sql
npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/0015_automatic_batch_size.sql
npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/0016_alerts.sql
```
Then build and deploy as usual (`npm run build:worker && npm run deploy`).

**Node + SQLite.** The build (`scripts/ensure-db.js`) only creates the tables of an empty database; it does not upgrade an existing one. With `DATABASE_URL` set to the live database, run on the server before starting the new version:
```bash
for n in 0012 0013 0014 0015 0016; do
  npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/${n}_*.sql
done
```
If you upgrade with `npx prisma db push` instead, it adds the columns and the table from `schema.prisma` but not the 0015 data change. Apply that by hand:
```sql
UPDATE "EmailSetting" SET "sendBatchSize" = 0 WHERE "provider" = 'SES' AND "sendBatchSize" = 40;
```

**Release note: throughput can jump.** 0015 switches SES installs that were left at the default 40 emails a minute to Automatic. Automatic follows your SES send rate, so a 14/s account goes from 40 to up to 448 emails a minute. Add `ses:GetAccount` to the IAM user's policy (without it Automatic stays at 40). To keep a fixed rate, open Settings → Delivery → Emails per minute, choose "A fixed number", enter it (e.g. 40) and save.

### Honest measurement (migrations 0017 to 0020)

| File | What it does |
| --- | --- |
| `0017_machine_events.sql` | Marks opens and clicks made by security scanners (`EmailLog.machineOpenAt`, `EmailClick.machine`) |
| `0018_delivery_events.sql` | Delivered, delayed and refused events and the bounce reason on `EmailLog`, plus an index on `(bounceKind, bouncedAt)` |
| `0019_inbox_provider.sql` | `EmailLog.inboxProvider`, and fills it in for existing rows (one `UPDATE` over the whole table; on a large log, run it at a quiet time) |
| `0020_postmaster.sql` | The `PostmasterConnection` table, plus the columns that remember which Gmail spam-rate figure paused or stopped sending |

**Cloudflare Workers + D1:**
```bash
for n in 0017_machine_events 0018_delivery_events 0019_inbox_provider 0020_postmaster; do
  npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/${n}.sql
done
```

**Node + SQLite:**
```bash
for n in 0017 0018 0019 0020; do
  npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/${n}_*.sql
done
```
`npx prisma db push` adds the columns but not the 0019 backfill, so older emails show as "other" in the provider report until you run 0019's `UPDATE` by hand.

**0019 on a large D1 table.** The two `UPDATE` statements in 0019 go over every row of `EmailLog`, and on a big log D1 can time out. If that happens, the `ALTER TABLE` at the top has already added the column, so do **not** run the file again (it would fail with "duplicate column name"). To be sure, `npx wrangler d1 execute emailkit-d1 --remote --command 'SELECT "inboxProvider" FROM "EmailLog" LIMIT 1'` should answer without a "no such column" error; if it does give that error, the file was rolled back and can be run again as a whole. Instead run only its two `UPDATE` statements, in order: Step 1 (lines 10 to 13 of `prisma/migrations/0019_inbox_provider.sql`), then Step 2 (lines 16 to 26). Copy each into a file (say `0019-step1.sql` and `0019-step2.sql`) and run:
```bash
npx wrangler d1 execute emailkit-d1 --remote --file 0019-step1.sql
npx wrangler d1 execute emailkit-d1 --remote --file 0019-step2.sql
```
Each statement either finishes or changes nothing, so a step that timed out can be run again. Run Step 2 only after Step 1 has finished, and only once: run again on finished rows it would turn every provider into "other" (if that happens, run Step 1 and then Step 2 again).

### Pre-send review (no migrations)

This release changes no tables. Build and deploy as usual.

**Release note: DMARC is now required.** A campaign or resend from a domain with no DMARC record is refused. Before upgrading, add a TXT record at `_dmarc.yourdomain.com`; `v=DMARC1; p=none` is enough. Settings → Domain shows what EmailKit finds.

**Release note: new SES permission.** Add `ses:GetEmailIdentity` next to `ses:GetAccount` in the IAM user's policy so Settings → Domain can read DKIM, MAIL FROM and account status from SES. A policy with `ses:*` (such as `AmazonSESFullAccess`) already covers both.

**Release note: preview text now reaches the inbox.** Campaigns and sequence emails that already have preview text start sending it with this release. Check old sequence emails whose preview text was written but never seen.

### List quality (migrations 0021 to 0024)

| File | What it does |
| --- | --- |
| `0021_domain_checks.sql` | The `DomainCheck` table: cached mail-server answers per domain |
| `0022_form_protection.sql` | Turnstile keys on `EmailSetting`, the hold columns on `Form`, and `formSignupAt` and `optInHeldAt` on `Contact` |
| `0023_list_cleanup.sql` | List cleanup: `lastChanceSentAt` on `Contact`, the cleanup settings on `EmailSetting`, and indexes on `Contact` and `BroadcastRecipient` |
| `0024_dead_mailboxes.sql` | Dead mailboxes and domains: `softBouncedAt` on `EmailLog`, `bouncesClearedAt` on `Contact`, and the dates of the last sweep and recheck on `EmailSetting` |

**Cloudflare Workers + D1:**
```bash
for n in 0021_domain_checks 0022_form_protection 0023_list_cleanup 0024_dead_mailboxes; do
  npx wrangler d1 execute emailkit-d1 --remote --file prisma/migrations/${n}.sql
done
```

**Node + SQLite:**
```bash
for n in 0021 0022 0023 0024; do
  npx prisma db execute --schema prisma/schema.prisma --file prisma/migrations/${n}_*.sql
done
```
Apply all four before starting the new version: without their columns, contacts, campaigns, settings and the scheduled tick fail with "no such column".

**0023 on a large D1 table.** Creating the index on `BroadcastRecipient(contactId, createdAt)` can take a long time, and D1 can time out. As with 0019 (see **0019 on a large D1 table** above), first find out what was applied: `npx wrangler d1 execute emailkit-d1 --remote --command 'SELECT "cleanupEnabled" FROM "EmailSetting" LIMIT 1'`. If that gives "no such column", the file was rolled back and can be run again as a whole. If it answers, do **not** run the file again; run only the `CREATE INDEX` statements at its end that are missing, each with `--command`.

**Release note: some signups are now refused.** Forms and `POST /api/contacts` refuse addresses with a typo, a spam-trap name or no mail server, and imports leave such rows out (and role and throwaway rows, unless you include them). Existing contacts are not touched.

**Release note: list cleanup is on by default.** From the first scheduled run at or after 03:00 UTC (which can be the day you upgrade), people who stopped reading long ago are sent the last-chance email, and those who don't respond become dormant 14 days later. It asks at most the daily cap per day (2% of your subscribers, from 20 to 500), and it doesn't run unless open or click tracking is on. To review the numbers first, or to switch it off, open Settings → Delivery → List cleanup. Apple Mail Privacy Protection readers who never click are treated as cold and must click or press the button to stay.

**Release note: abandoned mailboxes are retired at once.** A bounce saying the mailbox is inactive, disabled or abandoned now marks the contact bounced and suppresses the address immediately, without retries.

**Release note: full mailboxes are swept on the first run.** The first tick after the upgrade looks at `mailbox_full` bounces already stored from the last 30 days, and retires addresses that have two at least 7 days apart with no delivery, open or click since.

**Release note: dead domains are retired from the second Sunday.** The first Sunday check only records the domains without a mail server; the next one retires those that still have none. A list with fewer than 5 subscriber domains can't retire a dead domain.

**Release note: Turnstile covers only the one-line script.** Once Turnstile keys are saved, only forms added with the one-line script show the check. Custom forms and apps that call a form's submit API without a Turnstile token get a 403.

**Release note: old link-trigger clicks no longer count as engagement.** Clicks on `/l/` links in emails sent before this release don't count as engagement and don't wake a dormant contact. Their tags and automations still run.

---

## Environment Variables

| Variable | Description | Default |
| --- | --- | --- |
| `DATABASE_URL` | Prisma database URL | `file:./dev.db` |
| `NEXT_PUBLIC_APP_NAME` | Platform display name | `EmailKit` |
| `NEXT_PUBLIC_APP_URL` | Public base URL | `https://emailkit.online` |
| `NEXT_PUBLIC_PRIVACY_EMAIL` | Privacy / DPO contact email | `privacy@emailkit.online` |
| `NEXT_PUBLIC_PRIMARY_OWNER_EMAIL` | Comma-separated protected Super Admin email(s) | — |
| `DEFAULT_FROM_NAME` | Default sender name | `EmailKit` |
| `DEFAULT_FROM_EMAIL` | Default sender email | `mail@emailkit.online` |
| `AUTH_SECRET` | Session & token signing secret | *Required* |
| `CRON_SECRET` | Bearer secret for `/api/cron/tick` | *Required* |
| `VAULT_KEY` | Encryption key for stored provider API keys | *Required* |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID, for the Gmail spam rate from Postmaster Tools | — |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret for the same client | — |
| `LOG_RETENTION_MONTHS` | Delete send logs, link clicks and finished campaigns' recipient rows older than this many months (campaign totals are kept). `0` keeps everything | `24` |
| `UPLOADS_DIR` | Node servers only: folder for the logo and favicon uploaded in Settings. Keep it on a persistent volume. On Cloudflare they go to the `ASSETS_BUCKET` R2 bucket | the SQLite database's folder + `/uploads`, else `./data/uploads` |

---

## License

[MIT](./LICENSE)
