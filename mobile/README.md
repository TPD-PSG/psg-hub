# PSG Hub and TWS Hub phone apps

One Expo (React Native) codebase, two apps. The plan and progress are in `../docs/APP_PLAN.md`.

- **PSG Hub**: `npm start`
- **TWS Hub**: `npm run start:tws`

## Trying it on your phone (Expo Go)

1. On the Mac, start the Hub as usual (port 3000), then in this folder run `npm start` (or `npm run start:tws`).
2. On your phone, install **Expo Go** from the App Store or Google Play, and join the same Wi-Fi as the Mac.
3. Scan the QR code the Mac shows (iPhone: with the Camera app; Android: inside Expo Go).
4. Sign in with your Hub email: the code arrives by email.

In development the app talks to the Hub on the Mac that runs `npm start`. Store builds talk to the
live Hub. `HUB_URL=https://… npm start` points it at another Hub.

Push notifications don't work in Expo Go on its own: they need the app linked to an Expo account
and, on iPhone, a store build. Store builds, TestFlight, Google testing and the listings: `../docs/APP_STORES.md`.

## Checks

```
npm run typecheck
npm run lint
```

## Notes

- Routes (screens) are in `src/app` (Expo Router); shared parts in `src/components` and `src/lib`.
- The app uses the Hub's own API with a per-phone token (`/api/app/v1/…`, built in stage 1), so the
  Hub's permission checks apply exactly as on the website.
- Saved for no signal: screens show what was last saved (`src/lib/cache.ts`); things done offline wait
  in `src/lib/outbox.ts` and go through the Hub's `/api/app/v1/sync`, which never saves one twice.
- Icons and splash: `assets/` (made from `../public/psg-logo.png` and the TWS logo).
