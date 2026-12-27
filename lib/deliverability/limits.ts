// Single home of every deliverability threshold. No other file hard-codes these numbers.

export const LIMITS = {
  // Per-campaign pause: rate must be strictly above `rate` AND count >= `min`.
  pause: {
    bounce: { rate: 0.025, min: 5 }, // hard bounces / sent
    complaint: { rate: 0.0008, min: 2 }, // spam complaints / sent
    refusal: { rate: 0.02, min: 10 }, // provider refusals / sent
    unsubscribe: { rate: 0.02, min: 20 }, // unsubscribes / sent
  },
  // Instance-wide block over the last 7 days.
  block: {
    bounce: { rate: 0.05, min: 10 },
    complaint: { rate: 0.003, min: 3 },
  },
  // Gmail Postmaster spam rate (at or above these).
  postmaster: {
    pause: 0.0008, // pause campaigns at 0.08%
    block: 0.003, // block the instance at 0.3%
  },
  // Alert when bounces naming one blocklist come from this many recipient domains within the window.
  BLOCKLIST: {
    domains: 3,
    windowMinutes: 60,
  },
  // Staged first send to a new list.
  FIRST_SEND: {
    waitMinutes: 30, // wait before judging the first batch
    resultsShare: 0.9, // share of the batch with a final result before judging
    resultsWaitMinutes: 60, // longest wait for that share
    minResultsShare: 0.5, // below this share, do not judge at all
  },
  // Gmail warm-up ramp.
  GMAIL_WARMUP: {
    firstDay: 2000, // Gmail recipients allowed on day one
    growth: 2, // daily multiplier while fast
    slowGrowth: 1.5, // daily multiplier after fastUntil
    fastUntil: 16000, // daily volume where growth slows
    lookbackDays: 45, // how far back to count prior Gmail sends
    newDomainDays: 30, // a domain younger than this is "new"
  },
  // Back off when a provider defers mail.
  BACKOFF: {
    hours: 6, // how long to back off
    minFirstDay: 200, // minimum sent on day one before backing off
    minDeferred: 20, // minimum deferred count to trigger
    minDeferredShare: 0.1, // minimum deferred share to trigger
    windowMinutes: 60, // window the deferrals are counted in
  },
  SCANNER_WINDOW_MS: 120_000, // opens within this of send are treated as scanners
  FULL_MAILBOX_DAYS: 7, // days a full mailbox is retried before it is a hard bounce
  SOFT_BOUNCE_WINDOW_DAYS: 30, // soft bounces and spam refusals older than this no longer count
  // Retiring dead mailboxes and domains.
  DEAD: {
    sweepPerRun: 200, // full mailboxes retired per scheduler tick
    domainsPerRun: 200, // domains rechecked per scheduler tick
    failureGapHours: 24, // two MX failures this far apart retire a domain
    abortShare: 0.2, // above this share of failures, or of errors, a run changes nothing
    recheckDay: 0, // day of the weekly recheck, 0 = Sunday (UTC)
    recheckHourUtc: 4, // it starts at this UTC hour
  },
  MAX_EMAIL_BYTES: 100_000, // largest email we will send
  // Address check at every entry point.
  ADDRESS: {
    mxCacheDays: 7, // how long an MX answer is reused
    mxTimeoutMs: 3000, // longest wait for one domain's DNS records
    mxConcurrency: 6, // domains looked up at once (a Worker allows 6 open connections)
    mxBatchBudgetMs: 15_000, // after this, the rest of an import batch is left unchecked
  },
  // Pre-send checklist.
  PRESEND: {
    subjectMaxChars: 120, // longer subjects get a warning
    minVisibleChars: 500, // an email with images and less text than this is "image only"
    domainCheckTimeoutMs: 3000, // longest wait for the sender domain's DNS records
    contactSample: 5000, // contacts read to find which custom fields exist
  },
} as const;

// Signup forms: bot check, held confirmations and the confirm rate.
export const SIGNUP_LIMITS = {
  lookback: 50, // latest confirmation emails judged for bounces
  minBounced: 10, // hold the form at this many bounced...
  bounceShare: 0.2, // ...when they are also more than this share
  confirmLookback: 100, // latest confirmation emails judged for the confirm rate
  confirmMinAgeHours: 48, // younger ones have not had time to be confirmed
  minConfirmRate: 0.05, // alert below this
  releaseBatch: 40, // held confirmations sent per tick after a release
  maxHeldAttempts: 3, // unexplained rejections before a held confirmation is given up
  heldTemporaryAttempts: 10, // deferrals of one recipient (greylisted, mailbox full) before it is given up
  turnstileTimeoutMs: 5000, // longest wait for Cloudflare's siteverify
} as const;

// Automatic list cleanup.
export const CLEANUP_DEFAULTS = {
  issues: 6, // campaigns ignored by a reader who used to engage
  days: 180, // and at least this long since they last did
  neverEngaged: { issues: 3, days: 30 }, // for someone who never engaged
  graceDays: 14, // days to answer the last-chance email
  maxPerRun: 500, // most contacts one run handles
  maxPerDay: { share: 0.02, min: 20, max: 500 }, // last-chance emails a day: a share of subscribers
  sendsPerTick: 40, // last-chance emails per scheduler tick (a Worker invocation allows 1000 D1 queries)
  hourUtc: 3, // the daily run starts at this UTC hour
  maxFailuresInRow: 3, // failed sends after which the run gives up for the day
} as const;

export const MAX_EMAIL_BYTES = LIMITS.MAX_EMAIL_BYTES;
