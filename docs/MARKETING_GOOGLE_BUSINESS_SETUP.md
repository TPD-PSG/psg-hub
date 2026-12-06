# Marketing › Google Business Profile: setup

Stage 3b (6 Dec 2026). This adds Google updates (posts) and replies to Google reviews, on **Marketing › Email, Google & reviews**. It uses the Hub's single Google connection, the same one as SEO and Ads.

## 1. Ask Google for Business Profile API access (one time, Toby)

Google keeps this API closed until it approves the project.

1. In Google Cloud, open the project that holds `GOOGLE_CLIENT_ID`.
2. Fill in Google's **Business Profile API access request** form, from the "Prerequisites" page of the Business Profile APIs documentation. Use the project number and an email that manages PSG's Business Profiles. Approval usually takes a few days.
3. Once approved, enable these three APIs in that project (APIs & Services › Library):
   - **My Business Account Management API**
   - **My Business Business Information API**
   - **Google My Business API** (for reviews and posts)
4. Add the scope `https://www.googleapis.com/auth/business.manage` to the OAuth consent screen.

Until Google approves the project, its calls are refused and the tab shows the error. Nothing else breaks.

## 2. Connect and choose locations (an admin, in the Hub)

1. **Marketing › SEO › Connect Google.** Sign in with the Google account that manages the Business Profiles, and tick **Business Profile** when Google asks (keep Search Console and Ads ticked).
2. **Marketing › Email, Google & reviews › Find locations.**
3. On each brand's card, click **Choose its Google location**. A division on another brand's accounts (e.g. Rentals & Crew on PSG's) posts to that brand's location, so it has no card of its own.

Each brand's card then shows its Google review link, which review requests (stage 3c) will use.

## 3. How it runs

- **Reviews.** New reviews are read every hour on the live server, and the brand's approvers are told (My notifications: "A new Google review"). A reply is either written in the Hub, or drafted by the bot when someone presses **Draft with the bot** (one small Claude call). It goes on Google only when the brand's approver presses **Approve and put on Google**. A reply made directly on Google is picked up, and the review shows as replied.
- **Posts.** Choose the **Google Business Profile** channel on a post. Once its batch is approved, it goes out at its time like any other channel. Google takes up to 1,500 characters of text and one picture, and the post's link becomes a "Learn more" button.
- **Stopping it.** `MARKETING_POSTING=off` in Railway stops posts and the hourly review check.

The Hub never writes or posts reviews. It only replies, as the business.
