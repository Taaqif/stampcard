# Stamp Card

Self-hosted loyalty card wallet. pnpm monorepo: `apps/server` (Hono + Drizzle + Postgres), `apps/web` (Vite React, Tailwind v4, shadcn/ui radix-nova), `packages/shared` (zod schemas/types, consumed as TS source), `apps/mobile` (Expo SDK 58, local-first, home-screen widgets; needs Node ≥22.13).

- Config is env-only (`apps/server/src/env.ts`); document new vars in `.env.example` and the admin settings view.
- Dev DB: `pnpm db:up` (port 5433). Migrations: `pnpm db:generate` after schema edits; applied automatically on server start.
- Auth: opaque session tokens (sha256 stored). Cookie for web, `Authorization: Bearer` for apps (`X-Stampcard-Client: app`). Cookie mutations are origin-checked in `csrfGuard`.
- Mobile is local-first (works with no server; can connect later). Server supports it: device-generated card UUIDs, `POST /api/cards/sync` (LWW on `updated_at`, `since` on server-time `modified_at`, tombstones via `deleted_at`), pairing codes (`/api/auth/pair` → `/api/auth/exchange`). Every card write must set `modifiedAt` (use `touch()` in routes/cards.ts). Favourites are per user (`card_favorites`). Contract: apps/mobile/README.md.
- Web stays server-backed (it's served by the server); no local-only web mode.
- Barcode format names follow ZXing/Catima (`QR_CODE`, `EAN_13`, …). Rendering: bwip-js SVG; scanning: @zxing/browser (lazy-loaded).
- UI: bold, clean — heavy (font-black, tracking-tighter) headings, full-bleed card colours, large rounded radii. Text colour on cards from `readableOn()`.
- Checks: `pnpm typecheck`, `pnpm build`, `docker build .`.
- Offline (web PWA): service worker precaches the shell + caches logos/API GETs (`vite.config.ts`). Page loads are network-first with no timeout (cached shell only when the network fails). `lib/service-worker.ts` compares `__APP_VERSION__` with `/api/server-info` (open, focus, reconnect, every 5 min) and reloads when behind, dropping the SW + shell caches if a reload didn't help; React Query's `me`/`server-info`/`cards` are persisted to localStorage (`lib/offline.ts`). Keep `gcTime: Infinity` (finite values >24.8 days overflow setTimeout and GC everything). Clear offline data on sign-out/401. Writes fail fast offline via `api()` (`ApiError` status 0).
- Brand: stamp geometry lives in `packages/shared/src/stamp.mjs` (`STAMP_DEFAULTS`), shared by web `StampMark` (`components/brand.tsx`), the mobile app and `apps/web/scripts/brand.mjs`. `node apps/web/scripts/brand.mjs` writes `public/brand/*.svg` and the favicon. `assets/brand/` holds the distributable SVG/PNG set. Palette charcoal #0F1115, coral #F27655, light #F5F5F5.
