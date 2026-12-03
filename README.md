# SlabVault / VaultPulse

**Cross-Vault Trading Card Portfolio & Arbitrage Tracker** for sports cards and Pokémon / TCG graded slabs.
Created by **Trever Guilbeau**.

Tracks slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your safe. Shows gross value, **true net-liquidation value** after each vault's fees, an exit-vault optimizer, and **cross-platform arbitrage spreads**.

> **Zero-setup demo mode:** with no `.env.local` at all, the app runs with an in-memory store, mock PSA lookups and mock eBay quotes. Click **Load Demo Portfolio** to seed 12 slabs, 30 days of quotes and 3 watchlist alerts. That button (and the server action behind it) is disabled whenever Supabase is configured, so illustrative data can never land in a live shared database.

---

## File map

```
.env.example                         all env vars (all optional)
supabase/migrations/001_initial_schema.sql   tables, indexes, triggers, RLS, arbitrage view, fee-rule seed
supabase/seed_demo.sql               OPTIONAL demo specs/quotes — DO NOT run on production
types/database.ts                    domain + DB types
lib/services/psa-api.ts              PSA Public API (mocks only in demo/memory mode)
lib/services/ebay-api.ts             eBay Browse API, OAuth2 token cache, EPN header (mocks only in demo mode)
lib/services/ebay-match.ts           pure listing-title matcher (last-name aware)
lib/services/fee-engine.ts           calculateNetLiquidation / findOptimalExitVault (pure)
lib/services/arbitrage-scanner.ts    ranked cross-platform spreads + confidence (mirrors the SQL view)
tests/                               unit tests for fee math, arbitrage filters, title matching
lib/services/quote-sync.ts           refresh one spec, evaluate watchlist alerts
lib/services/portfolio.ts            builds every dashboard number
lib/data/*                           DataStore interface → SupabaseStore | MemoryStore, demo seed
app/actions/slabs.ts                 addSingleSlab, bulkImportSlabs, refreshCardQuotes, deleteSlab, exportPortfolioCsv (+ lookupCerts, updateSlab, loadDemoPortfolio)
app/actions/watchlist.ts             addWatch, removeWatch, setDemoTier
app/api/cron/sync-quotes/route.ts    protected batch refresh of stale card_specs
app/actions/billing.ts               createCheckoutSession (+ Payment Link fallback), createBillingPortalSession
app/api/webhooks/stripe/route.ts     Stripe → profiles.tier / stripe_customer_id sync
app/api/ebay/account-deletion/route.ts  eBay Marketplace Account Deletion endpoint (challenge + signed POST)
lib/services/account-deletion.ts     self-serve + privacy@ account deletion (also clears waitlists)
app/delete-account/page.tsx          public how-to-delete page (works signed out)
LAUNCH_PLAYBOOK.md                   landing copy, community posts, Founding Member DM script
components/dashboard/*               PortfolioOverview, AddSlabModal, SlabInventoryTable, ArbitrageFeed, SlabDetailDrawer, WatchlistPanel, UpgradeModal
components/ui/*                      shadcn-style primitives (Button, Card, Badge, Dialog, Sheet, Tabs, Tooltip, Toast)
```

---

## Step-by-step setup

### 1. Run it locally (2 minutes, no keys)

**Option 0 — one-command installer**
```bash
mkdir slabvault && cd slabvault
# put setup.sh in this folder, then:
bash setup.sh
npm run dev
```
`setup.sh` scaffolds Next.js 15, installs every package, writes every project file, and creates `.env.local` with a random `CRON_SECRET` and `EBAY_VERIFICATION_TOKEN` already filled in.

**Option A — use this project as-is**
```bash
unzip slabvault.zip && cd slabvault
npm install
npm run dev
# open http://localhost:3000 → "Load Demo Portfolio"
```

**Option B — start from create-next-app and copy files in**
```bash
npx create-next-app@latest slabvault --typescript --tailwind --app --eslint --no-src-dir --import-alias "@/*"
cd slabvault
npm install @supabase/supabase-js @supabase/ssr zod recharts lucide-react stripe clsx tailwind-merge class-variance-authority server-only
# copy app/, components/, lib/, types/, supabase/, middleware.ts, vercel.json, .env.example,
# next.config.ts, tsconfig.json and app/globals.css over the generated files
npm run dev
```

Demo mode tips:
- PSA certs `91827301`–`91827312` map to the demo cards. Any other 6–10 digit number returns a deterministic mock card.
- The **plan badge / Upgrade** button switches Free / Pro / Flipper instantly so you can test every gate.
- Data persists to `.data/memory-store.json` locally (memory-only on Vercel).

### 2. Supabase (real accounts + Postgres)
1. Create a project at **https://supabase.com/dashboard**.
2. **SQL Editor → New query** → paste `supabase/migrations/001_initial_schema.sql` → **Run**, then run `002_phase3_extension_and_sync.sql`. (Or `npx supabase link` then `npx supabase db push`.) Do **not** run `supabase/seed_demo.sql` on a live project — it inserts illustrative prices into the shared quote table.
3. **Project Settings → API**: copy the URL, the `anon` key and the `service_role` key into `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   ```
4. **Authentication → URL Configuration**: add `http://localhost:3000/auth/callback` and your production `https://YOUR-APP.vercel.app/auth/callback` as redirect URLs.
5. Restart `npm run dev`. You'll get a sign-in page (magic link or password). Password sign-in includes a Forgot password link: the app emails a single-use link that expires in 60 minutes and lands on `/reset-password`. The same success message is shown whether or not the email is registered. Add `https://YOUR-APP.vercel.app/auth/callback` (already required above) as the redirect URL; reset links use that path.

All three Supabase vars must be set. Otherwise the app stays in demo mode. Once Supabase is configured, PSA and eBay lookups **fail closed** if their API keys are missing — they will not silently write mock prices into your live database.

### 3. PSA Public API token (free, 100 calls/day)
1. Sign in at **https://www.psacard.com/publicapi** (a free PSA collector account works).
2. Open the API documentation / "Get Access Token" page and copy your bearer token.
3. Set `PSA_API_KEY=...` in `.env.local`. Each cert lookup costs 1 call, plus 1 more for slab images (`PSA_FETCH_IMAGES=false` turns images off).
4. Quota savers that are already built in: a lookup preview is cached in-process, a cert another user already imported costs **0** calls, and bulk import stops cleanly when the daily budget runs out.
5. The PSA free tier returns population fields as `null`. Fill `card_specs.pop_count` / `pop_higher` by hand or from an aggregator.

### 4. eBay Developer keys (Browse API)
1. Join at **https://developer.ebay.com** → **Application Keys** → create a **Production** keyset.
2. Copy **App ID (Client ID)** → `EBAY_CLIENT_ID` and **Cert ID (Client Secret)** → `EBAY_CLIENT_SECRET`.
3. **Account deletion endpoint (required for Production keys).** Deploy first (step 6), then in the developer portal go to **Alerts & Notifications** → Marketplace Account Deletion:
   - Endpoint: `https://YOUR-APP.vercel.app/api/ebay/account-deletion`. Must match `EBAY_DELETION_ENDPOINT_URL` **exactly**.
   - Verification token: the value of `EBAY_VERIFICATION_TOKEN` (setup.sh generates one).
   - Click **Send Test Notification**. eBay calls `GET ?challenge_code=…`, and the route answers with `sha256(challengeCode + token + endpoint)`. Real notifications arrive as signed POSTs, and the route verifies the `x-ebay-signature` using eBay's public key.
   - Check it yourself: `curl "https://YOUR-APP.vercel.app/api/ebay/account-deletion?challenge_code=test"` should return `{"challengeResponse":"…"}`.
4. Optional EPN affiliate tracking: get a Campaign ID at **https://partnernetwork.ebay.com** and set `EPN_CAMPAIGN_ID` (and `EPN_REFERENCE_ID`).
5. Note: the Browse API only returns **active** listings. `ebay_median_comp` is therefore the median *active ask* of matching graded listings. If you have Marketplace Insights or another sold-comps source, plug it into `syncSpecQuotes()` in `lib/services/quote-sync.ts`.
6. Courtyard, PSA Vault and Fanatics have no public quote APIs. Their quotes are simulated in demo mode. In production, insert `courtyard_buyback` / `psa_offer` / `fanatics_comp` rows into `market_quotes` from whatever feed you have.

### 5. Stripe billing
1. In **https://dashboard.stripe.com/products**, create **Collector Pro** ($14.99/month recurring) and **Flipper** ($49/month recurring). Copy each `price_…` ID into `STRIPE_PRICE_PRO` / `STRIPE_PRICE_FLIPPER`.
2. **Developers → API keys** → secret key → `STRIPE_SECRET_KEY`.
3. **Developers → Webhooks → Add endpoint** `https://YOUR-APP.vercel.app/api/webhooks/stripe`, with the events `checkout.session.completed`, `customer.subscription.updated` and `customer.subscription.deleted`. Copy the signing secret → `STRIPE_WEBHOOK_SECRET`.
4. **Settings → Billing → Customer portal** → activate it. This powers "Manage billing" and downgrades.
5. *Optional Payment Link fallback:* create a Payment Link per price and put the URLs in `STRIPE_PAYMENT_LINK_PRO` / `_FLIPPER`. The app appends `client_reference_id` so the webhook still knows which user paid.
6. Local testing: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`, then pay with card `4242 4242 4242 4242`.
7. Founding Member Pass: the first 25 subscribers keep their price automatically, because Stripe never changes the price on existing subscriptions. When you raise prices later, create *new* Price IDs and leave the old ones alone.

### 6. Deploy to Vercel
```bash
npm i -g vercel
vercel            # link + first preview deploy
# add every var from .env.local in Vercel → Project → Settings → Environment Variables
# set CRON_SECRET to a long random string and NEXT_PUBLIC_APP_URL to your production URL
vercel --prod
```
`vercel.json` schedules `/api/cron/sync-quotes` daily at `0 6 * * *` (06:00 UTC) so it works on the Vercel Hobby plan. Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. On **Vercel Pro**, you can switch the schedule to `0 */6 * * *` for a refresh every six hours (or use the `pg_cron` block at the bottom of the migration).

Manual test of the cron:
```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-APP.vercel.app/api/cron/sync-quotes
```

---


## Account deletion

Self-serve: a signed-in user can open Settings → Delete my account. That cancels any Stripe subscription, deletes their rows (slabs, watchlist, snapshots, extension tokens, profile, login) and any **Play tester** (`play_testers_waitlist`) or **Grade Check** (`grade_check_waitlist`) waitlist rows matching their email.

Manual `privacy@` requests (the public page at `/delete-account` tells people to email privacy@getslabvault.com from the account address with the subject "Delete my account") should do the same work, including those waitlist rows. There is no separate admin helper; use the same deletions in `lib/services/account-deletion.ts` (via `deleteWaitlistRowsForAccount` for the waitlists). Shared catalog rows are kept. Vercel runtime logs (which can include an IP) expire after 1 hour on the current Hobby plan, Supabase API/edge logs that include an IP expire after 1 day and auth audit logs after 24 hours, the IP on a login session is removed when the session ends or the account is deleted, crash reports follow Sentry's schedule, deal clicks stay only as anonymous counts, and Stripe keeps its own legally required payment records.

## Phase 3 features

### Upgrading an existing database
This tree already includes the Phase 3 extension APIs, tokens, and email alerts. On a database that only ran `001_initial_schema.sql`, run **`supabase/migrations/002_phase3_extension_and_sync.sql`** in the Supabase SQL Editor. It adds extension tokens and the cron locks. Without it, the cron route and extension tokens fail in Supabase mode.

### Chrome extension (`chrome-extension/`)
1. In SlabVault, click **Extension → Create token** and copy the `sv_…` token. It's shown once, and only a SHA-256 hash is stored.
2. Go to `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → select the `chrome-extension` folder.
3. Click the toolbar icon, paste your App URL (e.g. `https://slabvault.vercel.app`) and the token → **Save & test**.
   - The popup asks Chrome for permission to your App URL once (optional host permission). That keeps the install footprint limited to psacard.com and ebay.com, which Chrome Web Store review expects.
4. On `psacard.com/cert/<number>`: a floating badge lets you pick a vault and cost basis, then **+ Import to SlabVault**. It shows market value, net payout in that vault, P&L, best exit and arbitrage status.
5. On `ebay.com/itm/…`: the **Check SlabVault Net Payout & Arbitrage** pill appears under Buy It Now. It reads the grader, cert number, price and shipping from the listing (all editable) and returns the fee-adjusted resale payouts and the spread for buying *that* listing.
   - Only PSA certs can be verified automatically. BGS, SGC and CGC listings show a clear "not supported yet" message.
   - eBay changes its page markup now and then. If the cert number isn't detected, type it into the field.

API used by the extension (Bearer token, CORS-enabled, 30 requests/min per token):
- `GET  /api/extension/import`: connection test (email, plan, slab count)
- `POST /api/extension/import` `{ certNumber, vaultLocation, costBasis?, sourceUrl? }`: imports and returns net take-home + arbitrage status (402 when a plan limit is hit)
- `POST /api/extension/check` `{ certNumber, grader, listingPrice, shippingCost? }`: checks a listing without importing it

To publish on the Chrome Web Store: zip the `chrome-extension` folder, pay the one-time developer fee, and submit. `host_permissions` already only includes psacard.com and ebay.com; the app origin is requested at runtime via `optional_host_permissions`.

### Price-sync cron
- `vercel.json` runs `/api/cron/sync-quotes` at `0 6 * * *` (06:00 UTC) so it works on Vercel Hobby. On Vercel Pro you can switch this to `0 */6 * * *` for a refresh every six hours.
- The route requires `Authorization: Bearer $CRON_SECRET` and returns 401 otherwise, even locally.
- Each run takes a job lock, so an overlapping run gets 409. It then claims at most 25 stale `card_specs` (oldest `last_synced_at` first, never-synced first) by setting `sync_in_progress`. A crashed run's claims expire after 5 minutes.
- It writes fresh `market_quotes`, updates `last_synced_at`, fires watchlist alerts (ask ≤ target, or `net_spread > min_arbitrage_spread`), and logs one JSON line: `{ processed, updated, alertsTriggered, durationMs, … }`.

### Public fee calculator (`/calculator`)
- Zero-login and indexable. It has full metadata, a canonical URL, Open Graph, JSON-LD `WebApplication` + `FAQPage`, `/sitemap.xml` and `/robots.txt`.
- The fee table and FAQ are server-rendered from `vault_fee_rules`, so editing fees in SQL updates the page within an hour (ISR).
- Results are shareable: `/calculator?price=1450&from=psa_vault&cost=900&cat=tcg`.
- Set `NEXT_PUBLIC_APP_URL` to your real domain so the canonical URL and sitemap are correct, then submit `https://YOUR-DOMAIN/sitemap.xml` in Google Search Console.

## Email alerts (Resend)

When a watchlist alert fires, from the price-sync job or a manual price refresh, each affected user gets **one email per run** listing all of their triggered cards. Each card shows the lowest Buy-It-Now, the best exit after fees, and the net spread. These are the same fee-adjusted numbers the dashboard shows.

Setup:
1. Create an account at **https://resend.com** → **Domains** → add a domain you own and add the DNS records it shows (SPF/DKIM). Mail can only be sent from a verified domain.
2. **API Keys** → create a key with "Sending access".
3. Set these in `.env.local` and in Vercel:
   ```
   RESEND_API_KEY=re_...
   ALERT_FROM_EMAIL=SlabVault <alerts@your-verified-domain.com>
   ALERT_REPLY_TO=you@your-domain.com      # optional
   ```
4. Redeploy. The cron summary now includes `emailsSent / emailsSkipped / emailsFailed`.

Safeguards: a 6-hour cooldown per alert (`last_triggered_at`), a Resend idempotency key per run (retries can't double-send), HTML-escaped card titles, and https-only links. Without the keys, alerts are logged and not emailed, and demo mode is unaffected.

## How the numbers work

- **Market value** = the latest quote, checked in this order: eBay median → Fanatics comp → Courtyard buyback → PSA offer → lowest BIN. Falls back to cost basis.
- **If you sold today (net take-home)** = gross − gross × fee% (fee% depends on the vault's price bracket) − flat fee − shipping deduction. Rules live in `vault_fee_rules`, so you can edit fees in SQL with no deploy.
- **Exit optimizer** compares net payout in every vault minus transfer costs (the vault's withdrawal cost + $12 insured ship-in; for PSA Vault that is its published insured-shipping table by the slab's value plus a $4.99 early-withdrawal fee, with the after-90-days amount shown as a note). It recommends a move only when the gain is at least $5 and at least 0.5%.
- **Arbitrage** = best *cross-platform* net exit − (lowest BIN + shipping). Same-venue eBay median-ask is never treated as an exit (that would just be the bid–ask of active listings). Exits into Courtyard, PSA or Fanatics subtract $12 inbound shipping. A spread qualifies for the feed when it's over **$15** and ROI is over **12%**. Confidence is **HIGH** when an instant buyback beats the ask and **MEDIUM** when comps do.
- **Unrealized P&L** is measured on *net* value (after current-vault fees), not gross.

Fee schedules change. Check them against each platform's current seller terms before relying on them. Nothing here is financial advice.
