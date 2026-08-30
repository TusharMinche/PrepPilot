# PrepPilot

The workspace for tracking DSA + system design + AI mock interviews.
See [PROJECT.md](./PROJECT.md) for the full product spec and data model.

## Stack

- **Next.js 16** (App Router) + React 19 + TypeScript
- **Tailwind CSS v4** with tokens sourced from `design/DESIGN.md`
- **Clerk** for auth (Google + email/password)
- **Postgres on Neon** + **Drizzle ORM**
- **tRPC** for the API layer (type-safe end-to-end)
- **Sonner, base-ui, cmdk, motion, NumberFlow, recharts, Monaco, tldraw, Tiptap**
  for the UI stack (see the [pick-ui-library](./PROJECT.md#4-tech-stack-locked) matrix)

## First-time setup

```bash
# 1. Install dependencies
pnpm install

# 2. Copy env template and fill it in
cp .env.example .env.local
```

You need to provision two services before the app boots — both have free tiers:

### Neon (Postgres)

1. Create a project at https://neon.tech.
2. Copy the connection string (it looks like
   `postgres://user:pass@host/db?sslmode=require`).
3. Paste it into `.env.local` as `DATABASE_URL`.

### Clerk (auth)

1. Create an application at https://dashboard.clerk.com.
2. Enable **Google OAuth** + **Email/password**.
3. From the API Keys panel, copy the publishable and secret keys into
   `.env.local` as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.

## Running

```bash
# Push the schema to Neon (idempotent — safe to re-run)
pnpm db:push

# Start the dev server
pnpm dev
```

Open http://localhost:3000. You should see the landing page. `/sign-up` will
create a Clerk account. `/dashboard` is the first authenticated route.

## Useful commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start Next.js in dev (Turbopack) |
| `pnpm build` | Production build |
| `pnpm typecheck` | Run `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier on `src/` |
| `pnpm db:push` | Push the Drizzle schema to Postgres (dev-friendly) |
| `pnpm db:generate` | Create a migration file from schema diffs |
| `pnpm db:migrate` | Apply migration files |
| `pnpm db:studio` | Drizzle Studio (browsable DB UI) |

## Structure

```
src/
├── app/                     # Next.js App Router
│   ├── (app)/               # Authenticated app shell (sidebar + topbar)
│   │   ├── dashboard/
│   │   └── layout.tsx
│   ├── (auth)/              # Clerk sign-in / sign-up routes
│   ├── api/trpc/[trpc]/     # tRPC HTTP handler
│   ├── globals.css          # Design tokens + Tailwind base
│   ├── layout.tsx           # Root layout (fonts, providers)
│   └── page.tsx             # Landing page
├── components/
│   ├── app/                 # Sidebar, topbar — app-shell chrome
│   ├── theme-provider.tsx   # next-themes wrapper
│   └── ui/                  # Design-system primitives (Button, DifficultyPill…)
├── db/
│   ├── index.ts             # Drizzle client
│   └── schema.ts            # Tables + relations
├── lib/
│   └── utils.ts             # cn() helper (clsx + tailwind-merge)
├── server/
│   ├── root.ts              # tRPC root router
│   └── trpc.ts              # Context + procedure builders
├── trpc/
│   └── react.tsx            # Client-side tRPC + TanStack Query provider
├── env.ts                   # Zod-validated env
└── middleware.ts            # Clerk auth middleware
```

## Where we are (build order)

Following the vertical-slice plan in [PROJECT.md §9](./PROJECT.md#9-build-order-vertical-slices):

- [x] **Step 0** — repo scaffold, Tailwind + tokens, Clerk, Neon + Drizzle, Vercel-ready
- [ ] **Step 1** — Sheet + Step + Lesson + Question schema populated with Striver A2Z seed
- [ ] **Step 2** — DSA Tracker vertical slice (list + drawer + solved/revise toggles)
- [ ] **Step 3** — Revision surfacing (three time rules → daily queue)
- [ ] **Step 4** — Dashboard populated from real data
- [ ] **Step 5** — System Design tracker
- [ ] **Step 6** — Mock interview (text spike → voice)
- [ ] **Step 7** — Weekly report + notifications
