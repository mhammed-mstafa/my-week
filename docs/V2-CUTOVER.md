# Vue app (v2): cutover and rollback plan

Status: NOT applied. `/` is still the legacy app. The Vue app lives on the `vue-migration` branch and serves at `/v2` (and `/v2/admin`).
The backend, the API, the database and every stored record are unchanged, so there is no data migration in either direction.

## Before cutover
1. Merge `vue-migration` into `main` (this only adds `/v2`; `/` stays legacy). Vercel builds `web/` first (`vercel.json` buildCommand).
2. Use `/v2` with the real account for a few days: check marks, notes, day section, share image, backup export/import, offline (airplane mode, edit, reconnect), admin.
3. Check the production deploy log shows `npm --prefix web ci && npm --prefix web run build` passing.

## Cutover (one small commit, `vercel.json` only)
- Add redirects: `/` -> `/v2/` and `/admin.html` -> `/v2/admin` (temporary, 307).
- The legacy files stay in `public/`, so `/index.html` keeps serving the old app. That is the "legacy" door while we watch.
- Devices that installed the old app keep working: its service worker keeps its own caches and the `/v2` worker uses caches named `mw2-*` (the legacy worker no longer deletes them).

## Rollback (under 5 minutes, no data risk)
- Fastest: Vercel dashboard -> Deployments -> the deployment before the cutover -> Instant Rollback.
- Or revert the cutover commit (removes the two redirects). `/` is the legacy app again.
- Notebooks, accounts and offline data are shared by both apps (same API, same IndexedDB record, same localStorage keys), so users lose nothing either way.

## After a quiet week
- Move the Vue app to `/` (set Vite `base: '/'`, output to `public/`, drop the redirects), delete `public/js`, `public/index.html`, `public/admin.html` and the legacy worker, and update `docs/ARCHITECTURE.md` and `CLAUDE.md`. Do this as its own PR.

## Admin (phase 5)

`/v2/admin` is now written as Vue components (`web/src/components/admin/`), with its own stylesheet (`web/src/admin.css`, loaded only on the admin page). It is a deliberate redesign of the old admin (cards, a clearer users list, a sectioned account sheet) in the same theme. Behaviour, routes (`#overview`, `#users`, `#users?filter=`, `#users/<id>`, `#audit`) and API calls are the same as `/admin.html`, which stays untouched. Rollback of this phase alone: point the `/admin.html` redirect back, or leave it off; nothing else depends on the Vue admin.
