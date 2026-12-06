import 'server-only';
import { notFound } from 'next/navigation';
import { currentPlayer, type Player } from '@/lib/breaker/team';

/** Admin pages: a 404 for everyone who isn't an admin (doesn't reveal that the page exists). API routes: guard.ts. */
export async function requireAdminPage(): Promise<Player> {
  const p = await currentPlayer();
  if (!p?.isAdmin) notFound();
  return p;
}
