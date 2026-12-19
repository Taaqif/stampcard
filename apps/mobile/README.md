# Stamp Card — mobile

Expo (SDK 58, React Native) app for Android and iOS. Local-first: every card lives in on-device SQLite, so the
wallet, the barcode screen and the home-screen widgets work with no connection and no server. A self-hosted
server is optional and syncs in the background.

## Run it

Needs Node ≥ 22.13 (Expo SDK 58), and Android Studio's SDK (or Xcode on a Mac for iOS). Widgets use native code,
so use a development build, not Expo Go.

```sh
pnpm install                      # from the repo root
cd apps/mobile
npx expo run:android              # dev build on a device/emulator (or: npx expo run:ios on a Mac)
```

Standalone APK to install on a phone (bundled JS, works offline; signed with the debug key):

```sh
pnpm build:android                # local build, no Expo account or device needed (prebuild + gradle)
# → android/app/build/outputs/apk/release/app-release.apk
pnpm android:release              # build release and install on a connected device (expo run:android)
```

`android/` and `ios/` are generated (Continuous Native Generation) and git-ignored: change native behaviour in
`app.json`, config plugins and `targets/`, never by hand.

## Release (Android)

Publishing a GitHub release tagged `v<x.y.z>` publishes the Docker image and, through `.github/workflows/mobile.yml`,
builds a signed APK and attaches it to the release. The tag sets the app version and `versionCode`, so each release
must be higher than the last. Running the workflow by hand builds an
APK artifact without releasing.

One-time setup, on your own machine. Keep the keystore and password somewhere safe and backed up: without them,
installed apps can't be updated.

```sh
keytool -genkeypair -v -keystore stampcard-release.keystore -alias stampcard \
  -keyalg RSA -keysize 4096 -validity 10000
base64 < stampcard-release.keystore | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64 -R Taaqif/stampcard
gh secret set ANDROID_KEYSTORE_PASSWORD -R Taaqif/stampcard    # prompts for the password
```

## Release (iOS)

The same release also builds an **unsigned** `.ipa` (no Apple account needed) and attaches it. It can't be installed
as is: people sideload it with [AltStore](https://altstore.io), SideStore or Sideloadly, which sign it with their own
Apple ID. With a free Apple ID the app must be refreshed every 7 days, and the home-screen widgets may not work,
because sideloading tools rewrite the identifiers the app and widget share. A paid Apple Developer account
(TestFlight / App Store) avoids both.

## Layout

```
src/app/                Expo Router screens (wallet, card/[id], new, card/[id]/edit, scan, settings, connect, …)
src/components/         UI (card tiles, barcode, form, stamp mark)
src/lib/                db (SQLite), cards store, sync, settings, backup, barcode rendering, theme
src/widgets/android/    Android widgets (react-native-android-widget): JSX rendered by a headless task
src/widgets/ios.ts      iOS: writes a card snapshot to the App Group and reloads the widgets
targets/widget/         iOS WidgetKit extension (SwiftUI, via @bacons/apple-targets)
```

Shared logic (barcode formats, search, expiry, colours, the stamp logo geometry, sync schemas) comes from
`@stampcard/shared`, so the phone and the web agree.

## Home-screen widgets

- **Card** — one card: logo and name on top, its barcode on a big white panel (resizable). Android asks which
  card when you add it (long-press → reconfigure to change); iOS: long-press → Edit Widget.
- **Favourites** — the same barcode panel plus a grid of your favourite cards (or all cards
  if none are favourites) underneath. Tap one and the widget shows its barcode, without opening the app (Android;
  on iOS the cards open in the app).
- Tapping the barcode or name opens `stampcard://card/<id>`: the full checkout view with the screen brightened.
- Widgets read the same local data as the app and redraw whenever cards change (including after a sync), so they
  work offline and with the app closed.
- iOS widgets draw QR, Code 128, PDF417 and Aztec natively (Core Image); other formats show the number.

## Two modes, one app

Modelled on openGym: the server is optional.

**First launch** asks how to use the app:

1. **On this device** — no account, no server. The phone is the account. Cards live in on-device SQLite.
2. **Connect to a server** — scan the QR code from *Settings → Connect the mobile app* on the web (or type the
   server URL + 8-character code), or sign in with password / SSO.

Local mode is always the base layer: the app reads and writes SQLite, then syncs in the background when connected.
So the barcode screen and widgets work with no signal either way.

**Connecting later** (local → server): every local card is pushed through `POST /api/cards/sync`. Cards keep
their device-generated UUIDs, so nothing is duplicated and nothing needs remapping. Server cards come back in the
same response and are merged in.

**Disconnecting**: first push pending changes. If some can't be sent, offer *Try again*, *Export backup*,
or *Disconnect anyway* (keeps the pending queue on the phone and replays it on the next connect to the same
server + account). The phone always keeps its cards and drops back to local mode.

**Signed out remotely** (admin reset password, “sign out everywhere”, token expiry → 401): keep local data and
the pending queue, show “Reconnect”, never wipe.

## Sync contract (implemented in apps/server)

- `POST /api/cards/sync` `{ since?, changes: [{ id, ...fields, favorite?, updatedAt, deleted? }] }`
  → `{ serverTime, cards, deleted, rejected }`. Store `serverTime` and send it as the next `since`.
- Last write wins per card using the device's `updatedAt` (future clocks are clamped to server time).
  Deletions are tombstones and stay deleted. `rejected` lists stale / forbidden / invalid changes — drop
  them from the queue and take the server copy.
- `since` is matched against the server's own write time (`modified_at`), so edits made on a device with a lagging
  clock still reach other devices.
- Favourites, `archived` and `category` are per user and always applied (the app sends them when `fav_dirty`;
  `archived` only to servers with the `archive` capability, `category` with `categories`).
- Sharing (servers with the `sharing` capability): each card carries `access` (`owner` | `contributor` | `viewer`)
  and `households` (`{ id, name }[]`), stored locally. The owner and contributors send field and logo changes;
  viewers send only their own favourite/archived. Only the owner deletes a card or changes who it's shared with.
  When access is taken away the card id arrives in `deleted`. Households, invitations, per-card sharing and public
  links are online-only screens that call the server directly, then sync. Invitation links open in the app as
  `stampcard://invite/<token>` (or paste the web link into *Households → Join with a link*).
- Logos are separate: `PUT/DELETE /api/cards/:id/logo` after the card exists; `hasLogo` + `updatedAt` tell the app
  when to refetch `GET /api/cards/:id/logo`.
- Grouping by category is a view option (per device in the app, `walletGroup` in the web's preferences). The
  wallet and both widgets use the same order: favourites, then each category A–Z (none last), the sort inside each.
- Custom card order (drag to reorder) is per account, in preferences: `cardOrder` (ids) + `cardOrderAt`. The app
  sends `PATCH /api/auth/me/preferences { cardOrder, cardOrderAt }` after a drag, else reads `GET /api/auth/me` and
  takes the server's order when newer. The server ignores an order older than the one it has. The sort choice
  itself stays per device (the web keeps its own `walletSort`).
- `GET /api/server-info` reports `apiLevel` (see `API_LEVEL`, shown as a mismatch warning) and `capabilities`
  (see `CAPABILITIES`). With a server, the app hides features its server lacks (e.g. Custom sort without
  `cardOrder`); with no server everything is on.

## Auth

- `GET /api/server-info` (public) — validate the URL and discover auth options.
- Pairing: `POST /api/auth/exchange { code }` → `{ token, user }`. QR payload:
  `stampcard://pair?server=<url>&code=<code>`. Codes are single-use, 5 minutes.
- Password: `POST /api/auth/login` with header `X-Stampcard-Client: app` → bearer token.
- SSO: open `/api/auth/oidc/start?return=stampcard://auth` in the system browser; the app receives
  `stampcard://auth?code=…` and exchanges it the same way.
- Token in SecureStore; send `Authorization: Bearer <token>`.

## Native bits

- Brightness goes to max while a card is open (Android: that screen only) and the screen stays awake.
- `expo-camera` scans barcodes (or from a photo); `bwip-js` draws them as SVG, same options as the web.
- Backup: Settings → Export/Import backup (JSON with logos) — the only copy when there's no server.
- Not yet: Catima import on the phone (the parser in `apps/server/src/lib/catima.ts` can move to `packages/shared`).

## Web

The web app is served by the server, so it always has one: it stays server-backed. It's already an offline-capable
PWA (cached card list + barcodes). A standalone local-only web build (IndexedDB, no server) is possible later
with the same sync contract, but isn't planned.
