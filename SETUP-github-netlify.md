# Putting Trooth.app in GitHub and connecting it to Netlify

This repo is already a Git repository with an initial commit — you don't need to
run `git init`. You just need to (1) create an empty GitHub repo, (2) push this
code to it, and (3) point Netlify at it. Steps below.

---

## Step 1 — Create an empty GitHub repository

Go to https://github.com/new and create a repo:

- **Name:** `trooth-app` (or whatever you like)
- **Visibility:** Private is fine (Netlify can still access it after you authorize)
- **Do NOT** check "Add a README", ".gitignore", or "license" — leave it empty,
  since this code already has those. An empty repo avoids a merge conflict on the
  first push.

Copy the repo URL GitHub shows you, e.g.
`https://github.com/<your-username>/trooth-app.git`.

## Step 2 — Push this code to it

Unzip the delivered `trooth-app-repo.zip`, open a terminal in the `trooth-repo`
folder, and run:

```bash
git remote add origin https://github.com/<your-username>/trooth-app.git
git branch -M main
git push -u origin main
```

The first `git push` will ask you to authenticate to GitHub. Two easy options:

- **GitHub CLI (simplest):** install `gh`, run `gh auth login` once, and pushes
  just work afterward. `gh` can even create the repo for you:
  `gh repo create trooth-app --private --source . --push`.
- **HTTPS + token:** when prompted for a password, paste a GitHub *personal
  access token* (Settings → Developer settings → Fine-grained tokens) — GitHub no
  longer accepts your account password on the command line.

> I intentionally can't push this for you — that requires your GitHub
> credentials, which you should enter yourself, never hand to an assistant.

After the push, refresh the GitHub page and you should see all the files.

## Step 3 — Connect the repo to Netlify

You have two paths. **Path A keeps your existing `trooth.app` site and domain**,
which is what you almost certainly want.

### Path A — Link the repo to your existing `trooth-app` site (recommended)

1. In Netlify, open your **trooth-app** site.
2. Go to **Site configuration → Build & deploy → Continuous deployment**.
3. Under **Repository**, click **Link repository** (this replaces the manual
   "drop" workflow with Git-based deploys).
4. Authorize Netlify's GitHub app if prompted, then select your `trooth-app` repo
   and the `main` branch.
5. Netlify reads `netlify.toml` from the repo, so the build settings fill in
   automatically:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
6. Save. Netlify runs a build from the repo and publishes it. Your existing
   `trooth.app` custom domain and password protection stay attached to this same
   site — nothing about the URL changes.

### Path B — Create a brand-new site from Git

1. Netlify → **Add new site → Import an existing project → GitHub**.
2. Authorize, pick the `trooth-app` repo.
3. Build command `npm run build`, publish directory `dist` (auto-filled from
   `netlify.toml`). Deploy.
4. This creates a *separate* site with a `*.netlify.app` URL. To use it as
   trooth.app you'd then move the custom domain over from the old site — more
   steps, and there's a moment where you juggle the domain. Path A avoids all of
   that, so prefer Path A unless you specifically want a fresh site.

## Step 4 — Verify

- Netlify's **Deploys** tab should show a build triggered "from Git" (not
  "drop"/manual) that finishes **Published**.
- Open the site. Because your site has password protection, you'll get the
  password prompt first — that's unchanged.
- From now on, **every `git push` to `main` auto-deploys.** No more dragging
  folders into Netlify.

## Step 5 — Ongoing workflow

```bash
# make changes in src/App.jsx (or split it into components later)
git add -A
git commit -m "describe your change"
git push        # Netlify builds and deploys automatically
```

---

## Notes & gotchas

- **Password protection** is a Netlify Pro/Team feature tied to the site, not the
  repo — Path A keeps it; on a new site (Path B) you'd re-enable it under
  Site configuration → Access & security.
- **Data persistence today** is on-device only (localStorage). The shared
  "Player view" link doesn't sync across devices yet. When you want a real shared
  board and public `/board/<slug>` link, do the Supabase phase — the schema is in
  `docs/supabase-schema.sql` and the plan is in `docs/build-guide.md`.
- **Node version:** the build works on Node 18+. If a Netlify build ever picks a
  weird Node version, add a `.nvmrc` with `20` or set `NODE_VERSION=20` in
  Netlify's environment variables.
