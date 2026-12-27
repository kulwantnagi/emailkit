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
- **List quality**: bad addresses are stopped before they reach your list. EmailKit catches typos (`gmial.com` → `gmail.com`), shared inboxes like `info@`, throwaway addresses, spam traps and domains that can't receive mail. Signup forms block bots, a form that suddenly gets many bouncing signups is paused until an admin checks it, people who stopped reading get one "do you still want these?" email before they are set aside, and dead mailboxes are removed. See [Sending well](#sending-well).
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

**Address check.** Every new address is checked before it is saved, wherever it comes from: a signup form, the API, an import, a webhook or a workflow.

| What we check | Example | Result |
| --- | --- | --- |
| The address is written correctly | `jane@@acme` | Refused |
| A typo in a big provider's name | `jane@gmial.com`, `jane@acme.con` | Refused, and the right spelling is suggested |
| A spam-trap name | `spamtrap@`, `honeypot@` | Refused |
| The domain can't receive email | the domain has no mail server | Refused |
| A shared inbox | `info@`, `sales@`, `support@` | Allowed, but marked risky |
| A throwaway address | `mailinator.com` and about 12,700 others | Allowed, but marked risky |

What happens next depends on where the address came from:

- **Signup forms** say "Did you mean …?" and fill in the fix with one click. `POST /api/contacts` answers 422 with the same suggestion.
- **Imports** leave out refused rows. Risky rows (shared inboxes and throwaway addresses) are left out too, unless you tick **Include role and throwaway addresses anyway**. The import shows how many rows were left out and why.
- **Webhooks, workflows, rules and link triggers** save the address with its result rather than refusing it. Refused addresses are never emailed.

Contacts already on your list are not checked again. If your CSV has a column from an email verifier, its result is used when it is stricter.

Good to know:

- The answer about each domain's mail server is remembered for 7 days.
- If the lookup itself fails (a DNS error or a timeout), the address is saved as "not checked". A failed lookup never marks an address as bad.
- A large import checks as many new domains as it can in 15 seconds per batch, which is about 50 on the Workers free plan. The rest are imported as "not checked".
- The throwaway list is the free [disposable-email-domains](https://github.com/disposable-email-domains/disposable-email-domains) list. Update it with `node scripts/update-disposable-domains.mjs`.

**Bots on signup forms.** Every form has a hidden field that people never see. When a bot fills it in, the bot is told "check your inbox" as usual, but nothing is saved. For stronger protection, add Cloudflare Turnstile keys in Settings → Integrations. The secret key is stored encrypted and never shown again. With Turnstile on:

- Forms added with the one-line script show Cloudflare's check, and a failed check is refused.
- If Cloudflare can't be reached, the signup still goes through, so real people are never locked out.
- Custom forms or apps that post straight to a form's submit address must send a Turnstile token. Without one they get a 403.

**When a form's signups start bouncing.** A sudden wave of bouncing confirmation emails usually means a bot, a bought list or a broken embed. If 10 or more of a form's last 50 confirmation emails bounced, and that is over 20% of them, EmailKit holds the form:

- The form stops sending confirmation emails, and admins get an alert.
- People can still sign up. They are told to check their inbox and wait as pending.
- When you have found the cause, press **Release** on the Forms page. The waiting confirmation emails then go out, 40 a minute, and nobody gets one twice.
- Bounces from before the release don't hold the form again.
- If a waiting email can't be sent because of a problem on your side, such as a wrong API key, it keeps waiting and is tried again later. If the receiving server says the mailbox doesn't exist, that person is dropped. If a server keeps saying "try later", the person gets 10 tries.

Separately, admins get an alert when fewer than 5% of a form's last 100 confirmation emails (older than 48 hours) were confirmed. Nothing is held in that case.

**List cleanup.** Sending to people who stopped reading long ago hurts how inbox providers treat all your email. So once a day, from 03:00 UTC, EmailKit looks for subscribers who have gone quiet:

- someone who got 6 campaigns and hasn't opened or clicked anything in 180 days (you can change both numbers in Settings → Delivery), or
- someone who has never opened or clicked anything, after 3 campaigns and at least 30 days.

Each of them gets one email asking whether they still want your emails, with a **Yes, keep sending them** button. Pressing it, or opening or clicking any email within 14 days, keeps them subscribed. Otherwise they become **dormant**: they stay on your list but get no more marketing email until they open, click or sign up again.

- **How many a day:** at most 2% of your subscribers are asked each day, never fewer than 20 or more than 500, so a big backlog is spread over days or weeks. The settings card shows how many are due now.
- **When it runs:** cleanup is on by default. It only runs when open or click tracking is on and your postal address is set, and it waits while sending is stopped.
- **Email scanners:** the button opens a page where the person has to press it. Email security scanners open every link, so a plain link would have kept everyone.
- **Apple Mail:** Apple Mail Privacy Protection opens every email automatically, so those opens don't count as reading. Apple Mail readers who never click look like they never read. They have to click or press the button to stay.

**Dead mailboxes and domains.** Addresses that can no longer receive email are retired: the contact is marked bounced and the address is blocked from future sends.

- **Closed mailboxes:** a mailbox the receiving server calls inactive, disabled or abandoned is retired at once.
- **Full mailboxes:** a mailbox is retired after two "mailbox full" bounces at least 7 days apart within the last 30 days, with no delivery, open or click in between. A single full bounce never retires anyone.
- **Dead domains:** every Sunday, from 04:00 UTC, EmailKit checks that your subscribers' domains still have a mail server. A domain is retired only if two checks at least 24 hours apart both find none. Gmail, Outlook, Yahoo and iCloud are never retired.
- **Safety stop:** if more than 20% of the domains in one check fail or have no mail server, that points to a DNS problem on our side, so nothing is retired that time. One side effect: a list with fewer than 5 subscriber domains can never retire a dead domain.
- **Lifting a block:** if an admin removes the block on an address, earlier bounces no longer count against it.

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

| File | What it adds |
| --- | --- |
| `0021_domain_checks.sql` | The `DomainCheck` table, which remembers whether each domain has a mail server |
| `0022_form_protection.sql` | The Turnstile keys on `EmailSetting`, the hold dates on `Form`, and on `Contact` the form signup date and the fields that track a waiting confirmation email (`optInHeldAt`, `optInHeldAttempts`, `optInHeldDeferrals`) |
| `0023_list_cleanup.sql` | List cleanup: `lastChanceSentAt` on `Contact`, the cleanup settings and daily counter on `EmailSetting`, and two indexes |
| `0024_dead_mailboxes.sql` | Dead mailboxes and domains: `softBouncedAt` on `EmailLog`, `bouncesClearedAt` on `Contact`, and the dates of the last sweep and domain check on `EmailSetting` |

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
Apply all four before you start the new version. Without them, pages and the scheduled work fail with "no such column".

**0023 on a large D1 table.** One index in 0023, on `BroadcastRecipient(contactId, createdAt)`, can take a long time to build on a big table, and D1 may time out. If that happens, first check what was applied: `npx wrangler d1 execute emailkit-d1 --remote --command 'SELECT "cleanupEnabled" FROM "EmailSetting" LIMIT 1'`.

- If you get "no such column", nothing was applied, so run the whole file again.
- If you get an answer, do **not** run the file again. Run only the missing `CREATE INDEX` lines at the end of the file, one at a time with `--command`. This works the same way as **0019 on a large D1 table** above.

#### What changes after you upgrade

- **Some signups are now refused.** Forms and `POST /api/contacts` refuse addresses with a typo, a spam-trap name or no mail server. Imports leave those rows out, and shared-inbox and throwaway rows too unless you include them. Contacts already on your list are not touched.
- **List cleanup starts straight away.** It is on by default and can start on the day you upgrade, from the first run at or after 03:00 UTC. People who went quiet get the "do you still want these?" email, at most your daily limit each day. Those who don't respond become dormant 14 days later. To look at the numbers first, or to turn it off, open Settings → Delivery → List cleanup before 03:00 UTC.
- **Closed mailboxes are removed at once.** A bounce saying the mailbox is inactive, disabled or abandoned now retires the address straight away, with no retries.
- **Full mailboxes are checked on the first run.** The first run looks at the "mailbox full" bounces you already have from the last 30 days, using the two-bounce rule above.
- **Dead domains are removed from the second Sunday.** The first Sunday check only notes the domains with no mail server. The next one retires those that still have none.
- **Turnstile only covers the one-line script.** Once you save Turnstile keys, custom forms and apps that post to a form's submit address without a Turnstile token get a 403.
- **Clicks on old link-trigger links no longer count as reading.** Clicks on `/l/` links in emails sent before this release don't keep anyone subscribed or wake a dormant contact. Their tags and automations still run.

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
