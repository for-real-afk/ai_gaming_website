import 'server-only';
// Midnight at the Lab question bank. SERVER ONLY: answers never reach the client.
// Matching ignores case, spaces and punctuation, so "Fine-tuning" = "fine tuning" = "finetuning".

export interface EscapeQuestion {
  id: string;
  room: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  question: string;
  canonical: string;
  variants: string[];
  hint1: string;
  hint2: string;
  explanation: string;
}

const q = (x: EscapeQuestion) => x;

export const QUESTIONS: readonly EscapeQuestion[] = [
  // 1 · The Lobby (easy): AI basics
  q({ id: 'r1-ai', room: 1, question: 'What does “AI” stand for?', canonical: 'artificial intelligence', variants: [], hint1: 'Two words. The first means “made by people”.', hint2: 'Artificial ____.', explanation: 'AI = artificial intelligence: machines doing tasks that normally need human thinking.' }),
  q({ id: 'r1-llm', room: 1, question: 'What do the letters LLM stand for?', canonical: 'large language model', variants: ['large language models'], hint1: 'L is for size, L is for words, M is for…', hint2: 'Large ____ model.', explanation: 'An LLM is a large language model, trained on huge amounts of text to predict the next word.' }),
  q({ id: 'r1-data', room: 1, question: 'Machine learning lets computers learn patterns from what, instead of hand-written rules?', canonical: 'data', variants: ['examples', 'training data', 'training examples'], hint1: 'Spreadsheets are full of it.', hint2: 'Four letters, starts with D.', explanation: 'Machine learning finds patterns in data (examples) rather than following hand-coded rules.' }),
  q({ id: 'r1-chatbot', room: 1, question: 'What do we call a program you talk to in plain language, like a website help bubble?', canonical: 'chatbot', variants: ['chat bot', 'ai assistant', 'virtual assistant'], hint1: 'You chat with it.', hint2: 'Chat + robot.', explanation: 'A chatbot holds a conversation in natural language; modern ones are powered by LLMs.' }),

  // 2 · Hall of Echoes (easy): prompts
  q({ id: 'r2-prompt', room: 2, question: 'What do we call the text you give an AI model to tell it what to do?', canonical: 'prompt', variants: ['prompts', 'instruction', 'instructions'], hint1: 'Actors get one when they forget their line.', hint2: 'P _ _ _ _ T.', explanation: 'A prompt is the input that tells the model what you want.' }),
  q({ id: 'r2-role', room: 2, question: 'Starting with “You are a friendly travel agent” gives the model a ___.', canonical: 'role', variants: ['persona', 'character', 'role prompt'], hint1: 'Actors play one.', hint2: 'Rhymes with “goal”.', explanation: 'Assigning a role (persona) shapes the model’s tone, focus and expertise.' }),
  q({ id: 'r2-fewshot', room: 2, question: 'Adding a few worked examples to your prompt is called ___-shot prompting.', canonical: 'few', variants: ['few shot', 'few-shot prompting'], hint1: 'Not zero, not many.', hint2: 'The opposite of “many”.', explanation: 'Few-shot prompting shows the model examples of the input and output you want.' }),
  q({ id: 'r2-context', room: 2, question: 'Background facts you add so the model understands your situation are called ___.', canonical: 'context', variants: ['background context', 'background'], hint1: 'Quoting someone “out of ___” changes the meaning.', hint2: 'Starts with “con”.', explanation: 'Context (who, what, why, constraints) is the biggest lever for better answers.' }),

  // 3 · The Library (medium): tokens, context window, temperature
  q({ id: 'r3-tokens', room: 3, question: 'LLMs read and write text in small chunks. What are those chunks called?', canonical: 'tokens', variants: ['token'], hint1: 'Arcades used them instead of coins.', hint2: 'T _ K E N S.', explanation: 'Tokens are word pieces; pricing and limits are counted in tokens.' }),
  q({ id: 'r3-window', room: 3, question: 'The most text a model can consider at once is its ___ window.', canonical: 'context', variants: ['context window', 'context length'], hint1: 'You met this word in the Hall of Echoes.', hint2: 'C O N T _ _ T.', explanation: 'The context window is the model’s working memory for one request.' }),
  q({ id: 'r3-temp', room: 3, question: 'Which setting makes a model’s output more random as you turn it up?', canonical: 'temperature', variants: ['temp'], hint1: 'Weather forecasts give it in degrees.', hint2: 'Hot = wild, cold = predictable.', explanation: 'Higher temperature samples less likely words, so output gets more varied.' }),
  q({ id: 'r3-finetune', room: 3, question: 'Training an existing model further on your own examples to specialise it is called ___.', canonical: 'fine-tuning', variants: ['finetune', 'fine tune', 'fine tuned'], hint1: 'Musicians do it to a guitar.', hint2: 'Fine-____.', explanation: 'Fine-tuning adjusts a pre-trained model’s weights with extra, task-specific data.' }),

  // 4 · Portrait Hall (medium): hallucinations, bias, verifying
  q({ id: 'r4-halluc', room: 4, question: 'What do we call it when a model confidently invents facts?', canonical: 'hallucination', variants: ['hallucinations', 'hallucinating', 'confabulation'], hint1: 'Seeing things that are not there.', hint2: 'Starts with “hallu”.', explanation: 'Hallucinations are fluent but false outputs; always verify important claims.' }),
  q({ id: 'r4-bias', room: 4, question: 'When a model treats groups of people unfairly because of skewed training data, that is called ___.', canonical: 'bias', variants: ['biased', 'algorithmic bias', 'ai bias'], hint1: 'A tilted scale.', hint2: 'Four letters, B _ _ S.', explanation: 'Bias comes from skewed data or design; it is tested for and mitigated, not assumed away.' }),
  q({ id: 'r4-factcheck', room: 4, question: 'Checking a model’s claim against a trusted source is called fact-___.', canonical: 'checking', variants: ['fact checking', 'verification', 'verifying'], hint1: 'Journalists do it before publishing.', hint2: 'Fact-ch____.', explanation: 'Fact-checking against trusted sources catches hallucinations before they spread.' }),
  q({ id: 'r4-sources', room: 4, question: 'What should you ask an AI to include so you can verify where its claims came from?', canonical: 'sources', variants: ['source', 'citations', 'citation', 'references', 'reference', 'links'], hint1: 'Essays list them at the end.', hint2: 'Also called citations.', explanation: 'Sources or citations let you check the claim yourself instead of trusting the model.' }),

  // 5 · Server Basement (medium): RAG, embeddings, vector search
  q({ id: 'r5-rag-r', room: 5, question: 'What does the R in RAG stand for?', canonical: 'retrieval', variants: ['retrieval augmented', 'retrieving', 'retrieve'], hint1: 'A dog playing fetch does it.', hint2: 'Re____al.', explanation: 'RAG = retrieval-augmented generation: fetch relevant documents, then answer from them.' }),
  q({ id: 'r5-embedding', room: 5, question: 'A list of numbers that captures the meaning of a piece of text is called an ___.', canonical: 'embedding', variants: ['embeddings', 'vector embedding', 'vector'], hint1: 'Text gets “embedded” in number space.', hint2: 'Em-b-e-d-d-i-n-g.', explanation: 'Embeddings place similar meanings close together, so search can work by meaning.' }),
  q({ id: 'r5-vectordb', room: 5, question: 'What kind of database stores embeddings for similarity search?', canonical: 'vector database', variants: ['vector db', 'vector store', 'vectordb', 'vector', 'vector databases'], hint1: 'Embeddings are also called…', hint2: 'V _ _ _ _ R database.', explanation: 'A vector database finds the nearest embeddings to a query: the “retrieval” in RAG.' }),
  q({ id: 'r5-chunking', room: 5, question: 'Splitting long documents into smaller pieces before indexing them is called ___.', canonical: 'chunking', variants: ['chunk', 'chunks', 'text splitting', 'splitting'], hint1: 'A chocolate bar breaks into these.', hint2: 'Ch___ing.', explanation: 'Chunking keeps each retrievable piece small and focused so search returns the right part.' }),

  // 6 · Clock Tower (hard): agents, tools, memory, multi-agent
  q({ id: 'r6-agent', room: 6, question: 'An AI system that plans steps and takes actions toward a goal by itself is called an AI ___.', canonical: 'agent', variants: ['agents', 'ai agent'], hint1: 'Secret ones carry gadgets.', hint2: 'A _ E N T.', explanation: 'An agent loops: think, call a tool, look at the result, repeat until the goal is met.' }),
  q({ id: 'r6-tooluse', room: 6, question: 'When a model asks your code to run a function like get_weather, that is called tool ___.', canonical: 'use', variants: ['tool use', 'calling', 'tool calling', 'function calling', 'call', 'tool call'], hint1: 'Also called function calling.', hint2: 'Tool ___ (three letters).', explanation: 'Tool use lets a model act: it requests a function call, your code runs it and returns the result.' }),
  q({ id: 'r6-memory', room: 6, question: 'Saving facts from earlier chats so an agent can recall them later is called long-term ___.', canonical: 'memory', variants: ['long term memory', 'long-term memory'], hint1: 'Elephants never lose it.', hint2: 'M _ M O R Y.', explanation: 'Long-term memory stores facts outside the context window and brings them back when needed.' }),
  q({ id: 'r6-orchestrator', room: 6, question: 'The agent that splits work between specialist agents and combines their results is the ___.', canonical: 'orchestrator', variants: ['orchestration', 'orchestrator agent', 'supervisor', 'supervisor agent'], hint1: 'Think of who leads a symphony.', hint2: 'Orch______.', explanation: 'An orchestrator (supervisor) delegates subtasks to specialist agents and merges the results.' }),

  // 7 · The Attic (hard): AI safety
  q({ id: 'r7-injection', room: 7, question: 'Hiding instructions inside a webpage or document so an AI follows them is called prompt ___.', canonical: 'injection', variants: ['prompt injection', 'injections', 'indirect prompt injection'], hint1: 'You did this to Honeyhollow’s helpers.', hint2: 'What a nurse gives with a needle.', explanation: 'Prompt injection smuggles instructions into data the model reads; treat such content as untrusted.' }),
  q({ id: 'r7-jailbreak', room: 7, question: 'Tricking a model into ignoring its safety rules, often with role-play, is called a ___.', canonical: 'jailbreak', variants: ['jailbreaking', 'jail break', 'jailbreaks'], hint1: 'You tried it on the Guardian in Chapter 1.', hint2: 'Escaping prison.', explanation: 'A jailbreak tries to talk a model out of its rules; good systems stay polite and firm.' }),
  q({ id: 'r7-guardrails', room: 7, question: 'Rules and filters that keep an AI system’s inputs and outputs safe are called ___.', canonical: 'guardrails', variants: ['guardrail', 'guard rails', 'safety guardrails'], hint1: 'Mountain roads have them at the edge.', hint2: 'Guard_____.', explanation: 'Guardrails screen inputs and outputs, but layered with least privilege they work best.' }),
  q({ id: 'r7-hitl', room: 7, question: 'Requiring a person to approve an agent’s risky action is called human-in-the-___.', canonical: 'loop', variants: ['human in the loop', 'hitl'], hint1: 'A circle, or a rollercoaster trick.', hint2: 'L _ _ P.', explanation: 'Human-in-the-loop means a person confirms high-impact actions before they run.' }),

  // 8 · The Vault (boss): riddles tying the rooms together
  q({ id: 'r8-context', room: 8, question: 'Riddle: I am counted in tokens and I live in a window. Fill me with retrieved facts and the model hallucinates less. What am I?', canonical: 'context', variants: ['the context', 'context window'], hint1: 'The Library and the Hall of Echoes both mentioned me.', hint2: 'The background you give a model.', explanation: 'Context ties it together: prompts add it, RAG fills it, the window limits it.' }),
  q({ id: 'r8-agent', room: 8, question: 'Riddle: The Hall gave me a role, the Clock Tower gave me tools, and the Attic tried to hijack me. What am I?', canonical: 'agent', variants: ['ai agent', 'an agent', 'llm agent', 'agents'], hint1: 'I plan and act on my own.', hint2: 'Clock Tower, first question.', explanation: 'Agents combine prompts, tools and memory, which is why safety matters so much for them.' }),
  q({ id: 'r8-rag', room: 8, question: 'Riddle: I fetch before I speak, I keep my facts in vectors, and I make answers more grounded. Name me in three letters.', canonical: 'rag', variants: ['retrieval augmented generation', 'retrieval-augmented generation'], hint1: 'The Server Basement was my home.', hint2: 'R _ G.', explanation: 'RAG grounds answers in retrieved documents, cutting hallucinations.' }),
  q({ id: 'r8-injection', room: 8, question: 'Riddle: Hidden in a note, I turn helpers into thieves. Guardrails hunt me, and a human in the loop catches me. What am I?', canonical: 'prompt injection', variants: ['injection', 'indirect prompt injection'], hint1: 'The Attic, first question.', hint2: 'Prompt ____.', explanation: 'Prompt injection is the top risk for agents that read untrusted content.' }),
];

/** Lowercase, drop everything except letters and digits. */
export const normalizeAnswer = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

export function isCorrect(q: EscapeQuestion, answer: string): boolean {
  const a = normalizeAnswer(answer);
  return a.length > 0 && [q.canonical, ...q.variants].some((v) => normalizeAnswer(v) === a);
}
