# Koin

A calm, pixel-art koi-pond money app: track spending, scan receipts, split bills with friends and keep an eye on subscriptions, in US dollars and Cambodian riel.

**Stack:** Next.js 16 (App Router, Server Actions, Cache Components) · Supabase (Postgres, Auth, Storage, Realtime) · Tailwind CSS 4 · TypeScript.

## Features

- **Spending:** add expenses in USD or KHR, categories with monthly budgets, search and filters, CSV export.
- **Receipt scanning:** OCR runs in the browser (tesseract.js) and fills in the total, date and shop.
- **Bill splitting:** groups with edit or view-only members, equal, exact, percentage or share splits, and "settle up" with the fewest payments. Payments can be marked "I paid" or "Got it", with an optional proof photo. Group pages update live.
- **Invite links:** anyone with a link sees a read-only preview. Joining needs an account. There are no guest accounts.
- **Subscriptions:** monthly or yearly costs and upcoming renewals.

## Run it locally

1. Install: `npm install`
2. Copy `.env.example` to `.env.local` and fill it in from Supabase โ’ Project Settings โ’ API Keys. Use the **publishable** key only.
3. Set up the database (see below).
4. `npm run dev`, then open http://localhost:3000

## Database setup

In the Supabase SQL Editor, run the files in `supabase/` **in number order**. Each file is safe to re-run.

| File | What it adds |
| --- | --- |
| 08โ€“11 | Table grants, default categories and exchange rate, subscription billing, groups and splits |
| 12โ€“14 | Invite links, accounts-only group creation, edit/view member roles |
| 15โ€“17 | Marking groups as done, payment proof photos, budgets, avatars and live updates |
| 18 | Read-only invite previews |
| 19 | Deleting a group (creator only) |
| 20 | No guest accounts or guest data (enforced in the database) |
| 21 | *Optional, one-off:* removes guest accounts made before 20 |
| 22 | Performance indexes |
| 23 | Storage bucket for receipt photos |

> **Base schema:** the original tables (profiles, categories, transactions, receipts, subscriptions, groups, group_members, splits, split_shares) and their RLS policies were created before file 08 and aren't in this folder yet. To make the project reproducible, dump them once:
> `npx supabase db dump --db-url "<connection string>" --schema public -f supabase/00_schema.sql`
> (Find the connection string in Supabase โ’ Connect. Never commit the password.)

## Deploy (Vercel)

1. Import the repo in Vercel. Set the same environment variables as in `.env.example`.
2. **Region:** under Project โ’ Settings โ’ Functions, set the region to the one closest to your Supabase project's region. Every page talks to the database, so this is the biggest latency win.
3. In Supabase โ’ Authentication โ’ URL Configuration:
   - **Site URL:** your production URL, e.g. `https://koin.example.com`.
   - **Redirect URLs:** add `https://koin.example.com/**`, plus `http://localhost:3000/**` for development. Email confirmation links return to `/auth/confirm?next=โ€ฆ`.
4. In Supabase โ’ Authentication โ’ Sign In / Providers: turn **off** anonymous sign-ins. Keep email confirmation on.
5. Recommended: Supabase โ’ Project Settings โ’ JWT Keys โ’ switch to **asymmetric signing keys**. The app checks sessions with `getClaims()`, which then verifies tokens locally instead of calling the Auth server on every request.
6. Optional: Cloudflare Turnstile. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, and enable CAPTCHA in Supabase Auth with the secret key there.

## Security

- **Keys:** only the publishable (anon) key is used, in the browser and on the server. The secret/service_role key is never used by this app. `.env.local` is git-ignored.
- **Row Level Security** on every table: people only read and write their own data and the groups they belong to. Functions that need more (joining by invite, deleting a group, recording a payment) are `security definer`, set `search_path = ''` and check the caller themselves.
- **Server Actions** re-check the session and permissions, and recompute amounts and splits on the server. The browser's numbers are never trusted.
- **Private storage:** receipts and payment proofs are in private buckets, shown through signed URLs that expire after one hour. Uploads are limited to 2 MB images.
- **Invite links** are 64-character random tokens. They expire after 7 days and can be reset. The preview never shows emails or proof photos.
- **No guest data:** the database rejects anonymous sign-ups, and rejects writes and uploads from anonymous sessions.
- **Redirects** after login only go to paths on this site (`safeNextPath`).
- **Headers:** `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy, HSTS and a minimal `Permissions-Policy` (see `next.config.ts`).

## Performance notes

- Pages are partially prerendered: the shell is served instantly and the data streams in.
- Database requests on a page run in parallel. Indexes for the hot queries are in `supabase/22`.
- No chart library: the charts are plain HTML and SVG. OCR is loaded only when you scan a receipt.
- The pixel pond animations draw on small canvases (scaled up without smoothing) at 30 fps, pause when off-screen, and switch off when the system asks for reduced motion.

## Scripts

`npm run dev` · `npm run build` · `npm start` · `npm run lint` · `npm test`

`npm test` runs the unit tests in `tests/` (bill splitting, settle-up, currency, billing dates, the login redirect guard and error messages) with Node's built-in test runner: no extra packages, Node 23.6 or newer.

The pixel art (water, sparkles, lily pads, sidebar dither, still pond, mouse pointers, app icon) is generated by `node scripts/pixel-art.mjs`.
