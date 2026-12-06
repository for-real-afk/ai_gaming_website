/** Headers for a game write: JSON plus a fresh Idempotency-Key (the server replays the first answer for a retried key). */
export const writeHeaders = (): Record<string, string> => ({ 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() });
