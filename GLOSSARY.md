# Glossary

Domain and architecture terms used in this codebase. Add a term when a module is named after it.

## Access

- **Role**: a team member's level: `viewer` < `editor` < `admin` < `super_admin`. Stored on `User.role`; read live from the database on every request (`lib/auth/server-session.ts`), so bans and role changes apply immediately.
- **Capability**: what an API route requires of its caller (`read`, `content:write`, `audience:write`, `campaigns:send`, `automations:write`, `settings:manage`, `team:view`, `team:manage`). Each maps to the lowest Role allowed, in `lib/auth/roles.ts`. Routes name capabilities, never roles.
- **Content**: campaign drafts, templates, sequences and their emails, and forms. Editors can write it.
- **Automations**: workflows, automation rules and link triggers. They act on contacts and send email without a person in the loop, so only admins can write them.
- Anything that causes email to go out (sending a campaign, enrolling contacts in a sequence) or deletes a campaign needs `campaigns:send` (admin). SMTP settings hold credentials, so `settings:manage` is super admin only.
- **Audience**: contacts, tags and segments. Admins can write it.
- **Primary owner**: the account at `PRIMARY_OWNER_EMAIL`. Can never be demoted or removed. Gets no extra access beyond its Role.

## Route handler module (`lib/http/route.ts`)

Every API route goes through it. It owns authentication, the Capability check and error mapping.

- **User route**: `route(capability, handler)`. Needs a signed-in user whose Role covers the Capability.
- **Public route**: `route.public(handler)`. Anyone may call it: tracking pixel, unsubscribe, form submit, inbound workflow webhook, invite verification, health.
- **Machine route**: `route.machine(handler)`. Needs `Authorization: Bearer $CRON_SECRET`. `{ orMachine: true }` on a User route accepts either.
- **HttpError**: thrown by a handler when the client should see the message. Any other error is logged and returned as a generic 500.

`middleware.ts` also blocks every `/api/*` request without a valid session token unless it matches the public list. That list is only a backstop: a route missing from it fails closed.
