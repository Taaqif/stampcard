<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/png/wordmark-on-dark@2x.png">
    <img alt="Stamp Card" src="assets/brand/png/wordmark-on-light@2x.png" width="360">
  </picture>
</h1>

<p align="center">
  <b>Self-hosted, open-source loyalty card wallet.</b><br>
  Keep every store card on your own server, show the barcode at the till, share cards with your household,<br>
  and sign in with your own identity provider. Installable, and works offline.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-F27655"></a>
  <a href="https://github.com/Taaqif/stampcard/pkgs/container/stampcard"><img alt="Docker image" src="https://img.shields.io/badge/docker-ghcr.io-0F1115?logo=docker"></a>
  <a href="https://github.com/Taaqif/stampcard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Taaqif/stampcard/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <img alt="Stamp Card on a phone: your cards grouped by category, a grocery barcode and a coffee shop QR code" src="assets/screenshots/hero.png" width="900">
</p>

## Demo

Try it at **[stampcard-demo.onrender.com](https://stampcard-demo.onrender.com)**: tap **Try the demo**. It's a shared
account with made-up cards that resets every hour. The first visit can take up to a minute while the free server
wakes up.

## Features

- Store cards: name, number, barcode type, colour, logo, notes
- Add by scanning with the camera (or a photo) or typing the number; barcode type is detected automatically
- Optional merchant website: the server reads the site's own icons/manifest to fill in the logo and brand colour
- Formats: QR, EAN-13/8, UPC-A/E, Code 128/39/93, Codabar, ITF, PDF417, Aztec, Data Matrix
- Full-screen checkout view, screen kept awake
- Installable PWA ("Add to Home Screen"). After one online sign-in every card works fully offline, even after
  closing the app: the app shell, card data and logos are cached on the device. Edits need a connection and say so.
  Signing out removes the device's offline copy.
- Multi-user, per-user favourites
- Categories (Shopping, Travel… or your own), each person's own; optionally group your cards by them. Favourites
  always come first, and cards keep your order (A–Z, recently used, or dragged) inside each group
- Sharing: households (make as many as you like; managers, contributors and viewers), single cards shared by
  email with view or edit access, and timed public links to a card (no account needed to open one). Invitations
  show up in the app and on the web, or go as a link
- Local accounts and/or OpenID Connect (Authentik, Keycloak, Authelia, Pocket ID, Zitadel…)
- Import from Catima exports (`.zip` with logos, or `catima.csv`)
- Admin area: users, households, effective server configuration
- Android/iOS app with home-screen widgets: works fully offline with no server, and can connect to one later — see [apps/mobile](apps/mobile/README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/desktop-dark.png">
  <img alt="Stamp Card on desktop: favourites first, then cards grouped by category, and an expiring-soon filter" src="assets/screenshots/desktop-light.png">
</picture>

<sub>Screenshots use made-up stores.</sub>

## Layout

```
apps/server     Hono API on Node, Drizzle ORM + Postgres; serves the built web app in production
apps/web        React + Vite + Tailwind v4 + shadcn/ui, installable PWA
apps/mobile     Expo app (local-first) with home-screen widgets — see apps/mobile/README.md
packages/shared Zod schemas, API types, barcode formats shared by all apps
docker/         Caddyfile
```

## Quick start

In a new folder, download [docker-compose.sample.yml](docker-compose.sample.yml), create a `.env` with a random
database password and encryption key, and start it. [docker-compose.sample.env](docker-compose.sample.env) is a sample `.env` to copy if
you'd rather fill it in by hand.

```sh
curl -O https://raw.githubusercontent.com/Taaqif/stampcard/main/docker-compose.sample.yml
echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)" > .env
echo "ENCRYPTION_KEY=$(openssl rand -hex 32)" >> .env
docker compose -f docker-compose.sample.yml up -d
```

Open `http://localhost:3000`. The first account you create becomes the admin. This serves plain HTTP, for trying
it out. Camera scanning from a phone needs HTTPS: see below for a full deployment.

`.env` can also hold `PUBLIC_URL` (the address you actually open, if not localhost) and any other setting, including
single sign-on: [docker-compose.sample.env](docker-compose.sample.env) lists them all, commented out, with their
defaults ([.env.example](.env.example) is the same list for the full setup). If you type your own password, avoid characters such as `/ @ : #`, which can break
the database URL. Postgres only reads `POSTGRES_PASSWORD` when it first creates the database. To change it later,
run this, update `.env`, then run `up -d` again:

```sh
docker compose -f docker-compose.sample.yml exec db psql -U stampcard -c '\password'
```

## Deploy (Docker)

```sh
cp .env.example .env
# edit PUBLIC_URL, DOMAIN, POSTGRES_PASSWORD (and OIDC_* if you use SSO)
# recommended: an encryption key for stored public link addresses
echo "ENCRYPTION_KEY=$(openssl rand -hex 32)" >> .env
docker compose up -d
```

Open `https://<DOMAIN>`. The first account you create becomes the admin. After that, sign-up is closed unless
`AUTH_REGISTRATION_ENABLED=true` — admins create accounts, or people sign in through OIDC.

Migrations run automatically on start. Data lives in the `db_data` volume; back it up with
`docker compose exec db pg_dump -U stampcard stampcard > backup.sql`.

Already have a reverse proxy? Remove the `caddy` service from `docker-compose.yml`, publish the app on
`127.0.0.1:3000`, and proxy your domain to it. Keep `PUBLIC_URL` set to the external `https://` URL.

### Lighter option: embedded database

For a small instance without a separate Postgres server, the app can run Postgres embedded (PGlite): set
`DATABASE_URL=file:/app/data` and mount a volume on `/app/data`, then run the app container on its own.

```sh
docker run -d -p 3000:3000 -v stampcard_data:/app/data \
  -e DATABASE_URL=file:/app/data -e PUBLIC_URL=https://cards.example.com ghcr.io/taaqif/stampcard:latest
```

It's the same database engine, so everything works the same, but it runs in a single process and is backed up by
stopping the app and copying the folder. For a household or more, the regular Postgres setup above is recommended.

### Encryption key

`ENCRYPTION_KEY` (optional, recommended) encrypts what the server has to be able to read back, so a copy of the
database alone can't use it. Today that's public link addresses, which owners can copy again from a card's sharing.
Make one with:

```sh
openssl rand -hex 32
```

(no OpenSSL? `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). It needs at least 32
characters. Keep it with your backups: if it's changed or removed, existing public links keep working, but their
addresses can't be shown again. Passwords, sessions and invitation links never depend on it (they're stored as
one-way hashes). Admins can see whether it's set under *Admin → Server*.

### OIDC

Register a confidential client at your IdP with redirect URI `${PUBLIC_URL}/api/auth/oidc/callback`, then set:

```env
OIDC_ENABLED=true
OIDC_ISSUER=https://auth.example.com/application/o/stampcard/
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
OIDC_ADMIN_GROUP=stampcard-admins   # optional: members become admins
```

SSO logins match existing accounts by verified email. Set `AUTH_LOCAL_ENABLED=false` for SSO only.
All settings are in [.env.example](.env.example).

## Develop

Needs Node ≥ 20.19, pnpm 8+, Docker.

```sh
pnpm install
cp .env.example .env        # dev defaults: set PUBLIC_URL=http://localhost:5173, NODE_ENV=development
pnpm db:up                  # Postgres on localhost:5433
pnpm dev                    # API on :3000, web on :5173 (proxies /api)
```

- Schema change: edit `apps/server/src/db/schema.ts`, then `pnpm db:generate` and commit the SQL in `apps/server/drizzle/`.
- `pnpm typecheck`, `pnpm build`.
- Add shadcn components from `apps/web`: `npx shadcn@latest add <component>`.

Camera scanning needs a secure context: `localhost` works; on a phone over the LAN use HTTPS (or the photo upload).

## API notes (for the mobile app)

- `GET /api/server-info` — public; auth options.
- Web uses an HttpOnly session cookie. Apps use bearer tokens: pair from *Settings → Connect the mobile app*
  (`POST /api/auth/exchange`), or log in with `X-Stampcard-Client: app`.
- `POST /api/cards/sync` — local-first sync (device-generated ids, last write wins, tombstones). Full contract in
  [apps/mobile/README.md](apps/mobile/README.md).
- Sharing (capability `sharing`): `/api/households`, `/api/invites`, `/api/cards/:id/sharing` and friends;
  public links at `/s/<token>` (`GET /api/public/links/:token`). Invitation links are `${PUBLIC_URL}/invite/<token>`;
  the app also opens `stampcard://invite/<token>`.

## License

[AGPL-3.0-or-later](LICENSE). You're free to self-host, modify and share Stamp Card. If you run a **modified**
version as a service for other people, you must offer them its source code (AGPL §13).
