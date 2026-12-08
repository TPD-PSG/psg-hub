# Venue documents from OneDrive: your to-do

The Hub copies each venue's files in from the SharePoint venue library (VenuesDatabase › Shared Documents ›
1 VENUE INFORMATION). It only reads: it never changes or deletes anything in SharePoint.

Until step 1 is done, the Hub shows "The Hub can't read SharePoint yet" in Venues › OneDrive folders, and
nothing is copied. Links you confirm before then start copying once it can.

## 1. ✅ Done 8 Dec: Let the Hub's Microsoft 365 app read SharePoint (Microsoft Entra)

Sites.Read.All (Application) added to the "PSG Hub" app created 16 Nov (client ID starting 658882ae, the
one the Hub uses for email; the other "PSG Hub" app is the Teams bot) and admin consent granted.


1. Go to entra.microsoft.com and sign in as a Global Administrator.
2. Applications › App registrations › All applications › open the app the Hub already uses for email
   (its Application (client) ID matches the Hub's AZURE_CLIENT_ID variable in Railway).
3. API permissions › Add a permission › Microsoft Graph › **Application permissions** › tick
   **Sites.Read.All** › Add permissions.
4. Click **Grant admin consent for Production Solutions Group** › Yes. The status shows a green tick.

Sites.Read.All lets the app read every SharePoint site (read only). Nothing else changes: no new Railway
variables are needed (it uses the AZURE_* and CRON_SECRET variables already there).

## 2. In the Hub, once it's live

1. Venues › **OneDrive folders** › **Read folders now**. It lists the venue folders it found.
2. **Confirm all same-name matches**, then check the rest one at a time.
3. Venues it couldn't match: open the venue › Documents › **Pick folder**.
4. The first copy runs straight away for a venue linked from its Documents tab, and within 30 minutes for the
   rest. Admin › Settings shows "Venue documents from OneDrive" with when it last ran.

## 3. AI reading the files (nothing to set up)

After each copy, AI reads new and changed files into the venues' cells. It uses the Anthropic key the Hub
already has (ANTHROPIC_API_KEY in Railway). The first time, it works through the whole library a few
dozen files per run, so it takes several hours to catch up; after that only changed files are read.

- Cost: roughly 2p to 15p a file (a one-page drawing at the low end, a 20-page tech spec at the top), so
  about £40–£100 once for the whole library (around 1,300 files), then pennies a week. Admin › Settings › System status shows
  the spend under "venue-onedrive-read".
- Check a few venues once it has run: each file on the Documents tab says what it filled. If a value is
  wrong, fix the file in OneDrive (the newest file wins) or type over it; a typed value stays until a
  newer file states something different.
