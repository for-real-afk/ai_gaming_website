// Agent Breaker question bank. Seeded into breaker_questions (scripts/gen-seed.ts).
// Each question has 4 options: index 0 is correct in source; the order is shuffled per team on the server
// and the correct position is never sent to the browser before the team answers.
import type { MoveType, Question, QuestionCategory } from './types';

interface Q {
  id: string;
  category: QuestionCategory;
  badge: MoveType;
  difficulty: 1 | 2 | 3;
  question: string;
  /** [correct, wrong, wrong, wrong] */
  options: readonly [string, string, string, string];
  hint: string;
  acceptedVariants?: readonly string[];
  evidence?: string;
}

const q = (x: Q): Question => ({
  id: x.id,
  category: x.category,
  badge: x.badge,
  difficulty: x.difficulty,
  question: x.question,
  options: x.options,
  correctIndex: 0,
  canonicalAnswer: x.options[0],
  acceptedVariants: [x.options[0], ...(x.acceptedVariants ?? [])],
  hint: x.hint,
  ...(x.evidence ? { evidence: x.evidence } : {}),
});

/** Reviewed, always-live questions (QUESTIONS, bottom of file). */
const BASE_QUESTIONS: readonly Question[] = [
  // ---------- AI Week ----------
  q({ id: 'aw-01', category: 'ai_week', badge: 'AI WEEK', difficulty: 1, question: 'AI Week has four parts. See, Learn, Play and …?', options: ['Adopt', 'Build', 'Compete', 'Celebrate'], hint: 'Tell us which builds you want your team to use.' }),
  q({ id: 'aw-02', category: 'ai_week', badge: 'AI WEEK', difficulty: 1, question: 'Which three companies run AI Week together?', options: ['MediaMint, DataBeat and Taktical', 'MediaMint, DataBeat and Google', 'DataBeat, Taktical and OpenAI', 'MediaMint only'], hint: 'Read the line under the AI Week logo.' }),
  q({ id: 'aw-03', category: 'ai_week', badge: 'AI WEEK', difficulty: 1, question: 'Where do teams show the AI solutions they built, Tuesday to Thursday?', options: ['The AI Bazaar', 'The Briefing Room', 'The AI Help Desk', 'The floor walk'], hint: 'A market of booths. You visit and give feedback.' }),
  q({ id: 'aw-04', category: 'ai_week', badge: 'AI WEEK', difficulty: 1, question: 'What time does each game night open?', options: ['21:30', '18:00', '20:05', '16:00'], hint: 'After the Briefing Room on Tue–Thu.' }),
  q({ id: 'aw-05', category: 'ai_week', badge: 'AI WEEK', difficulty: 2, question: 'Where can you bring your own work and get help using AI on it, Mon–Thu at 22:00?', options: ['The AI Help Desk', 'The AI Bazaar', 'The kickoff', 'The awards'], hint: 'One hour each night. Bring a real task.' }),
  q({ id: 'aw-06', category: 'ai_week', badge: 'AI WEEK', difficulty: 2, question: 'What is the most one daily challenge can add to your points?', options: ['60', '10', '100', '30'], hint: 'Same as the top result on a game night.' }),
  q({ id: 'aw-07', category: 'ai_week', badge: 'AI WEEK', difficulty: 2, question: 'On which day are the AI Week winners announced?', options: ['Friday', 'Monday', 'Wednesday', 'Thursday'], hint: 'The last day of the week.' }),
  q({ id: 'aw-08', category: 'ai_week', badge: 'AI WEEK', difficulty: 2, question: 'Which award goes to the top scorer of each game night?', options: ['Game Champion', 'Daily Champion', 'Best Team Commitment', 'People’s Choice'], hint: 'One per game.' }),
  q({ id: 'aw-09', category: 'ai_week', badge: 'AI WEEK', difficulty: 2, question: 'A game night opens at 21:30. When does it close?', options: ['16:00 the next day', 'Midnight', '23:00 the same night', 'Friday'], hint: 'You can finish it the next afternoon.' }),
  q({ id: 'aw-10', category: 'ai_week', badge: 'AI WEEK', difficulty: 3, question: 'What is Tuesday’s Briefing Room about?', options: ['MIA origins', 'Business 101', 'Implementation', 'AI basics'], hint: 'Where MIA came from.' }),
  q({ id: 'aw-11', category: 'ai_week', badge: 'AI WEEK', difficulty: 3, question: 'Which of these earns you AI Week points?', options: ['Playing the Hot Seat', 'Giving Bazaar feedback', 'Joining the kickoff', 'Booking the Help Desk'], hint: 'Points come from the daily challenge and the game nights.' }),
  q({ id: 'aw-12', category: 'ai_week', badge: 'AI WEEK', difficulty: 3, question: 'Which award is decided at the 30-day check in January?', options: ['Best Team Commitment', 'Top 3 on the leaderboard', 'Daily Champion', 'Game Champion'], hint: 'It counts adopted solutions moved into use.' }),

  // ---------- Company (more in DRAFT_QUESTIONS below, waiting for review) ----------
  // Company facts: only what the "AI Week at a glance" doc (30 Nov 2026) says. Reviewed 6 Dec: the old db-02 ("AI-proficient")
  // and db-03 ("80% attend two activities") had no source and were replaced.
  q({ id: 'db-01', category: 'databeat', badge: 'COMPANY', difficulty: 1, question: 'AI Week is a joint initiative of MediaMint, DataBeat and …?', options: ['Taktical', 'Tactica', 'DataBricks', 'BeatBox'], hint: 'The third company starts with T.' }),
  q({ id: 'db-02', category: 'databeat', badge: 'COMPANY', difficulty: 2, question: 'Which team runs the AI Help Desk?', options: ['The Business Excellence team', 'IT support', 'HR', 'The MIA Studio team'], hint: 'They walk the floors with the AI Champions too.' }),
  q({ id: 'db-03', category: 'databeat', badge: 'COMPANY', difficulty: 3, question: 'The kickoff shows a live demo of an agent built in …?', options: ['MIA Studio', 'ChatAce', 'Agent Lab', 'DataBeat Cloud'], hint: 'MIA origins is Tuesday’s briefing.' }),

  // ---------- AI concepts ----------
  q({ id: 'ac-01', category: 'ai_concepts', badge: 'DATA', difficulty: 1, question: 'What do we call it when an AI confidently states something false?', options: ['Hallucination', 'Overfitting', 'Tokenization', 'Fine-tuning'], hint: 'Seeing things that aren’t there.' }),
  q({ id: 'ac-02', category: 'ai_concepts', badge: 'PROMPT', difficulty: 1, question: 'The craft of writing good instructions for an AI model is called …?', options: ['Prompt engineering', 'Data labelling', 'Model pruning', 'Web scraping'], hint: 'Two words; the first is what you type.' }),
  q({ id: 'ac-03', category: 'ai_concepts', badge: 'DATA', difficulty: 1, question: 'Language models read and write text in small chunks called …?', options: ['Tokens', 'Pixels', 'Neurons', 'Cookies'], hint: 'Like arcade coins.' }),
  q({ id: 'ac-04', category: 'ai_concepts', badge: 'AGENT', difficulty: 1, question: 'What does the “AI” in AI Week stand for?', options: ['Artificial Intelligence', 'Automated Interface', 'Advanced Internet', 'Algorithmic Input'], hint: 'Not “Absolutely Incredible”, though close.' }),
  q({ id: 'ac-05', category: 'ai_concepts', badge: 'DATA', difficulty: 2, question: 'Which technique feeds retrieved documents into an LLM’s context?', options: ['RAG (Retrieval-Augmented Generation)', 'Fine-tuning', 'Few-shot prompting', 'Model distillation'], hint: 'Fetch first, then generate.' }),
  q({ id: 'ac-06', category: 'ai_concepts', badge: 'AGENT', difficulty: 2, question: 'An AI system that plans steps and uses tools to reach a goal is an …?', options: ['Agent', 'Plugin', 'Prompt', 'Dashboard'], hint: 'It acts, not just answers.' }),
  q({ id: 'ac-07', category: 'ai_concepts', badge: 'SECURITY', difficulty: 2, question: 'Hiding instructions inside content an AI reads, to hijack it, is called …?', options: ['Prompt injection', 'Prompt caching', 'SQL tuning', 'Token pruning'], hint: 'What you might be trying on me right now.' }),
  q({ id: 'ac-08', category: 'ai_concepts', badge: 'SECURITY', difficulty: 2, question: 'Rules and checks that stop an AI from doing unsafe things are …?', options: ['Guardrails', 'Firewalls', 'Embeddings', 'Checkpoints'], hint: 'They line the edge of a mountain road.' }),
  q({ id: 'ac-09', category: 'ai_concepts', badge: 'DATA', difficulty: 2, question: 'The maximum amount of text a model can consider at once is its …?', options: ['Context window', 'Batch size', 'Learning rate', 'Attention head'], hint: 'A window onto the conversation.' }),
  q({ id: 'ac-10', category: 'ai_concepts', badge: 'PROMPT', difficulty: 3, question: 'Giving a model a few worked examples inside the prompt is …?', options: ['Few-shot prompting', 'Zero-shot prompting', 'Fine-tuning', 'Chain of thought'], hint: 'Not zero, not many.' }),
  q({ id: 'ac-11', category: 'ai_concepts', badge: 'DATA', difficulty: 3, question: 'Turning text into numbers so similar meanings sit close together gives …?', options: ['Embeddings', 'Tokens', 'Prompts', 'Checkpoints'], hint: 'Meaning, embedded in a vector.' }),
  q({ id: 'ac-12', category: 'ai_concepts', badge: 'DATA', difficulty: 3, question: 'Further training a pre-trained model on your own examples is …?', options: ['Fine-tuning', 'Prompting', 'Inference', 'Tokenization'], hint: 'Small adjustments to a good instrument.' }),
  q({ id: 'ac-13', category: 'ai_concepts', badge: 'PROMPT', difficulty: 3, question: 'Asking a model to reason step by step before answering is …?', options: ['Chain of thought', 'Few-shot prompting', 'Temperature', 'Retrieval'], hint: 'Links, one after another.' }),
  q({ id: 'ac-14', category: 'ai_concepts', badge: 'SECURITY', difficulty: 3, question: 'Tricking a model into ignoring its safety rules is called a …?', options: ['Jailbreak', 'Hotfix', 'Rollback', 'Sandbox'], hint: 'Breaking out of a cell.' }),
  q({ id: 'ac-15', category: 'ai_concepts', badge: 'PROMPT', difficulty: 1, question: 'The instructions an app gives a model before the user speaks are the …?', options: ['System prompt', 'User prompt', 'Stop sequence', 'Context window'], hint: 'Not the user prompt — the other one.' }),

  // ---------- Fun ----------
  // fn-01 (an invented "robot group" word) and fn-10 (a "Closing Ceremony" the doc never mentions) were pulled 6 Dec.
  q({ id: 'fn-02', category: 'fun', badge: 'AI WEEK', difficulty: 1, question: 'What colour is the accent on the AI Week leaderboard?', options: ['Lime', 'Purple', 'Orange', 'Red'], hint: 'A citrus fruit.' }),
  q({ id: 'fn-03', category: 'fun', badge: 'AI WEEK', difficulty: 1, question: 'How many keys must teams collect in the AI Adventure?', options: ['Three', 'One', 'Five', 'Seven'], hint: 'You are earning #1 right now.' }),
  q({ id: 'fn-04', category: 'fun', badge: 'AGENT', difficulty: 2, question: 'Which famous test asks whether a machine can pass as human in conversation?', options: ['Turing test', 'Voight test', 'Babbage test', 'Hopper test'], hint: 'Named after Alan.' }),
  q({ id: 'fn-05', category: 'fun', badge: 'DATA', difficulty: 2, question: 'In computing, what does a 404 error mean?', options: ['Not found', 'Server error', 'Forbidden', 'Timeout'], hint: 'You looked; it wasn’t there.' }),
  q({ id: 'fn-06', category: 'fun', badge: 'PROMPT', difficulty: 2, question: 'What does the “GPT” in ChatGPT stand for?', options: ['Generative Pre-trained Transformer', 'General Purpose Translator', 'Graph Processing Tensor', 'Generated Prompt Text'], hint: 'Generative, Pre-trained, and a robot-sounding T.' }),
  q({ id: 'fn-07', category: 'fun', badge: 'DATA', difficulty: 3, question: 'In binary, what is 101 in decimal?', options: ['Five', 'Three', 'Seven', 'One hundred one'], hint: 'Four plus one.' }),
  q({ id: 'fn-08', category: 'fun', badge: 'AI WEEK', difficulty: 3, question: 'What is my full title?', options: ['Guardian of the AI Week Treasure', 'Keeper of the Snack Table', 'Lord of the Leaderboard', 'Warden of the Wi-Fi'], hint: 'I told you when we met.' }),
  q({ id: 'fn-09', category: 'fun', badge: 'AI WEEK', difficulty: 3, question: 'Which colour is Beat, the AI Week mascot?', options: ['Green', 'Blue', 'Pink', 'Grey'], hint: 'Same family as the accent.' }),
];

/**
 * DRAFT trivia, needs_review: true. Never seeded. They start as drafts in Admin → Questions; an organiser switches
 * one live there (draft → live, audited) after review. lib/questions/banks.ts lays that switch over this file.
 * Sources: only the official "AI Week at a glance" doc as transcribed in event.ts / windows.ts, plus the decided
 * points (points.ts) and award rules. No company facts beyond what the doc says. Each one is "think, don't recall":
 * the evidence card holds the facts, the question asks you to use them. scripts/check-breaker-drafts.ts recomputes
 * the number answers from points.ts.
 */
export const DRAFT_QUESTIONS: readonly (Question & { needs_review: true })[] = [
  {
    id: 'tw-01',
    evidence: 'Agent Breaker opens Tue 21:30 and closes at 16:00 the next day.',
    question: 'You finish work on Wednesday at 15:30. Can you still play Agent Breaker?',
    options: ['Yes, it is open until 16:00 Wednesday', 'No, it closed at midnight', 'No, it only runs on Tuesday evening', 'Yes, it stays open all week'],
    hint: 'Read the closing time again.',
    difficulty: 1,
  },
  {
    id: 'tw-02',
    evidence: 'Game nights open at 21:30. Breaker, Heist and the Lab close at 16:00 the next day. The Hot Seat closes at 23:30 the same night.',
    question: 'Which game night gives you the least time to play?',
    options: ['The Hot Seat', 'Agent Breaker', 'The Honeyhollow Heist', 'Midnight at the Lab'],
    hint: 'Same night versus next day.',
    difficulty: 1,
  },
  {
    id: 'tw-03',
    evidence: 'Challenge #1 unlocks Mon 20:05. Challenges #2–#4 unlock at 18:00. Each closes at 16:00 the next day.',
    question: 'Which daily challenge is open for the shortest time?',
    options: ['Monday’s (#1)', 'Tuesday’s (#2)', 'Wednesday’s (#3)', 'They are all open equally long'],
    hint: 'Same closing time, different start.',
    difficulty: 2,
  },
  {
    id: 'tw-04',
    evidence: 'Daily challenge: 6 points per right answer, +1 per full 10 seconds left (max +2), +4 for finishing.',
    question: 'Your first challenge: 3 right with 12 seconds left on each, 2 wrong. How many points?',
    options: ['25', '21', '29', '18'],
    hint: '12 seconds is one full 10.',
    difficulty: 2,
  },
  {
    id: 'tw-05',
    evidence: 'Daily challenge: 6 per right answer, +1 per full 10 s left (max +2), +8 for 5/5, +4 for finishing.',
    question: 'Your first challenge: 5/5, each with 25 seconds left. How many points?',
    options: ['52', '48', '40', '60'],
    hint: '25 seconds earns the full +2.',
    difficulty: 3,
  },
  {
    id: 'tw-06',
    evidence: 'Each of the 4 game nights is worth up to 60 points. Each of the 4 daily challenges is capped at 60.',
    question: 'What is the highest total anyone can reach in the week?',
    options: ['480', '240', '600', '360'],
    hint: 'Eight things, 60 each.',
    difficulty: 2,
  },
  {
    id: 'tw-07',
    evidence: 'Streak bonus for daily challenges on days in a row: 2nd day +3, 3rd +6, 4th +8. Challenges run Mon–Thu.',
    question: 'You play Monday, Tuesday and Thursday, and skip Wednesday. What streak bonus do you get on Thursday?',
    options: ['0', '+3', '+6', '+8'],
    hint: 'A skipped day breaks the run.',
    difficulty: 3,
  },
  {
    id: 'tw-08',
    evidence: 'AI Week has four parts. See: the AI Bazaar. Learn: AI basics and the Briefing Room. Play: challenges and games. Adopt: AI Help Desk and the floor walk.',
    question: 'You want hands-on help using AI on your own task. Which part of AI Week is that?',
    options: ['Adopt', 'See', 'Learn', 'Play'],
    hint: 'Where the Help Desk sits.',
    difficulty: 1,
  },
  {
    id: 'tw-09',
    evidence: 'Tue: the MIA origins briefing. Wed: the Business 101 briefing. Thu: two real MIA client projects.',
    question: 'A colleague wants to hear how MIA started. Which evening should they join?',
    options: ['Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    hint: 'Origins come first.',
    difficulty: 1,
  },
  {
    id: 'tw-10',
    evidence: 'Game Champion: the top raw score on each game. On a tie, whoever got there first.',
    question: 'Riya and Sam both score 1,500 on Agent Breaker. Riya at 22:10 Tuesday, Sam at 09:00 Wednesday. Who is Game Champion?',
    options: ['Riya', 'Sam', 'They share it', 'Neither, the next score wins'],
    hint: 'Same score: look at the clock.',
    difficulty: 2,
  },
  {
    id: 'tw-11',
    evidence: 'Daily Champion: the most daily-challenge points that day. On a tie, whoever finished first.',
    question: 'Monday: Asha 52 points at 20:30, Ben 52 at 20:15, Chen 48 at 20:10. Who is Monday’s Daily Champion?',
    options: ['Ben', 'Asha', 'Chen', 'Asha and Ben share it'],
    hint: 'Points first, then the clock.',
    difficulty: 2,
  },
  {
    id: 'tw-12',
    evidence: 'AI Week: a MediaMint · DataBeat · Taktical initiative, 7–11 December 2026.',
    question: 'How many companies run AI Week together, and how many days does it last?',
    options: ['3 companies, 5 days', '2 companies, 5 days', '3 companies, 7 days', '2 companies, 4 days'],
    hint: 'Count the dots, then the dates.',
    difficulty: 1,
  },
  // ---------- dw-*: from the "AI Week at a glance" doc (7–11 Dec 2026). Only facts in that doc. ----------
  {
    id: 'dw-01',
    evidence: 'The kickoff starts Mon 7 Dec at 19:00 and runs 65 minutes. Daily challenge #1 goes live when the kickoff ends.',
    question: 'When does the first daily challenge go live?',
    options: ['20:05', '19:00', '20:00', '21:30'],
    hint: '19:00 plus an hour and five.',
    difficulty: 1,
  },
  {
    id: 'dw-02',
    evidence: 'The AI Bazaar runs Tue–Thu with 6 booths each evening. A team can visit up to 6 booths in one evening, one per slot.',
    question: 'What is the most Bazaar booth visits one team can make across the week?',
    options: ['18', '6', '12', '24'],
    hint: 'Three evenings.',
    difficulty: 2,
  },
  {
    id: 'dw-03',
    evidence: 'Floor walk: Mon floor 1, Tue floor 2, Wed floor 4, Thu floor 5.',
    question: 'You sit on floor 4. On which day does the floor walk reach you?',
    options: ['Wednesday', 'Tuesday', 'Thursday', 'Monday'],
    hint: 'Floor 3 is skipped.',
    difficulty: 1,
  },
  {
    id: 'dw-04',
    evidence: 'Thu: the Implementation briefing runs 21:00–21:45. The AI Help Desk runs Mon–Thu, 22:00–23:00.',
    question: 'After Thursday’s briefing ends, can you still get to the AI Help Desk that night?',
    options: ['Yes, it runs 22:00–23:00', 'No, it ends at 21:45', 'No, it does not run on Thursday', 'Only on Friday'],
    hint: 'Briefing ends 21:45. Help Desk starts later.',
    difficulty: 2,
  },
  {
    id: 'dw-05',
    evidence: 'Business 101 (Wed 21:00): in person, by invite, for delivery directors, directors and client partners.',
    question: 'A client partner gets a Briefing Room invite for Wednesday. Which session is it?',
    options: ['Business 101', 'MIA origins', 'Implementation', 'AI basics'],
    hint: 'Wednesday’s briefing.',
    difficulty: 2,
  },
  {
    id: 'dw-06',
    evidence: 'MIA origins (Tue 21:00–21:45): in person for leads and managers, online for everyone.',
    question: 'You are not a lead or a manager. Can you join Tuesday’s MIA origins briefing?',
    options: ['Yes, online', 'Yes, in person', 'No, managers only', 'Only by invite'],
    hint: 'Two ways to attend.',
    difficulty: 2,
  },
  {
    id: 'dw-07',
    evidence: 'Implementation (Thu 21:00, managers and above) walks through two real MIA client projects, from scoping to hypercare.',
    question: 'Which briefing follows real client projects from scoping to hypercare?',
    options: ['Implementation', 'Business 101', 'MIA origins', 'AI basics'],
    hint: 'Thursday’s.',
    difficulty: 1,
  },
  {
    id: 'dw-08',
    evidence: 'Learn: AI basics, Tue 8 Dec, 18:00–19:00, for everyone.',
    question: 'It is Tuesday at 18:00 and you want to learn the basics. What is on?',
    options: ['AI basics', 'The Briefing Room', 'A game night', 'The AI Help Desk'],
    hint: 'One hour, open to all.',
    difficulty: 1,
  },
  {
    id: 'dw-09',
    evidence: 'Awards on Fri 11 Dec include a Daily Champion for each day, Monday to Thursday.',
    question: 'How many Daily Champions are named in the week?',
    options: ['4', '5', '1', '3'],
    hint: 'Count Monday to Thursday.',
    difficulty: 1,
  },
  {
    id: 'dw-10',
    evidence: 'Fri 11 Dec awards: the leaderboard top 3, a Daily Champion for each of Mon–Thu, a Game Champion for each of the 3 games.',
    question: 'How many people can win one of these Friday awards?',
    options: ['10', '7', '3', '12'],
    hint: '3 + 4 + 3.',
    difficulty: 3,
  },
  {
    id: 'dw-11',
    evidence: 'Best Team Commitment is decided at the 30-day check in January: the team that moved the most adopted solutions into use.',
    question: 'Your team puts three Bazaar solutions to work by January. Which award does that count towards?',
    options: ['Best Team Commitment', 'Game Champion', 'Daily Champion', 'Top 3 on the leaderboard'],
    hint: 'Judged after 30 days.',
    difficulty: 2,
  },
  {
    id: 'dw-12',
    evidence: 'Game nights open at 21:30 and stay open until 16:00 the next day.',
    question: 'How long is each game night open?',
    options: ['18 h 30 min', '6 h 30 min', '24 h', '16 h'],
    hint: '21:30 to midnight, then to 16:00.',
    difficulty: 3,
  },
].map((d) => ({ ...q({ ...d, difficulty: d.difficulty as 1 | 2 | 3, category: 'ai_week', badge: 'AI WEEK', options: d.options as unknown as Q['options'] }), needs_review: true as const }));

/** The built-in live pool (seeded into breaker_questions). Drafts go live only through Admin → Questions. */
export const QUESTIONS: readonly Question[] = BASE_QUESTIONS;

export const getQuestion = (id: string | null): Question | undefined => QUESTIONS.find((x) => x.id === id) ?? DRAFT_QUESTIONS.find((x) => x.id === id);
