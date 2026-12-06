/** Runs once when the server boots: refuse to start on a bad environment (src/env.ts). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { assertEnv } = await import('./env');
  try {
    assertEnv();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
