import 'server-only';
// §10 audit log: every organiser action that changes data or points (0021 audit_log). Mock: memory.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown>;
}

const g = globalThis as unknown as { __audit?: AuditEntry[] };
const mem = (g.__audit ??= []);
const MAX_READ = 500;

export async function audit(actor: string, action: string, target: string | null, detail: Record<string, unknown> = {}): Promise<void> {
  if (!IS_SUPABASE) {
    mem.unshift({ id: mem.length + 1, at: new Date().toISOString(), actor, action, target, detail });
    return;
  }
  const { error } = await serviceClient().from('audit_log').insert({ actor, action, target, detail });
  if (error) throw new Error(`audit: ${error.message}`);
}

export interface AuditFilter {
  /** Exact action ("user.disable"). */
  action?: string;
  /** Action type: the part before the dot ("user" → user.*). */
  type?: string;
  actor?: string;
  /** ISO instants, inclusive. */
  from?: string;
  to?: string;
  limit?: number;
}

/** Newest first. Read-only: nothing edits or deletes audit rows (0021 grants service_role select + insert only). */
export async function auditLog(filter: AuditFilter = {}): Promise<AuditEntry[]> {
  const limit = Math.min(filter.limit ?? 200, MAX_READ);
  const { action, type, actor, from, to } = filter;
  if (!IS_SUPABASE)
    return mem
      .filter((e) => (!action || e.action === action) && (!type || e.action.startsWith(`${type}.`)) && (!actor || e.actor === actor) && (!from || e.at >= from) && (!to || e.at <= to))
      .slice(0, limit);
  let q = serviceClient().from('audit_log').select('id, at, actor, action, target, detail').order('at', { ascending: false }).limit(limit);
  if (action) q = q.eq('action', action);
  if (type) q = q.like('action', `${type.replace(/[%_\\]/g, '')}.%`);
  if (actor) q = q.eq('actor', actor);
  if (from) q = q.gte('at', from);
  if (to) q = q.lte('at', to);
  const { data, error } = await q;
  if (error) throw new Error(`audit log: ${error.message}`);
  return (data ?? []) as AuditEntry[];
}
