# Session: 2026-12-05

**Started:** ~14:42
**Last Updated:** ~19:30
**Project:** <PROJECT_DIR>
**Topic:** AI Week app — 5 Dec spec build (§6→§11); handoff mid-§11 (dry run + go-live reset) to another account

---

## What We Are Building

MediaMint AI Week (7–11 Dec 2026) event site: Next 15 + Tailwind v4 + framer-motion + Supabase. Solo games
(Agent Breaker, Honeyhollow Heist, Midnight at the Lab, The Hot Seat), a daily AI challenge, QR booth scans,
Solution Creation, VP board, leaderboards (Overall / VP / Per game / Daily challenge), admin tools. Works in
mock mode (in-memory stores) and Supabase mode (`IS_SUPABASE`). `DATA_ENV=staging` loads `.env.staging.local`.

Full history of decisions lives in the memory file
`<CLAUDE_MEMORY_DIR>/ai-week-app-state.md`
(read it first). Older session files: `~/.claude/session-data/2026-12-04-*`, `2026-12-05-8a325482-*`, `2026-12-05-91da12c4-*`.

User rule: **commit after every step** (git repo on `main`, repo-local identity; user pushes to private GitHub).
Google SSO stays deleted — restore nothing from scratchpad.

---

## What WORKED (with evidence)

- **§6 QR booth scans** — commit 8de7ae7, `scripts/check-scans` passes
- **§7 Solution Creation** — commit 215e08c, `check-creations` passes
- **§8 booth baseline** — commit 1d9efdf
- **§5 VP board + leaderboard tabs** — commit f4b283f, `check-vp-board` passes
- **§1+§2 pure gaming site, one windows config (`lib/windows.ts`)** — commit 6915751
- **§9 scoring explained (PreGame, RulesCard, ScoreChip, /points)** — commit dbf5aaf, `check-rules` passes
- **§10 admin (unmapped/users/adjustments/games/audit, migration 0021)** — commit 41ca8c2, `check-admin` passes
- **Points system TS + SQL parity** — `scripts/check-points-sql.ts` (PGlite), `scripts/check-migrations.ts` applies all migrations in PGlite

---

## What Did NOT Work (and why)

- **Testing against staging Supabase** — blocked: `.env.staging.local` not present in `ai-week/`. User must create it.
- **Auto-mode DB writes to Supabase** — classifier sometimes blocks; fallback = give user SQL to run in SQL editor.
- **Google sign-in in automated browser** — Google blocks it (moot now: Google SSO removed, email+password auth).
- **temperature 0 on claude-haiku-5-5** — returns 400; don't set it.

---

## What Has NOT Been Tried Yet

- §11 admin UI + API route for dry run (see Exact Next Step)
- Running `check-migrations.ts` with the new 0022 block (written, not yet confirmed passing)
- Hot Seat step 3 UI (play page; "Take the Hot Seat" link 404s today)

---

## Current State of Files (uncommitted §11 work)

| File | Status | Notes |
| ---- | ------ | ----- |
| `supabase/migrations/0022_dry_run.sql` | In Progress (new, untracked) | `is_dry_run()`, `is_test` defaults + `stamp_dry_run` trigger on 12 tables, `admin_go_live_reset()` |
| `src/lib/gameWindow.ts` | Done | `isDryRun()` now async (flags.dryRun or DRY_RUN=on); `windowsEnforced()` async |
| `src/lib/flags.ts` | Done | `dryRun?: boolean` flag |
| `src/lib/admin/tools.ts` | Done | `dryRunStatus`, `setDryRun`, `goLiveReset` (phrase `RESET FOR GO-LIVE`), `mockGoLiveReset`, `resetRunFor` extracted |
| `src/app/layout.tsx` | Done | red sticky "DRY RUN" banner |
| `play/page.tsx`, `creations/service.ts`, `scans/service.ts`, `hotseat/service.ts` | Done | callers updated to `await isDryRun()` |
| `scripts/check-migrations.ts` | Done, unverified | asserts stamping + reset deletes only test rows |
| `src/app/admin/dry-run/page.tsx` + API route | Not Started | toggle + reset form; link from `/admin` hub |

---

## Decisions Made

- Dry run stamped in DB via column default + trigger, so no code path can forget `is_test`.
- Go-live reset deletes every `is_test` row; users, people list, booth solutions stay; turns dry run off.
- `DRY_RUN=on` env forces dry run on; reset/turn-off refuse (409) while env set.
- Points: every game 0–60 (`GAME_MAX_POINTS`), challenge cap 60/day, budget 480, no feedback/kickoff points.
- VP points computed at read time (`resolveVp`).
- Nothing touches main Supabase project until user says so; apply to STAGING first.

---

## Blockers & Open Questions

- `.env.staging.local` missing — staging tests blocked.
- Unapplied migrations on staging, in order: 0008–0011, 0012 (alone), 0013–0022, then `seed.sql`, `seed-dev-people.sql`.
- `HOT_SEAT_CLOSES_AT` 23:30 placeholder (Sarthak confirming). Challenge unlock times unconfirmed.
- Bazaar booking pending (don't build booking).
- §10 gaps: mock Ladder ignores person adjustments; Home/Games cards ignore game overrides.

---

## Exact Next Step

1. `cd ai-week && npx tsx --conditions=react-server scripts/check-migrations.ts` — confirm 0022 block passes; also run `npx tsc --noEmit`.
2. Build `/admin/dry-run` page + API (POST on/off, POST reset with phrase) using `dryRunStatus/setDryRun/goLiveReset` from `lib/admin/tools.ts`; add link on `src/app/admin/page.tsx`.
3. Commit: `feat: dry run and reset for go-live (§11)`.
4. Then Hot Seat step 3 UI (lock-in flow, ladder, lifelines, Dr. Token animations, start/end, sound).

---

## Environment & Setup Notes

- Run scripts: `npx tsx --conditions=react-server scripts/<name>.ts` (server-only imports).
- Mock mode needs fresh dev server for stateful checks (state in server memory).
- Env toggles: `GAME_WINDOWS=off`, `BREAKER_TIME_LIMIT=off`, `DRY_RUN=on`, `DATA_ENV=staging`.
- Claude models: sonnet-5-5 persona/victims, haiku-5-5 grader/judge/guard.
- Secrets were pasted in chat earlier (DB password, Anthropic key) — user reminded to rotate.
