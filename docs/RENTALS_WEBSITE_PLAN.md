# Rentals: weekly offers and website (build plan)

Toby's plan: https://claude.ai/artifact/982ypJn15huNdPHWPkeLVm (mock-ups: https://claude.ai/artifact/1etkrT54SwstbvmYSHTGQk).
Hub side here; website side in the `psg-website` repo (built like /careers).

## Decided (11 Dec 2026)
- Guide prices on the website; the office sets the final price in the Hub.
- A week costs the item's own week rate in the Hub. Items with no week rate are priced by the day (no "3 days" rule).
- Toby / the rentals team tick kit for the website themselves. Nothing is ticked to start with.
- Keep both Shop and Rentals in the website menu.
- Friday email (stage 5, Toby asked for a suggestion and went with it): sent through the Hub's Microsoft 365 from rentals@, 30 a minute, with the Hub counting opens and clicks itself. Approvers are named people picked on the Friday email page (until then, Hub admins); anyone in Rentals can change it and send a test. Unsubscribing stops only the Friday email: quote and hire emails carry on.
- Vans already going your way (stage 6, Toby 11 Dec): Night Run sends its booked trips with spare space (ticked on the job, same sync token as venues); 30% off delivery, a setting; no delivery price on the website: the office prices delivery, less the discount. A van fits a hire getting there on its first day or up to 3 days before.

Toby's own to-dos: docs/RENTALS_YOUR_TODO.md.

## Still to decide

## Stages

| # | Stage | Done when | Commits |
|---|-------|-----------|---------|
| 1 | "Show on the website" tick on kit, rentals feed, availability API | the feed returns the ticked kit with prices and availability for any dates | f4a1dba3 (pushed) |
| 2 | Rentals pages on the PSG site | a visitor can pick dates, add kit and send a request that appears in the Hub | Hub c8bc954b + 240e0952, website 040eab2 + c44ee57 (pushed) |
| 3 | Website baskets as draft quotes | a website basket appears as a draft quote within a minute and can be priced and sent from there | pushed 19b2760b: tags, Needs pricing filter, 1-working-day Overdue, Send final price (email from rentals@ + link), one-click accept confirms if kit is free (Toby, 11 Dec) |
| 4 | Offers: Thursday auto-fill, % off, offer dates | an offer set in the Hub shows on the website for those dates only | pushed (Hub dd8c6862, website aa774c9): Weekly offers page, Thursday draft of quiet kit (25%/40% settings), approve, offer prices on site + website quotes + "Apply offer prices" in Hub quotes |
| 5 | The Friday email | the email goes out on a Friday after approval and quotes from it are counted | pushed 498c45d4 (+ test fix 1ecad8a2), website 4aa83b9: Friday email page (draft Thursday, named approvers, test send, preview as a client), sends Friday 11:30 from rentals@, open/click counting, one-click unsubscribe page, quotes from the email counted with their value (website remembers the email link for 14 days) |
| 6 | Vans already going your way (Night Run) | a booked Night Run trip appears as a cheaper delivery option | committed (not pushed): Hub van trips from Night Run + 30% setting (Weekly offers page), website band + basket van choice, vans in the Friday email; Night Run 124fbb3 on branch rentals-van-trips (tick on the job, sends trips) |
