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

3. **Apply D1 migrations**
   ```bash
   npx wrangler d1 migrations apply emailkit-d1 --remote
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
| `LOG_RETENTION_MONTHS` | Delete send logs, link clicks and finished campaigns' recipient rows older than this many months (campaign totals are kept). `0` keeps everything | `24` |
| `UPLOADS_DIR` | Node servers only: folder for the logo and favicon uploaded in Settings. Keep it on a persistent volume. On Cloudflare they go to the `ASSETS_BUCKET` R2 bucket | the SQLite database's folder + `/uploads`, else `./data/uploads` |

---

## License

[MIT](./LICENSE)
