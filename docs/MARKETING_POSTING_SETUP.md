# Marketing: switching on direct posting (LinkedIn, Facebook, Instagram)

Written 6 Dec 2026 for Marketing stage 1e. The Hub can now post approved marketing posts straight to
LinkedIn, Facebook and Instagram. To switch it on, PSG needs a developer app with LinkedIn and one with
Meta (Facebook + Instagram). Both platforms review these apps, and LinkedIn is usually the slowest
(often 2–6 weeks), so start both now.

Until a channel is connected, nothing changes: approved posts for it wait in the Hub with "Waiting for
this channel to be connected", and SocialPilot carries on as now.

You do every step below yourself. Secrets go only into Railway Variables. Never paste them into a
chat, an email or the Hub.

The two web addresses the platforms will ask for ("redirect URLs"):

- LinkedIn: `https://hub.production-solutions.group/api/marketing/connect/callback/linkedin`
- Meta: `https://hub.production-solutions.group/api/marketing/connect/callback/meta`

---

## 1. LinkedIn (posting as the PSG company page)

You need to be an admin of the PSG LinkedIn page (company ID 105539420).

1. Go to **linkedin.com/developers** and choose **Create app**.
   - App name: `PSG Hub`
   - LinkedIn Page: pick **Production Solutions Group**
   - Privacy policy URL: PSG's privacy page on production-solutions.group
   - App logo: the PSG logo
   - Tick the legal agreement and press **Create app**.
2. On the app's **Settings** tab, press **Verify** next to the company page. LinkedIn gives you a link.
   Open it while signed in as a page admin and approve it.
3. On the **Products** tab, request **Community Management API**. This is the product that lets an app
   post as a company page. LinkedIn only allows it on an app with no other products, so don't add any
   others to this app. Fill in the access form (use: "Our internal staff system schedules our own
   company page posts after a person approves them"). LinkedIn reviews it.
4. On the **Auth** tab:
   - Under **Authorized redirect URLs for your app**, add the LinkedIn address above.
   - Copy the **Client ID**, and the **Primary Client Secret** (press the eye icon to show it).
5. In **Railway** (project striking-appreciation → the Hub service → **Variables**), add:
   - `LINKEDIN_CLIENT_ID` = the Client ID
   - `LINKEDIN_CLIENT_SECRET` = the Primary Client Secret

   Railway redeploys the Hub by itself.
6. Once LinkedIn has approved the Community Management API, open the Hub: **Marketing → Brands,
   budgets & approvers → PSG → LinkedIn → Connect**. Sign in to LinkedIn and allow it. You're sent back
   to the Hub, and LinkedIn shows as **Connected**.

LinkedIn connections last 60 days. If LinkedIn gives the Hub a refresh token, the Hub renews the
connection by itself. If not, the brand card warns you 14 days before it runs out; press Connect again.

## 2. Meta (Facebook Page + Instagram)

You need to be an admin of the PSG Facebook Page and of PSG's Meta Business portfolio (Business Suite).

1. Check that Instagram **@prodsolgroup** is a professional (Business) account and is linked to the
   PSG Facebook Page. Instagram app → Settings → Account type and tools; then in Meta Business Suite,
   Settings → Instagram accounts. The Hub posts to Instagram through the Facebook Page it's linked to.
2. Go to **developers.facebook.com → My Apps → Create app**.
   - Name: `PSG Hub`, contact email: your PSG email.
   - Use case: choose the one for **managing a Page** (posting and managing Page content). If it asks
     for an app type, choose **Business**.
   - Business portfolio: pick PSG's.
3. In the app, add these products if they aren't already there:
   - **Facebook Login for Business**
   - **Instagram** (the Instagram Graph API, "API setup with Facebook login")
4. **Facebook Login for Business → Settings → Valid OAuth Redirect URIs**: add the Meta address above,
   and save.
5. **App settings → Basic**: fill in the privacy policy URL, app icon and category. Copy the **App ID**
   and the **App Secret** (press Show).
6. In **Railway** (the Hub service → **Variables**), add:
   - `META_APP_ID` = the App ID
   - `META_APP_SECRET` = the App Secret
7. You can connect and test straight away while the app is in **Development** mode, because you're an
   admin of the app. To use it properly:
   - complete **Business verification** for PSG (Business Settings → Security centre; it asks for
     company documents), and
   - submit **App Review** for these permissions: `pages_show_list`, `pages_read_engagement`,
     `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `business_management`.

   Meta asks for a short screen recording of the Hub using each permission. Record yourself pressing
   Connect, approving a batch, and a post appearing on the Page.
8. Once approved, switch the app to **Live**. In the Hub: **Marketing → Brands, budgets & approvers →
   PSG → Facebook → Connect**. One sign-in connects both Facebook and Instagram. Page connections don't
   run out.

If your login manages several Facebook Pages or LinkedIn pages, the Hub asks you to put the right
page's **Account ID** on the channel first (the number in the page's web address), then Connect again.

## 3. How it works once connected

- Only posts in an **approved** batch are ever sent. The Hub checks every five minutes and sends each
  post at its set time.
- PSG Rentals & Crew posts on PSG's accounts, so connecting PSG covers Rentals too. TWS will have its
  own accounts once they're created; connect them on The Workshop Stoke brand.
- If a post fails, the Hub tries once more five minutes later. After that it's marked **Failed** on the
  Overview with the platform's reason, and nothing more happens until someone edits it and it's
  approved again.
- Blog, Google Business Profile and email posts aren't sent from the Hub yet (phases 2 and 3). Post
  those by hand.
- Everything sent or failed is on each post's history, with who approved it.
- Keep SocialPilot running until direct posting has worked cleanly for a month (build pack), then
  cancel it.

Optional variables, only if a platform says the Hub's API version is too old:

- `LINKEDIN_API_VERSION` (e.g. `202609`)
- `META_GRAPH_VERSION` (e.g. `v24.0`)
- `MARKETING_POSTING=off` stops the five-minute posting check entirely.
