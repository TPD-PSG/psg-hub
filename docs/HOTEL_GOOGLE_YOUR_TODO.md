# Add a hotel from Google: your to-do

The map pin + button (crew booking Accommodation and the Hotels page) finds hotels on Google Maps.
Until step 3 is done it says "Finding hotels on Google isn't switched on yet" and people add hotels by hand.

## 1. ✅ Done 8 Dec: A Google Cloud project with billing

Project "My Maps Project", linked to "My Billing Account" (Google free trial: no charge unless upgraded to a paid account).


1. Go to console.cloud.google.com and sign in with the PSG Google account you use for Google Ads or Business Profile.
2. Pick an existing project or make one called **PSG Hub**.
3. Billing must be switched on for the project (Google gives a free allowance each month; a hotel search
   costs a fraction of a penny and only the one you pick fetches its phone and website).

## 2. ✅ Done 8 Dec: Places API (New) on, key made

Key "PSG Hub hotel search" in APIs & Services › Credentials, limited to Places API (New) only. No daily cap set.


1. APIs & Services › Library › search **Places API (New)** › **Enable**.
2. APIs & Services › Credentials › **Create credentials › API key**.
3. Edit the key: under **API restrictions** choose **Restrict key** and tick only **Places API (New)**. Save.
   (Leave application restrictions as None: the Hub calls Google from its server.)
4. Optional: APIs & Services › Places API (New) › Quotas: set a daily cap, e.g. 500 requests a day.

## 3. Put the key in Railway

Railway › the Hub's web service › **Variables** › **New Variable**:

- Name: `GOOGLE_PLACES_API_KEY`
- Value: the key from step 2

Railway redeploys on its own. Save the key in 1Password (vault "Live systems: keys") too.
