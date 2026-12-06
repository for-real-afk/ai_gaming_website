# AI Week

An event site for a company AI week: solo browser games, a daily AI challenge, booth QR scans, a team leaderboard and an
organiser console.

- **Games:** Agent Breaker, Honeyhollow Heist and Midnight at the Lab (LLM-judged puzzles), The Hot Seat (quiz).
- **Also:** daily challenge, booth scans, solution submissions, leaderboards (overall, per group, per game, daily).
- **Admin console:** people, scores, game windows, question editor with versions, audit log, pre-event checklist.

## Stack

- Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, framer-motion
- Supabase (Postgres, Auth, row-level security) for data
- Anthropic API for the LLM-judged games
- Zod for input validation
- Container build for Cloud Run (`Dockerfile`, `deploy/`)

## Local setup

Requirements: Node 22 and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

`.env.example` sets `NEXT_PUBLIC_DATA_SOURCE=mock`. Mock mode keeps all data in memory, seeds demo people and scores,
and needs no Supabase project and no API keys. Without `ANTHROPIC_API_KEY` (or with `BREAKER_LLM=fake`) the LLM games
use an offline fake judge.

To run against your own Supabase project:

1. Create a project and apply `supabase/migrations/` in order.
2. Fill in the Supabase and server-only values in `.env.local` (see the comments in `.env.example`).
3. Set `NEXT_PUBLIC_DATA_SOURCE=supabase`.

Never commit `.env.local` or any other `.env*` file except `.env.example`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm run check:all` | Runs every `scripts/check-*.ts`: unit, integration and end-to-end checks in mock mode, plus database checks on an in-memory Postgres (PGlite) |
| `npm run check:rls` | Row-level security checks on PGlite |
| `npm run check:admin-guard` | Every admin route refuses non-organisers |
| `npm run check:no-leaks` | Scans the built browser bundle for secrets (run after `npm run build`) |
| `npm run check:prod-db` | Dry run of the production migrations, seed and status SQL on PGlite |

Single check: `npx tsx --conditions=react-server scripts/check-<name>.ts`.

## Deployment

Deployment is manual, see [deploy/README.md](deploy/README.md).
