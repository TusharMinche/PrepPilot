# PrepPilot — Production Deploy Checklist

Every service in order of dependency. Allow 60–90 minutes end-to-end if
all accounts are new. Each section marks whether **you** need to do it in
a browser or **Claude** can run the CLI once you're logged in.

```
[1] Neon prod branch       (you — 2 min, browser)
[2] Clerk prod instance    (you — 5 min, browser + DNS)
[3] Resend prod domain     (you — 10 min, browser + DNS)
[4] Inngest cloud          (you — 2 min, browser)
[5] Piston on Fly.io       (claude — 10 min, after you flyctl auth login)
[6] Vercel project         (claude — 10 min, after you vercel login)
[7] Smoke tests on prod    (both)
```

---

## 1. Neon prod branch

Neon lets you branch Postgres like git. Keep dev + prod isolated.

1. Open the Neon console → your `preppilot` project → **Branches**
2. Click **New branch** → name it `main` (or `production`), parent = `main`
3. From the branch's **Connection details** panel, copy the
   `postgres://…` string. This is your prod `DATABASE_URL`.
4. **Save it somewhere safe** — you'll paste it into Vercel in step 6.
5. In the same console, run against the prod branch (SQL Editor):
   ```sql
   -- Verify schema is at the latest migration
   SELECT count(*) FROM questions;
   ```
   If empty, run `pnpm db:push` locally with `DATABASE_URL` **temporarily**
   pointed at the prod branch so Drizzle creates the tables. Then seed:
   ```bash
   DATABASE_URL="<prod URL>" pnpm db:seed
   DATABASE_URL="<prod URL>" pnpm db:import-descriptions
   ```
   Afterwards point your `.env.local` back to dev.

**Checkpoint:** you have the prod DATABASE_URL in your clipboard / password manager.

---

## 2. Clerk prod instance

Clerk's dev keys only work on `localhost`. You need a separate prod instance.

1. Clerk dashboard → application dropdown → **Create new application**
2. Enable **Google OAuth** + **Email + password**
3. Settings → **Domains** → add your Vercel domain
   (will be `preppilot.vercel.app` or a custom domain)
4. API Keys panel: copy
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (starts `pk_live_…`)
   - `CLERK_SECRET_KEY` (starts `sk_live_…`)

**Checkpoint:** both keys saved alongside the prod DB URL.

---

## 3. Resend prod domain

Needed for the daily revision + weekly report emails. The sandbox
(`onboarding@resend.dev`) only delivers to the Resend-signup email.

1. Resend dashboard → **Domains** → **Add domain**
   (use a domain you control; subdomain is fine, e.g. `mail.yourdomain.com`)
2. Resend shows ~4 DNS records (SPF, DKIM, DMARC). Add them to your DNS
   provider (Cloudflare / Namecheap / wherever).
3. Click **Verify** in Resend; takes 1–60 minutes to propagate.
4. API Keys → **Create API Key** (full access) → copy `re_…` value.
5. Decide your sender: e.g. `PrepPilot <hello@mail.yourdomain.com>`.

**Checkpoint:** `RESEND_API_KEY` + `NOTIFICATION_FROM_EMAIL` saved.

---

## 4. Inngest cloud

Runs the daily revision + weekly report crons in prod.

1. [inngest.com](https://inngest.com) → sign up with GitHub
2. Create app named `preppilot`
3. From the **Keys** panel copy:
   - `INNGEST_EVENT_KEY`
   - `INNGEST_SIGNING_KEY`

The Vercel integration (optional) auto-registers these as env vars; if
you use the integration, skip pasting these two in step 6 — Inngest
pushes them.

**Checkpoint:** both Inngest keys saved. Also note the discovery URL will
be `https://<your-vercel-domain>/api/inngest` once Vercel is up.

---

## 5. Piston on Fly.io

Self-hosted code executor for the practice terminal + mock interview.
All config lives in `infra/piston/` — Claude already wrote the Dockerfile,
fly.toml, and runtime-install script.

### You do (2 min):

1. Install flyctl is done (`brew install flyctl` already ran).
2. Open a terminal and run:
   ```bash
   flyctl auth login
   ```
   Browser pops. Sign up / sign in. Fly offers a free tier (1 shared-cpu
   machine + 3GB volume) that's enough for one Piston container.
3. Add a payment method (Fly requires it even for free-tier; charges
   stay $0 inside limits).

### Claude does (after you've logged in):

```bash
cd infra/piston

# Launch the app (reads fly.toml, doesn't deploy yet)
flyctl launch --no-deploy --copy-config --name preppilot-piston --region sin

# Create the persistent volume for installed runtimes
flyctl volumes create piston_data --size 10 --region sin --yes

# Deploy
flyctl deploy

# Verify
flyctl status
flyctl open   # opens https://preppilot-piston.fly.dev in your browser

# Install the language runtimes (one-time, persists on the volume)
bash install-runtimes.sh https://preppilot-piston.fly.dev
```

**Checkpoint:** `curl https://preppilot-piston.fly.dev/api/v2/runtimes` returns
a non-empty JSON array. `PISTON_URL=https://preppilot-piston.fly.dev/api/v2`
saved for the next step.

---

## 6. Vercel project

### You do (3 min):

1. Open a terminal and run:
   ```bash
   vercel login
   ```
   Browser pops. Sign up / sign in with GitHub (easier — Vercel will offer
   to deploy from your GitHub repo).

### Claude does (after you've logged in):

```bash
# From repo root — binds this local repo to a Vercel project
vercel link

# Push all prod env vars (reads them from a .env.production file)
# Claude will write .env.production first — see template below.
vercel env pull .env.production      # optional: sanity-check what's set
# For each var in .env.production:
cat .env.production | while IFS='=' read -r k v; do
  echo "$v" | vercel env add "$k" production
done

# Deploy to production
vercel --prod
```

### Required env vars in Vercel (`vercel env add <name> production`):

Copy-paste from the keys you gathered in steps 1–5.

```
NODE_ENV=production
APP_URL=https://<your-vercel-url>

# Database (step 1)
DATABASE_URL=postgres://…neon…

# Clerk (step 2)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_…
CLERK_SECRET_KEY=sk_live_…
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/dashboard

# AI (free-tier Gemini — per memory/ai-provider-free-tier.md)
AI_API_KEY=…        # https://aistudio.google.com/apikey
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
MOCK_MODEL=gemini-2.5-flash

# Piston (step 5)
PISTON_URL=https://preppilot-piston.fly.dev/api/v2

# Resend (step 3)
RESEND_API_KEY=re_…
NOTIFICATION_FROM_EMAIL=PrepPilot <hello@mail.yourdomain.com>

# Inngest (step 4) — only if NOT using the Inngest Vercel integration
INNGEST_EVENT_KEY=…
INNGEST_SIGNING_KEY=…
```

### After first `vercel --prod`:

1. Note the live URL Vercel prints (e.g. `preppilot-abc.vercel.app`)
2. Go back to **Clerk** (step 2) → Domains → make sure it's listed exactly
3. Go back to **Inngest** (step 4) → add `https://<url>/api/inngest` as the
   serve URL so cron registration completes

---

## 7. Smoke tests on prod

Click through in order:

- [ ] Landing page loads at `https://<your-vercel-url>/`
- [ ] Sign up with a fresh Google account → lands on `/dashboard`
- [ ] Dashboard shows 0s (fresh account) + "Nothing due today"
- [ ] `/dsa` lists 3 sheets (Striver, NeetCode 150, Blind 75)
- [ ] Enroll in Striver → open a question → click **Practice Terminal**
- [ ] On the fullscreen practice page → write `print("ok")` → click **Run**
      → output shows `ok` (confirms Piston on Fly works)
- [ ] Back to `/mock` → start a Progress-based mock → AI greets, you type
      a message, AI replies (confirms Gemini via AI_API_KEY works)
- [ ] `/settings/notifications` → toggle "Send test email" → arrives in
      your inbox (confirms Resend + Inngest cloud work together)

If any step fails, check Vercel's **Runtime Logs** (dashboard →
your-project → Logs) for the exact error.

---

## Status checklist (fill in as you go)

- [ ] Neon prod DATABASE_URL
- [ ] Clerk prod publishable + secret
- [ ] Resend domain verified + API key
- [ ] Inngest app created + keys
- [ ] `flyctl auth login` done
- [ ] Piston deployed to Fly + runtimes installed
- [ ] `vercel login` done
- [ ] Vercel project linked
- [ ] All env vars pasted in Vercel
- [ ] First `vercel --prod` deploy succeeded
- [ ] Clerk domain allowlist updated with prod URL
- [ ] Inngest serve URL registered
- [ ] All 7 smoke tests pass
