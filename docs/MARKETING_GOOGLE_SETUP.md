# Marketing: connecting Google Search Console (keyword tracking)

Written 6 Dec 2026 for Marketing stage 2b. The Hub's SEO tab tracks where PSG's websites appear in
Google for the keywords you choose, week by week, and suggests fixes. It reads this from Google
Search Console. To switch it on, PSG needs a small Google Cloud app that lets the Hub read Search
Console. The same app will be used for Google Ads in stage 2f.

Until it's connected, the SEO tab still works: you can add keywords and to-dos by hand, and the
positions show "—".

You do every step below yourself. Secrets go only into Railway Variables. Never paste them into a
chat, an email or the Hub.

The web address Google will ask for ("redirect URI"):

- `https://hub.production-solutions.group/api/marketing/connect/callback/google`

---

## 1. Check Search Console

1. Go to **search.google.com/search-console** while signed in with the Google account that looks
   after the PSG website.
2. Check the PSG website is there as a property, ideally a **Domain** property
   (`production-solutions.group`). If it isn't, add it and verify it (Search Console walks you
   through adding a DNS record).
3. Do the same for any other site you want tracked (TWS's site, later Night Run, Stagecycle).

## 2. Create the Google Cloud app

1. Go to **console.cloud.google.com**, signed in with the same Google account.
2. Top bar → project picker → **New project**. Name: `PSG Hub`. Create, then make sure it's selected.
3. **APIs & Services → Library**: search for **Google Search Console API** and press **Enable**.
4. **APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform**):
   - User type: **External**. App name: `PSG Hub`. Support email: your email. Developer contact: your
     email. Save.
   - **Data access / Scopes**: add `https://www.googleapis.com/auth/webmasters.readonly`.
   - **Audience**: press **Publish app** so it's **In production**. (In "Testing" mode Google
     disconnects the Hub every 7 days.) Google may say the app isn't verified: that's fine for PSG's
     own use. When you connect, choose **Advanced → Go to PSG Hub**.
5. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**. Name: `PSG Hub`.
   - **Authorised redirect URIs**: add the address above.
   - Create. Copy the **Client ID** and **Client secret**.
6. In **Railway** (project striking-appreciation → the Hub service → **Variables**), add:
   - `GOOGLE_CLIENT_ID` = the Client ID
   - `GOOGLE_CLIENT_SECRET` = the Client secret

   Railway redeploys the Hub by itself.

## 3. Connect in the Hub

1. **Marketing → SEO → Connect Google**. Sign in with the Google account that owns Search Console,
   and allow it to read Search Console.
2. Back in the Hub, pick which Search Console property each brand uses (PSG →
   `sc-domain:production-solutions.group`).
3. Add the keywords you want tracked for each brand (for example "theatre production management",
   "touring set storage", "scenery builders stoke").

Every Monday the Hub reads the last full week (Google's figures settle about three days late) and
updates positions, clicks and impressions, the SEO to-dos, and the Overview's "Avg Google position".
Admins can press **Update now** on the SEO tab at any time.

Optional variable: `MARKETING_SEO=off` stops the weekly read.
