# Winning Goal Boxes (trooth.app)

A single-admin World Cup "winning-goal squares" pool. Runs as a static site — no
backend required for the MVP. This repo wraps the app in a Vite + React build so
it can live in Git and deploy to Netlify automatically on every push.

## Quick start (local)

```bash
npm install
npm run dev      # http://localhost:5173
```

Build a production bundle:

```bash
npm run build    # outputs to dist/
npm run preview  # serve the built dist/ locally
```

## Project layout

```
index.html            Vite entry HTML
vite.config.js        Vite + React config
netlify.toml          Netlify build + SPA redirect config
src/
  main.jsx            App bootstrap (installs storage shim, mounts <App/>)
  App.jsx             The whole app (single-file component)
  storage-shim.js     Backs window.storage with localStorage (see note below)
  styles.css          Global reset + the one .font-mono class the app uses
docs/
  build-guide.md      Full product spec, data model, API, phased plan
  supabase-schema.sql  Production Postgres/Supabase schema (Phase 2)
```

## Data persistence

The app stores everything through a `window.storage` API. This repo provides
`src/storage-shim.js`, which backs that API with the browser's **localStorage**,
so the admin's data persists on their own device.

Limitation: localStorage is per-device/per-browser. The "Player view" shared
snapshot therefore only works in the **same browser** that runs the admin view —
it does not sync a live board to other people or other devices. True cross-device
sharing (and a real public `/board/<slug>` link) requires wiring up Supabase, as
described in `docs/build-guide.md` (Phase 2). The `docs/supabase-schema.sql` file
is the schema for that step.

## Deploy to Netlify

This repo includes `netlify.toml`, so Netlify auto-detects the build:

- Build command: `npm run build`
- Publish directory: `dist`
- SPA redirect: all paths fall back to `index.html`

Connect the repo in Netlify (Add new site → Import from Git) and it deploys on
every push to the default branch. See the accompanying setup guide for the exact
click-by-click steps, including pointing the existing **trooth.app** site at this
repo.
