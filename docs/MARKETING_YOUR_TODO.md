# Marketing: your setup checklist

Toby's steps to switch the Marketing module on. Written 6 Dec 2026.

When this was written, the live server had none of the marketing settings below. Only Claude and the Hub's Microsoft mail were set.

**Rules**
- Secrets go only into Railway: project **psg-hub** › the Hub service › **Variables**. Railway redeploys the Hub by itself after each change.
- Never paste a secret into a chat, an email or the Hub.
- The detailed how-to for each step is in the doc named beside it, in `docs/`.

---

## 1. Start the slow approvals today

The platforms review these, and some take weeks, so start them first.

- [ ] **LinkedIn app** (often 2–6 weeks). See MARKETING_POSTING_SETUP.md §1.
  - Create the "PSG Hub" app on linkedin.com/developers and verify it with the PSG company page.
  - Request **Community Management API**. Add no other products to this app.
  - Redirect URL: `https://hub.production-solutions.group/api/marketing/connect/callback/linkedin`
- [ ] **Meta app** (Facebook and Instagram). See MARKETING_POSTING_SETUP.md §2.
  - Check that Instagram @prodsolgroup is a Business account linked to the PSG Facebook Page.
  - Create the "PSG Hub" app (Business type) and add Facebook Login for Business and Instagram.
  - Redirect URL: `https://hub.production-solutions.group/api/marketing/connect/callback/meta`
  - Start **Business verification** and **App Review** for these permissions: pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish, business_management.
- [ ] **Google Cloud project "PSG Hub"**. See MARKETING_GOOGLE_SETUP.md §2.
  - Enable the Google Search Console API and the Google Ads API.
  - On the consent screen, choose External and press **Publish app**, so it's In production.
  - Create a Web OAuth client. Redirect URI: `https://hub.production-solutions.group/api/marketing/connect/callback/google`
- [ ] **Google Business Profile API access form** (a few days). See MARKETING_GOOGLE_BUSINESS_SETUP.md §1.
  - Send it from the same Google Cloud project.
  - Once approved, enable My Business Account Management, My Business Business Information and Google My Business.
  - Add the scope `business.manage`.
- [ ] **Google Ads developer token** (a few days). See MARKETING_ADS_SETUP.md §1.
  - In Google Ads, go to Tools › API Center and apply for Basic access.

## 2. Railway variables

Add each one as soon as you have it.

| Variable | What to put | Unlocks |
|---|---|---|
| `MARKETING_NEWSLETTER_FROM` | A real Microsoft 365 mailbox, e.g. `news@production-solutions.group`. Let the Hub's mail app send as it, the same way it sends as the Hub's usual sender. | Newsletters, review requests, press releases |
| `MARKETING_APPS_NEWSLETTER_FROM` | `news@production-solutions.app`: make it a shared mailbox in Microsoft 365, let the Hub's mail app send as it, and check SPF, DKIM and DMARC for production-solutions.app. | App newsletters on the PSG mailing list |
| `MAILING_LIST_TOKEN_STAGE_DOOR` (and `_STAGECYCLE`, `_X_OVER`, `_STAGESTRUCK`; none for Night Run) | One 64-character password per app from 1Password; the same value goes in that app as `PSG_HUB_MAILING_LIST_TOKEN`. See docs/MAILING_LIST_FEED.md. | That app sending people to the PSG mailing list |
| `MARKETING_ENQUIRIES_MAILBOX` | e.g. `enquiries@production-solutions.group`. The Hub's Microsoft 365 access must cover it, as it does the invoice mailboxes. | Enquiry emails becoming leads |
| `MARKETING_ENQUIRIES_BRAND` | Optional: the brand number those leads belong to | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From the Google Cloud OAuth client | SEO, Google Ads, Business Profile |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | From the LinkedIn app's Auth tab | LinkedIn posting |
| `META_APP_ID`, `META_APP_SECRET` | From the Meta app's Basic settings | Facebook and Instagram posting |
| `GOOGLE_ADS_DEVELOPER_TOKEN` | From the Ads API Center | Google Ads |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID` | Only if the Ads accounts sit under a manager account: its 10-digit number | |
| `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` | From a Shopify Dev Dashboard app with `read_orders`, installed on the shop (MARKETING_ADS_SETUP.md §3) | Online sales traced to ads and posts |

## 3. In the Hub, once the variables are in

Connections (admin):
- [ ] **Marketing › Brands, budgets & approvers › PSG › LinkedIn › Connect** (after LinkedIn approves the app).
- [ ] **Marketing › Brands, budgets & approvers › PSG › Facebook › Connect**. One sign-in connects Facebook and Instagram. You can test while the Meta app is in Development mode; switch the app to Live once it's approved.
  - Connecting these starts SocialPilot's clean month.
- [ ] **Marketing › SEO › Connect Google**. Tick Search Console, Google Ads and Business Profile.
  - Then pick each brand's Search Console property and add its keywords.
- [ ] **Marketing › Email, Google & reviews › Find locations**, then choose each brand's Google location.
- [ ] **Review link** for each brand on the same tab: from Business Profile › Ask for reviews (`https://g.page/r/…`).
  - This step can be done now, without Google approval.

Brand settings:
- [ ] **Ads tab › Google Ads settings** on each brand card: the account number, the supplier Google's invoices are filed under, and how Google bills.
- [ ] **Monthly ad cap** for each brand on Brands, budgets & approvers.
- [ ] **Report recipients** on Brands, budgets & approvers › Reports. They get the weekly summary, the monthly report and the competitor watch.

Lists:
- [ ] **Competitors to watch:** Marketing › Competitors, PR & bids › + Add a competitor. Can be done now.
- [ ] **Media list:** + Add a journalist, each with a note of why they'd want our news. Can be done now.

## 4. On the websites

- [ ] **Newsletter sign-up form.** Copy it from the bottom of Marketing › Email, Google & reviews onto each brand's site (MARKETING_EMAIL_SETUP.md §3).
- [ ] **Enquiry form.** Point the website's enquiry form at `https://hub.production-solutions.group/api/marketing/enquiry` (MARKETING_LEADS_SETUP.md §1).
- [ ] **Search Console.** Check each site is a verified property in Search Console, ideally a Domain property.

## 5. Later

- [ ] **TWS social accounts.** Create them, then connect them on The Workshop Stoke brand. TWS drafts wait until then.
- [ ] **Night Run, Stagecycle and x-over.**
  - These are now brands, with LinkedIn and Instagram channels that aren't connected yet.
  - Check each one's voice and guidance on Brands, budgets & approvers, and change its channels to the accounts it really has.
  - Once its accounts exist, connect them there. If its LinkedIn is a page under the same LinkedIn login, set the page first.
  - Until then, the bot only drafts for these brands from briefs written for them.
- [ ] **SocialPilot.** When Marketing › Overview says every account has had its clean month (and you get a notification):
  - cancel the subscription in SocialPilot's billing page;
  - then press **SocialPilot is cancelled** on the Overview.
