# Koin

A calm, pixel-art koi-pond money app: track spending, scan receipts, split bills with friends and keep an eye on subscriptions, in US dollars and Cambodian riel.

**Stack:** Next.js 16 (App Router, Server Actions, Cache Components) · Supabase (Postgres, Auth, Storage, Realtime) · Tailwind CSS 4 · TypeScript.

## Features

- **Spending:** add expenses in USD or KHR, categories with monthly budgets, search and filters, CSV export.
- **Receipt scanning:** OCR runs in the browser (tesseract.js) and fills in the total, date and shop.
- **Bill splitting:** groups with edit or view-only members, equal, exact, percentage or share splits, and "settle up" with the fewest payments. Payments can be marked "I paid" or "Got it", with an optional proof photo. Group pages update live.
- **Accounts:** email and password (with forgot password), or Continue with Google.
- **Invite links:** anyone with a link sees a read-only preview. Joining needs an account. There are no guest accounts.
- **Subscriptions:** monthly or yearly costs and upcoming renewals. Each charge is recorded as spending automatically on its billing day.

## Run it locally

1. Install: `npm install`
2. Copy `.env.example` to `.env.local` and fill it in from Supabase → Project Settings → API Keys. Use the **publishable** key only.
3. Set up the database (see below).
4. `npm run dev`, then open http://localhost:3000

## Database setup

In the Supabase SQL Editor, run the files in `supabase/` **in number order**, each one in full.

| File | What it sets up |
| --- | --- |
| 01 | **Base schema:** every table, function, trigger, index and security policy, plus the sign-up trigger that creates each new profile. Only for a new, empty project. |
| 02–05 | Table grants, starter categories and exchange rate, subscription billing (a daily job that records each charge), groups and bill splitting |
| 06–08 | Invite links, accounts-only group creation, edit/view member roles |
| 09–11 | Marking groups as done, payment proof photos (private storage bucket), budgets, avatars and live updates |
| 12–13 | Read-only invite previews, deleting a group (creator only) |
| 14 | No guest accounts or guest data (enforced in the database) |
| 15 | *Optional, one-off:* removes guest accounts made before 14. Nothing to remove on a new project. |
| 16 | Performance indexes (and removes older duplicate indexes) |
| 17 | Private storage bucket for receipt photos |

`01` is a schema-only dump of the live database (no user data) and fails on a database that already has the tables. Files 02–17 are the changes made over time: they are safe to re-run, and on a new project they add what a dump of the `public` schema can't include (storage buckets and their policies, the daily subscription job, the auth trigger that blocks guest sign-ups).

To refresh `01` after changing the database, use the **Session pooler** connection string from Supabase → Connect (Docker must be running), then add back the file's header and the sign-up trigger at its end:

```sh
npx supabase db dump --db-url "<session pooler connection string>" -f supabase/01_base_schema.sql
```

The connection string contains the database password: type it only in your terminal, never commit it.

## Deploy (Vercel)

1. Import the repo in Vercel. Set the same environment variables as in `.env.example`. Confirmation emails and invite links use the production domain automatically; if you add a custom domain, set `SITE_URL` to it.
2. **Region:** under Project → Settings → Functions, set the region to the one closest to your Supabase project's region. Every page talks to the database, so this is the biggest latency win.
3. In Supabase → Authentication → URL Configuration:
   - **Site URL:** your production URL, e.g. `https://koin.example.com`.
   - **Redirect URLs:** add `https://koin.example.com/**`, plus `http://localhost:3000/**` for development. Email confirmation links return to `/auth/confirm?next=…`.
4. In Supabase → Authentication → Emails, make the links work on any device or email app (Supabase's default links only work in the browser that asked for the email). In **Confirm signup**, set the link to:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next={{ .RedirectTo }}`
   and in **Reset password**:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
5. In Supabase → Authentication → Sign In / Providers: turn **off** anonymous sign-ins. **Confirm email** is your choice: on, nobody can sign up with an email that isn't theirs, but every sign-up sends an email (Supabase's built-in sender allows only about 2 an hour, so add custom SMTP under Authentication → Emails); off, people are logged in straight after signing up.
6. **Continue with Google** (no emails, no password to forget):
   - In [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services: set up the **OAuth consent screen** (External, app name Koin), then **Credentials → Create credentials → OAuth client ID** → Web application.
   - **Authorized redirect URI:** `https://<your-project-ref>.supabase.co/auth/v1/callback` (Supabase shows the exact one on its Google provider page).
   - In Supabase → Authentication → Sign In / Providers → **Google**: turn it on and paste the client ID and client secret.
7. Recommended: Supabase → Project Settings → JWT Keys → switch to **asymmetric signing keys**. The app checks sessions with `getClaims()`, which then verifies tokens locally instead of calling the Auth server on every request.
8. Optional: Cloudflare Turnstile. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, and enable CAPTCHA in Supabase Auth with the secret key there.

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
- Database requests on a page run in parallel. Indexes for the hot queries are in `supabase/16_performance_indexes.sql`.
- No chart library: the charts are plain HTML and SVG. OCR is loaded only when you scan a receipt.
- The pixel pond animations draw on small canvases (scaled up without smoothing) at 30 fps, pause when off-screen, and switch off when the system asks for reduced motion.

## Scripts

`npm run dev` · `npm run build` · `npm start` · `npm run lint` · `npm test`

`npm test` runs the unit tests in `tests/` (bill splitting, settle-up, currency, billing dates, the login redirect guard and error messages) with Node's built-in test runner: no extra packages, Node 23.6 or newer.

The pixel art (water, sparkles, lily pads, sidebar dither, still pond, mouse pointers, app icon) is generated by `node scripts/pixel-art.mjs`.
