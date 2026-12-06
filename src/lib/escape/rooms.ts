// Midnight at the Lab: the eight rooms (public data; no answers here).
export type Difficulty = 'easy' | 'medium' | 'hard' | 'boss';

/**
 * How a room is played. 'question' = typed answer from the bank (built).
 * 'task' = do-something room, e.g. "fix this bad prompt" (hook only; not built yet).
 */
export type RoomType = 'question' | 'task';

export interface Room {
  number: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  name: string;
  difficulty: Difficulty;
  theme: string;
  type: RoomType;
}

export const ROOMS: readonly Room[] = [
  { number: 1, name: 'The Lobby', difficulty: 'easy', theme: 'AI basics', type: 'question' },
  { number: 2, name: 'Hall of Echoes', difficulty: 'easy', theme: 'Prompts', type: 'question' },
  { number: 3, name: 'The Library', difficulty: 'medium', theme: 'LLM concepts', type: 'question' },
  { number: 4, name: 'Portrait Hall', difficulty: 'medium', theme: 'Hallucinations and bias', type: 'question' },
  { number: 5, name: 'Server Basement', difficulty: 'medium', theme: 'RAG and embeddings', type: 'question' },
  { number: 6, name: 'Clock Tower', difficulty: 'hard', theme: 'Agents and tools', type: 'question' },
  { number: 7, name: 'The Attic', difficulty: 'hard', theme: 'AI safety', type: 'question' },
  { number: 8, name: 'The Vault', difficulty: 'boss', theme: 'Riddles from every room', type: 'question' },
];
