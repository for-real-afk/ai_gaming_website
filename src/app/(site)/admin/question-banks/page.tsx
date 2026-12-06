// Organisers only: every game's question bank (§10), plus Hot Seat bank import (CSV/JSON → preview + validation report →
// new bank version) and the active-bank switch.
import { requireAdminPage } from '@/lib/admin/page-guard';
import { GameBanks, QuestionBanks, type BankRow } from '@/components/admin/QuestionBanks';
import { defaultDeps } from '@/lib/breaker/service';
import { CHALLENGE_QUESTIONS } from '@/lib/challenge/questions';
import { QUESTIONS as ESCAPE_QUESTIONS } from '@/lib/escape/questions';
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS } from '@/lib/hotseat/bank';

/** The banks the games play from right now (Breaker from its store, so Supabase shows the seeded table). */
async function gameBanks(): Promise<Record<string, BankRow[]>> {
  const breaker = await defaultDeps().store.listQuestions();
  return {
    'Agent Breaker': breaker.map((q) => ({ id: q.id, group: `${q.category} · level ${q.difficulty}`, question: q.question, answer: q.canonicalAnswer, options: q.options.join(' | ') })),
    'Midnight at the Lab': ESCAPE_QUESTIONS.map((q) => ({ id: q.id, group: `Room ${q.room}`, question: q.question, answer: [q.canonical, ...q.variants].join(' / '), options: '' })),
    'Daily AI challenge': CHALLENGE_QUESTIONS.map((q) => ({
      id: q.id,
      group: `Day ${q.day} · ${q.type}`,
      question: q.evidence ? `${q.evidence}
${q.prompt}` : q.prompt,
      answer: q.options?.find((o) => o.id === q.answer)?.text ?? q.answer,
      options: (q.options ?? []).map((o) => o.text).join(' | '),
    })),
  };
}

export const dynamic = 'force-dynamic';

export default async function QuestionBanksPage() {
  await requireAdminPage();
  return (
    <>
      <QuestionBanks required={[...REQUIRED_COLUMNS]} optional={[...OPTIONAL_COLUMNS]} />
      <GameBanks banks={await gameBanks()} />
    </>
  );
}
