# Marketing ads: Google Ads, Sage and Shopify setup

The **Marketing › Ads** tab works before any of this is set up: ads can be drafted and approved. The steps below connect it to Google Ads and Shopify.

## 1. Google Ads

**What the Hub does once connected**
- It reads each brand's spend and results every hour.
- It makes approved ads in Google Ads.
- It pauses a brand's campaigns when the month's cap is reached, and switches them back on next month or when the cap is raised.
- It pauses an ad that costs more per click than its highest cost per click for 7 days running.
- The brand's approvers are told whenever something is paused.

**Steps**

1. **Developer token.** Sign in to Google Ads with the PSG manager account (or the brand's own account), then open **Tools › API Center**.
   - Apply for a developer token. Basic access is enough; Google can take a few days to approve it.
   - In Railway's **Variables** tab, add `GOOGLE_ADS_DEVELOPER_TOKEN`.
2. **Manager account (only if your Ads accounts sit under one).** Add `GOOGLE_ADS_LOGIN_CUSTOMER_ID` with the manager account's 10-digit number.
3. **Google sign-in.** This is the same Google connection as Search Console (see MARKETING_GOOGLE_SETUP.md).
   - In the Google Cloud project, enable the **Google Ads API**.
   - In the Hub, an admin presses **Connect Google** on the SEO tab again and ticks **Google Ads** when Google asks.
   - The person connecting must be able to use the brands' Google Ads accounts.
4. **Each brand's settings.** On the Ads tab, open **Google Ads settings** on each brand card and enter:
   - its Google Ads account number (`123-456-7890`);
   - the supplier Google's invoices are filed under in the Hub;
   - how Google bills: a monthly invoice for the month before, or card receipts.
5. **Caps.** Set each brand's monthly cap on **Brands, budgets & approvers**.

`GOOGLE_ADS_API_VERSION` defaults to `v26`. Google retires each version after about a year. When the Ads tab starts showing version errors, set this variable to the newer version.

## 2. Matching Sage

Google's invoices come into the Hub like any supplier invoice: through the invoice inbox, then approval, then the Sage export.

- For each of the last three months, the Ads tab compares Google's spend with the net total of that supplier's invoices for the month.
- **Monthly invoicing:** an invoice dated in early December counts for November.
- **Card receipts:** each receipt counts for the month it is dated in.
- A difference over £1 (or 1%) shows as **"Gap: check with Finance"**. This only appears once the month's invoices should all be in: the 15th of the next month for monthly invoicing, or the 3rd for receipts.
- **Several brands on one supplier:** each invoice must show the brand's Google Ads account number.

## 3. Shopify (online sales)

The Hub reads orders daily and traces each one to a Hub ad, post or campaign by the tracking tags on the visit. Hub ads tag their links automatically (`utm_campaign=hub-ad-12`).

1. In Shopify's **Dev Dashboard**, create an app in the same organisation as the shop.
   - Give it the `read_orders` access.
   - Install it on the shop.
2. In Railway Variables, add `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET` from the app's settings.
   - The Hub uses these to get a fresh 24-hour token itself, so no token is typed into the Hub.
3. On the Ads tab, put the shop's address (`your-shop.myshopify.com`) in the brand's **Google Ads settings**.

The first read covers the last 60 days. After that, each read covers the last 7 days. `SHOPIFY_API_VERSION` defaults to `2026-10`.
