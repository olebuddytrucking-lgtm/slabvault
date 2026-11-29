# SlabVault Beta Launch Playbook

Goal for the first 30 days: **25 Founding Members** on a paid plan, plus a few dozen free users who give feedback.

Before posting anything:
- [ ] Production deploy is live, and sign-up, demo load and checkout all work on your phone.
- [ ] Stripe is in **live mode** (not test) and a $14.99 Collector Pro and a $49 Flipper / Dealer price exist.
- [ ] Every fee in `vault_fee_rules` has been checked against each platform's **current** seller terms. Collectors will check your math. One wrong fee costs you credibility.
- [ ] You've recorded a 30–45 second screen capture: paste a cert → see the net payout by vault → open the Arbitrage tab.
- [ ] You've read each community's self-promotion rules. Many subs only allow promo in a weekly thread or with mod approval. Message the mods first, because a removed post is worse than a late one.

---

## 1. Landing page hero

**Headline**
> Know what your slabs are *actually* worth, in every vault.

**Subheadline**
> SlabVault tracks your graded sports cards and Pokémon slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your own safe. It shows what you'd really take home after each platform's fees, and flags Buy-It-Now listings priced below what you could sell them for.

**Primary CTA:** `Try the live demo (no sign-up)` · **Secondary CTA:** `Claim a Founding Member Pass`

**Three pillars**

1. **One portfolio, every vault.**
   Paste a PSA cert and SlabVault pulls the card details and slab images. PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your safe roll up into one net-worth number, split by vault and by Sports vs. TCG.

2. **True net liquidation, not just comps.**
   A $1,450 comp isn't $1,450 in your pocket. SlabVault applies each vault's seller fee tiers, flat fees, shipping and withdrawal costs. It shows your net payout where the slab sits today, and whether moving it to another platform would pay you more after transfer costs.

3. **Arbitrage alerts that do the fee math for you.**
   The scanner compares the cheapest eBay Buy-It-Now (with shipping) against instant buyback offers and recent comps, after every fee. When the spread clears $15 and 12% ROI, it shows up in your feed, and Flipper members can set alerts on any card.

**Trust line under the hero**
> Built by a collector. Fees are shown line by line so you can check every number. Not financial advice.

**FAQ starters**
- *Where do prices come from?* Live eBay Buy-It-Now listings via eBay's official API, plus buyback and comp data where it's available. Each number shows its source.
- *Do you hold my cards or log into my vault accounts?* No. You add cert numbers, and SlabVault never touches your accounts.
- *What does Founding Member mean?* The first 25 paid members keep their launch price for as long as they stay subscribed.

---

## 2. Community posts

### A. Pokémon / TCG: r/PokeInvesting, TCG Discords

**Title:** I built a free tracker that shows what your PSA slabs net after Courtyard / PSA Vault / eBay fees, and flags BIN listings priced under instant buyback

> Like a lot of you, my slabs are split between Courtyard, PSA Vault and a box at home, and I never knew what the whole collection was actually *worth to me* after fees. Comps say one thing, and what lands in your account is another.
>
> So I built **SlabVault**:
> - Paste PSA cert numbers and it pulls the card details and slab images automatically
> - Shows gross value **and** net payout after each vault's seller and shipping fees
> - Tells you when moving a slab to another platform would pay more, *after* transfer costs
> - Scans for Buy-It-Now listings priced below an instant buyback or recent comps (after fees), e.g. a 151 Charizard ex SIR PSA 10 listed under what Courtyard would pay you for it
>
> There's a one-click demo portfolio (Umbreon VMAX alt art, Prismatic Umbreon ex, 151 Charizard ex and more), so you can poke around without signing up: **[link]**
>
> Free tier covers 25 slabs. I'm looking for feedback from people who actually use these vaults. What fees or edge cases am I missing? Every fee is shown line by line, so if something's off, tell me and I'll fix it.

**Short Discord version**
> Built a tool for slab collectors: paste PSA certs → see net payout after Courtyard / PSA Vault / eBay fees, plus alerts when a BIN is listed under instant buyback. Demo needs no sign-up: [link]. Would love feedback on the fee math 🙏

### B. Sports cards: r/basketballcards, r/footballcards, X / Twitter

**Reddit title:** Your comps are lying to you (a little). I built a tracker that shows net payout after vault fees, not just eBay comps.

> Quick example using the default fee schedule in the app (always double-check current fees):
> A **$1,450** Wemby Prizm Silver PSA 10 nets about **$1,363** sold inside PSA Vault, but only about **$1,243** if it's in your safe and you sell it on eBay yourself after fees and insured shipping. That's a $120 gap on one card, and it adds up across a collection.
>
> **SlabVault** does that math for your whole collection:
> - PSA cert lookup, with cards across PSA Vault, eBay Vault, Fanatics Collect, Courtyard and your safe in one view
> - Net-liquidation value and P&L **after fees**, per slab and in total
> - Recommends where to sell each slab for the best net
> - Flags Buy-It-Now listings priced below recent comps (after fees) for flippers
> - CSV export of cost basis and holding period for tax time
>
> Free for up to 25 slabs. Demo portfolio (Wemby, Mahomes, Ohtani, Luka, Trout + Pokémon) loads in one click: **[link]**
> Feedback welcome, especially on the fee tiers for each platform.

**X / Twitter thread**
> 1/ Your slab's comp isn't what you take home. I built SlabVault to show the real number, after vault fees, in every vault you use. 🧵
>
> 2/ Same $1,450 PSA 10:
> • sold in PSA Vault ≈ $1,363
> • shipped from your safe via eBay ≈ $1,243
> Same card, $120 apart. (Default fee schedule, so check your own.)
>
> 3/ Paste PSA certs → it pulls the card details and slab images, then shows gross value, net payout, P&L, and whether moving the slab would pay more after transfer costs.
>
> 4/ For flippers: it scans eBay Buy-It-Now against instant buybacks and comps, after fees, and alerts when the spread clears $15 and 12% ROI.
>
> 5/ Free for 25 slabs. One-click demo, no sign-up: [link]. First 25 paid members get a Founding Member Pass (launch price locked while subscribed).

### C. Direct DM script: first 25 Founding Members

Send these one at a time, personalized, to people you've actually seen buying and selling (active flippers, vault users, people who post sales). Don't mass-paste. Keep it to ~20 people, and follow up once at most.

**Opener**
> Hey [name], I've seen your [specific sale / pickup / post] and figured you'd have a strong opinion on this. I built a tool that tracks slabs across PSA Vault, Courtyard, eBay Vault and Fanatics, shows net payout after each platform's fees, and flags BIN listings priced below buyback or comps after fees.
>
> I'm looking for 25 serious flippers as Founding Members. It's $14.99/mo for Collector Pro, locked at that price for as long as you stay subscribed, plus a direct line to me for features. No pressure. Even 10 minutes in the demo and blunt feedback would be huge: [link]

**If they reply with interest**
> Appreciate it! Here's the upgrade link: [checkout link]. If anything in the fee math looks off for how *you* sell, send me a screenshot and I'll fix it, usually within a day. What vault do you use most right now?

**One follow-up (5–7 days later, only if no reply)**
> No worries if it's not your thing. Just wanted to say I shipped [specific improvement] since my last message. The demo's still open if you want to look: [link]

**Track it:** keep a simple sheet with name, platform, date sent, replied, tried demo, converted and feedback.

---

## 3. First-month rhythm

| Week | Focus |
|---|---|
| 1 | Mod approvals, 20 DMs, first community post, fix everything new users trip on |
| 2 | Second community post (the other category), post a short "what I fixed from your feedback" update |
| 3 | Ask Founding Members what one feature would make them refer a friend, then build it |
| 4 | Short write-up of what you learned, with real numbers only. Decide on the next channel (YouTube card breakers, card shows, Discord partnerships) |

**Numbers to watch:** demo loads → sign-ups → slabs added per user → upgrade clicks → paid conversions. If people load the demo but don't sign up, fix the landing copy. If they sign up but don't add slabs, fix onboarding.

**Ground rules:** never invent testimonials, user counts or results. Show fee math openly. Say plainly that prices are informational and not financial advice.
