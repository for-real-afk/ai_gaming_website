import 'server-only';
// The one admin check. Every /admin page and every admin API route calls this on the server; the UI hiding admin links
// is cosmetic. Admins are the emails in ADMIN_EMAILS (see adminEmails in lib/breaker/team.ts). Pages: page-guard.ts.
import { BreakerError } from '@/lib/breaker/service';
import { currentPlayer, type Player } from '@/lib/breaker/team';
import { LIMITS, rateLimit } from '@/lib/rateLimit';

/** API routes: 401 signed out, 403 not an admin. */
export async function requireAdmin(): Promise<Player> {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
  return p;
}

/** Admin writes (POST / PUT / PATCH / DELETE): requireAdmin, then 30 a minute per organiser. */
export async function requireAdminWrite(): Promise<Player> {
  const p = await requireAdmin();
  rateLimit(`admin-write:${p.realKey ?? p.playerKey}`, LIMITS.adminWrite.max, LIMITS.adminWrite.windowMs, 'Too many admin changes in a minute. Wait a moment.');
  return p;
}
