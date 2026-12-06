# Prod DB run order (Supabase SQL editor, main project)

One SQL editor tab per step. Open the file, select all, paste, **Run**. Before every run, check the project ref in the
browser URL is the main project. Every snippet is tested in PGlite by `scripts/check-prod-run-order.ts`.

**"Run without RLS" prompt:** the editor may warn that a statement creates a table without RLS. Choose **Run without
RLS**: the files enable RLS themselves, and step 7 checks every table.

**Slow:** step 4 bundle B (0013–0027) takes up to ~1 min. Everything else is a few seconds.

---

### 1. State check (read-only)

Paste **`deploy/sql/prod-state-check.sql`**, run.

**Expected:** one result set: `migration 0001` … `migration 0027` (`t`/`f` + name), `public tables`, `count …`,
`.example emails in …`. Expected today: `0001`–`0007` = `t`, the rest `f`.

**Then:** paste all rows back to me (or a screenshot). If it errors, send me the error text.

### 2. I answer three lines

(a) which bundles to run, in order · (b) `pg_dump` first or not · (c) whether `prod-clean-demo.sql` is needed and safe.
Don't continue until you have those.

### 3. Demo cleanup (only if I said so in 2c)

**3a. Preview (read-only):** paste **`deploy/sql/prod-clean-demo-preview.sql`**, run.
**Expected:** one row of counts (`teams`, `team_members`, `scores`, `attendance`, `profiles`, `demo_profiles_signed_in_kept`).

```
-- STOP: review the counts. Send them to me if any number is larger than you expect, or if
-- demo_profiles_signed_in_kept is not 0. Otherwise continue with 3b. (Skipping 3b = ROLLBACK: nothing changed.)
```

**3b. Run:** paste **`deploy/prod-clean-demo.sql`**, run. It is one transaction (`begin` … `commit`): if any statement
fails, nothing is deleted.
**Expected:** one row, **0 in every column**. **If not:** stop and send me that row.

Why not "run, then type COMMIT": the SQL editor ends the transaction after each run, so a `begin` can't stay open
between two runs. The preview gives you the same review point without that risk.

### 4. Bundles (only those I named in 2a, in this order, one tab each, wait for each)

| Run | File | Then run in a new tab | Expected |
|---|---|---|---|
| A | `deploy/sql/prod-A.sql` (0008–0011) | `deploy/sql/prod-state-check.sql` | `0001`–`0011` = `t` |
| 0012 | `deploy/sql/prod-0012.sql`, **alone, in its own tab** | `deploy/sql/prod-state-check.sql` | `0012` = `t` |
| B | `deploy/sql/prod-B.sql` (0013–0027), slow | `deploy/sql/prod-state-check.sql` | `0001`–`0027` all `t` |

**If not:** stop, send me the state-check rows and the error. Common: `unsafe use of new value` on B means 0012
didn't commit first; re-run `prod-0012.sql` alone, then B again.

### 5. Seed

Paste **`deploy/prod-seed.sql`**, run (upserts only; safe to re-run). Then paste **`deploy/prod-seed-status.sql`**, run.
**Expected:** every row `ok = true` except `real treasure set` (`warn`, set later with `deploy/set-treasure.sql`).
That covers the config rows (event days, activities, awards, questions) and **no demo people**.
**If not:** send me the rows with `ok = false`.

### 6. Admin emails

Replace both `<EMAIL>` placeholders with your two organiser addresses, then run:

```sql
-- [S6] Organisers only. Nobody else can register until the HRMS CSV is imported.
insert into public.people (email, name, role_level, source) values
  (lower(btrim('<EMAIL>')), 'Organiser 1', 'ic', 'manual'),
  (lower(btrim('<EMAIL>')), 'Organiser 2', 'ic', 'manual')
on conflict (email) do nothing;
select email, source from public.people order by email;
```

**Expected:** exactly your two addresses, `source = manual`. **If** the error says `violates check constraint`: an
address has a typo (it must look like `name@domain.tld`).

### 7. Final verification (read-only)

Paste **`deploy/sql/prod-final-check.sql`**, run.
**Expected:** one row: `ok (warn: real treasure set)` before the treasure is set, `ok` after.
**If not:** it lists each failure as `step name: detail`; send me that text.
