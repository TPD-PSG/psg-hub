# Rentals website and Friday offers: things only Toby (or the rentals team) can do

Build plan: docs/RENTALS_WEBSITE_PLAN.md.

## Before the Rentals pages go live
- [ ] Tick the kit to show on the website (Kit › tick items › Show on website), with a short spec, what's in the box and a photo for each.
- [ ] In the Hub's Railway service (Variables), add each of these on its own:
  - `RENTALS_REVALIDATE_URLS`: `https://production-solutions.group/api/rentals/revalidate`
  - `RENTALS_REVALIDATE_SECRET`: a long random value. Keep it in 1Password ("Live systems: keys").
- [ ] In the PSG website's Railway service, add `RENTALS_REVALIDATE_SECRET` with the same value. Without it, the pages still update within 10 minutes.
- [ ] Check that rentals@production-solutions.group exists and is watched: the website gives it out if the Hub can't be reached.

## Final prices by email (stage 3)
- [ ] Let the Hub send as rentals@production-solutions.group: in Microsoft 365 admin, give the Hub's mail app permission to send as that mailbox (the same way it sends as other shared mailboxes). Until then, final prices go from the Hub's usual address, with replies going to rentals@.
- [ ] Check the hire terms on the rentals space (Settings) read right: clients see them on the price link before they accept.

## The Friday email (stage 5)
- [ ] Pick who approves it: Rentals › Friday email › Who approves it (the rentals manager and a director, say). Until you do, Hub admins can approve it.
- [ ] The same "send as rentals@" permission as above: without it the email goes from the Hub's usual address, replying to rentals@.
- [ ] Before the first real one goes out: send yourself a test from the page and check it on your phone.
- [ ] Optional: in the Hub's Railway service, `RENTALS_SITE_URL` if the website isn't at https://production-solutions.group (the email's links go there).

## Vans already going your way (stage 6)
- [ ] Nothing new on Railway: Night Run uses the venue directory link it already has (VENUE_SYNC_URL and VENUE_SYNC_TOKEN on Night Run; NIGHT_RUN_SYNC_TOKEN on the Hub).
- [ ] Once Night Run's change is live: on a confirmed job with room to spare, tick **This trip has room for rental kit** (Spare space for PSG Rentals) and add a note if you like.
- [ ] Check the discount on the Weekly offers page (30% to start).
