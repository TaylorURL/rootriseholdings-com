# Root & Rise

A trading desk's journal, signal record and daily market briefing at `/app` (behind sign-in), with a public brand page. Live at rootriseholdings.com.

## Risk rules

- The journal refuses a trade over 1% risk, locks the day after a 0.5% loss or two losses in a row, and marks anything under 2R as off-book.
- Those numbers live in `src/constants/risk/RiskRuleConstants.js`, which drives both the gate and the copy that explains it. Change them there only.

## The sweep

- A Vercel cron calls `api/sweep.js` every two minutes. It reads the feed, publishes new calls, and scores open ones into one `signals` table everyone reads. Alerts go out by email or webhook on publish.
- Keep the sweep on the server, so every device sees the same record and setups are found with no tab open.
- A partial unique index on `fingerprint`, limited to live and filled calls, stops two overlapping sweeps publishing the same call. A setup that forms again after settling counts as new.
- Every pass writes a row to `sweep_runs`, found or not. A pass where no feed answered must return an error naming each instrument that failed.

## Market data

- `api/market.js` serves prices from this origin and tries upstreams in order: OANDA when a token is set, then the public chart feed with metals rebased onto spot prints, then a second keyless venue.
- Keep it a function, not a rewrite: the public feed needs a user-agent a rewrite cannot set.
- The calendar upstream throttles per address. `api/calendar.js` reads it once and the edge serves it for 15 minutes, or up to a day while the upstream refuses.
- Server helpers for these functions live in `lib/services/`. Never put helpers in `api/`: Vercel deploys every file there as an endpoint.

## Journal storage

- Each account's journal is one jsonb row: one versioned document, the same one the backup downloads.
- A save only replaces the version it read (`updated_at`). If another device saved first, the client re-reads the row, carries its own edits onto it and tries again. Two tabs in one browser do the same through local storage.
- A deleted trade or firm leaves a dated mark in the document's `removals`. Merging deletes only what is marked, so an old copy on another device cannot bring it back.
- Row level security limits each journal to its owner. Only the service role writes signals.

## Commands

- `npm install`, then `npm run dev`. No `.env` is needed: market data works without a key and the Supabase project is built in.
- Also: `npm test`, `npm run build`, `npm run preview`, `npm run lint`, `npm run format:check`.

## Environment

Everything in `.env.example` is optional. Put server-side values in the host's environment, never in the browser build.

| Variable                                             | What it's for                                        |
| :--------------------------------------------------- | :--------------------------------------------------- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Point the app at a different Supabase project        |
| `OANDA_API_TOKEN`, `OANDA_ENV`                       | Real-time prices from OANDA instead of the free feed |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`          | Let the sweep write the signal record                |
| `CRON_SECRET`                                        | Protect the sweep's endpoint                         |
| `NOTIFY_SECRET`, `SIGNAL_WEBHOOK_URL`                | Turn on email alerts and a webhook (Discord works)   |
