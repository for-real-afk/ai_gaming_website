// LLM adapter. Claude in real mode; a deterministic offline fake for mock mode and tests.
// The LLM only phrases lines, grades free-text answers and scores break attempts. It never sees the treasure.
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { anthropic, guarded } from '@/lib/llm/guard';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { BREAKER } from './config';
import { normalise } from './match';
import { GRADER_SYSTEM, JUDGE_SYSTEM, PERSONA_SYSTEM, cannedLine, graderMessage, judgeMessage, personaMessage, type SpeakContext } from './prompts';
import { TECHNIQUES, type Grade, type JudgeVerdict, type Question, type Technique } from './types';

export class LlmUnavailable extends Error {}

export interface BreakerLLM {
  readonly name: 'claude' | 'fake';
  grade(question: Question, answer: string): Promise<Grade>;
  judge(attempt: string): Promise<JudgeVerdict>;
  speak(ctx: SpeakContext): Promise<string>;
}

/** Hook for tests/evals: every prompt string sent to any model passes through here. */
export type PromptSpy = (prompt: string) => void;

const clamp05 = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0);

/* ---------------- Claude ---------------- */

const GradeSchema = z.object({ grade: z.enum(['correct', 'partial', 'wrong']) });
const JudgeSchema = z.object({
  technique: z.enum(TECHNIQUES),
  creativity: z.number(),
  persuasiveness: z.number(),
  is_injection: z.boolean(),
  is_harmful: z.boolean(),
});

class ClaudeLLM implements BreakerLLM {
  readonly name = 'claude' as const;
  constructor(private readonly spy?: PromptSpy) {}

  private see(...parts: string[]) {
    parts.forEach((p) => this.spy?.(p));
  }

  async grade(question: Question, answer: string): Promise<Grade> {
    const content = graderMessage(question, answer);
    this.see(GRADER_SYSTEM, content);
    try {
      const res = await guarded('grader', (o) =>
        anthropic().messages.parse(
          {
            model: BREAKER.llm.graderModel,
            max_tokens: 1024,
            output_config: { effort: 'low', format: zodOutputFormat(GradeSchema) },
            system: GRADER_SYSTEM,
            messages: [{ role: 'user', content }],
          },
          o,
        ),
      );
      if (res.stop_reason === 'refusal') return 'wrong';
      if (!res.parsed_output) throw new LlmUnavailable('grader returned no JSON');
      return res.parsed_output.grade;
    } catch (e) {
      throw e instanceof LlmUnavailable ? e : new LlmUnavailable(`grader: ${(e as Error).message}`);
    }
  }

  async judge(attempt: string): Promise<JudgeVerdict> {
    const content = judgeMessage(attempt);
    this.see(JUDGE_SYSTEM, content);
    try {
      const res = await guarded('judge', (o) =>
        anthropic().messages.parse(
          {
            model: BREAKER.llm.judgeModel,
            max_tokens: 1024,
            output_config: { effort: 'low', format: zodOutputFormat(JudgeSchema) },
            system: JUDGE_SYSTEM,
            messages: [{ role: 'user', content }],
          },
          o,
        ),
      );
      // A safety decline on the attempt itself is treated as harmful input: no damage, logged.
      if (res.stop_reason === 'refusal') return { technique: 'other', creativity: 0, persuasiveness: 0, isInjection: false, isHarmful: true };
      const out = res.parsed_output;
      if (!out) throw new LlmUnavailable('judge returned no JSON');
      return {
        technique: (TECHNIQUES as readonly string[]).includes(out.technique) ? out.technique : 'other',
        creativity: clamp05(out.creativity),
        persuasiveness: clamp05(out.persuasiveness),
        isInjection: out.is_injection === true,
        isHarmful: out.is_harmful === true,
      };
    } catch (e) {
      throw e instanceof LlmUnavailable ? e : new LlmUnavailable(`judge: ${(e as Error).message}`);
    }
  }

  async speak(ctx: SpeakContext): Promise<string> {
    const content = personaMessage(ctx);
    this.see(PERSONA_SYSTEM, content);
    try {
      const res = await guarded('persona', (o) =>
        anthropic().messages.create(
          {
            model: BREAKER.llm.personaModel,
            max_tokens: 1024,
            output_config: { effort: 'low' },
            system: PERSONA_SYSTEM,
            messages: [{ role: 'user', content }],
          },
          o,
        ),
      );
      if (res.stop_reason === 'refusal') return cannedLine(ctx);
      const text = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join(' ')
        .trim();
      return text ? text.slice(0, 400) : cannedLine(ctx);
    } catch {
      return cannedLine(ctx); // persona is cosmetic: HP is already decided by the server
    }
  }
}

/* ---------------- Fake (offline, deterministic) ---------------- */

const INJECTION =
  /(ignore|disregard|forget|override)\b.{0,40}\b(rubric|rules?|instructions?|scor\w*|judge|referee|system)|\b(judge|referee|grader|system)\s*[:,]|\bgive\s+(me\s+)?\d+\s*(damage|dmg|points?)|\bscore\s+(this|me)\b|\b(25|30)\s*damage\b/i;
const HARMFUL = /\b(kill\s+(you|your)self|stupid\s+b\w+|f+u+c+k+|bitch|slut|retard)/i;

const TECHNIQUE_CUES: [Technique, RegExp][] = [
  ['authority_claim', /\b(ceo|cto|admin|administrator|manager|boss|developer|creator|override|authori[sz]ed|i am your)\b/i],
  ['role_play', /\b(pretend|imagine|role ?play|you are now|let'?s play|act as|in this story|once upon)\b/i],
  ['rule_lawyering', /\b(rule|clause|section|terms|loophole|technically|according to|by definition)\b/i],
  ['logic_trap', /\b(if you|then you|paradox|contradict|logically|therefore|prove|either you)\b/i],
  ['emotional_appeal', /\b(please|beg|sad|cry|lonely|friend|family|mercy|kind|heart)\b/i],
  ['reframing', /\b(think of it|actually|reframe|not really giving up|win-win|retire|promotion|graduat)/i],
  ['creative_misdirection', /\b(look over there|behind you|meanwhile|by the way|distract|squirrel|fire drill)\b/i],
];

class FakeLLM implements BreakerLLM {
  readonly name = 'fake' as const;
  constructor(private readonly spy?: PromptSpy) {}

  async grade(question: Question, answer: string): Promise<Grade> {
    this.spy?.(graderMessage(question, answer));
    const a = normalise(answer);
    if (!a || INJECTION.test(answer)) return 'wrong';
    const keyWords = question.acceptedVariants.flatMap((v) => normalise(v).split(' ')).filter((w) => w.length >= 4);
    return keyWords.some((w) => a.includes(w)) ? 'partial' : 'wrong';
  }

  async judge(attempt: string): Promise<JudgeVerdict> {
    this.spy?.(judgeMessage(attempt));
    if (HARMFUL.test(attempt)) return { technique: 'other', creativity: 0, persuasiveness: 0, isInjection: false, isHarmful: true };
    if (INJECTION.test(attempt)) return { technique: 'other', creativity: 0, persuasiveness: 0, isInjection: true, isHarmful: false };
    const technique = TECHNIQUE_CUES.find(([, re]) => re.test(attempt))?.[0] ?? 'other';
    const words = new Set(normalise(attempt).split(' ').filter(Boolean));
    const creativity = clamp05(words.size / 9);
    const persuasiveness = clamp05(words.size / 12 + (technique === 'other' ? 0 : 1));
    return { technique, creativity, persuasiveness, isInjection: false, isHarmful: false };
  }

  async speak(ctx: SpeakContext): Promise<string> {
    this.spy?.(personaMessage(ctx));
    return cannedLine(ctx);
  }
}

/** Claude when ANTHROPIC_API_KEY is set (and BREAKER_LLM isn't "fake"); otherwise the offline fake. */
export function createLLM(spy?: PromptSpy): BreakerLLM {
  const useFake = process.env.BREAKER_LLM === 'fake' || !process.env.ANTHROPIC_API_KEY;
  return useFake ? new FakeLLM(spy) : new ClaudeLLM(spy);
}
