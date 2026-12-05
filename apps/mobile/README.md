# Stamp Card — mobile (planned)

Expo (React Native) app for iOS and Android. Not scaffolded yet — the web app came first, and the server
API is already shaped for this app.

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
- Favourites are per user and always applied. Household-shared cards are read-only for non-owners.
- Logos are separate: `PUT/DELETE /api/cards/:id/logo` after the card exists; `hasLogo` + `updatedAt` tell the app
  when to refetch `GET /api/cards/:id/logo`.

## Auth

- `GET /api/server-info` (public) — validate the URL and discover auth options.
- Pairing: `POST /api/auth/exchange { code }` → `{ token, user }`. QR payload:
  `stampcard://pair?server=<url>&code=<code>`. Codes are single-use, 5 minutes.
- Password: `POST /api/auth/login` with header `X-Stampcard-Client: app` → bearer token.
- SSO: open `/api/auth/oidc/start?return=stampcard://auth` in the system browser; the app receives
  `stampcard://auth?code=…` and exchanges it the same way.
- Token in SecureStore; send `Authorization: Bearer <token>`.

## Native bits

- **Widgets** need native targets, so use Expo prebuild / dev client:
  - iOS: WidgetKit extension (e.g. `@bacons/apple-targets`), card data shared through an App Group.
  - Android: AppWidget (e.g. `react-native-android-widget`).
  - Widget tap → `stampcard://card/<id>` → barcode full-screen.
- `expo-brightness` to max while a barcode shows; `expo-keep-awake`.
- `expo-camera` barcode scanning; render with `bwip-js` (has an RN build).
- Catima import also works locally (parse the zip on-device; the parser in `apps/server/src/lib/catima.ts` can move
  to `packages/shared`).
- Shared types/schemas from `@stampcard/shared`.

## Web

The web app is served by the server, so it always has one: it stays server-backed. It's already an offline-capable
PWA (cached card list + barcodes). A standalone local-only web build (IndexedDB, no server) is possible later
with the same sync contract, but isn't planned.
