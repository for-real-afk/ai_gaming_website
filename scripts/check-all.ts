// npm run check:all: typecheck, lint, production build, then every scripts/check-*.ts (4 at a time; the leak check
// scans the fresh build). Prints one line per step and exits 1 if anything failed. deploy/deploy.sh runs this first.
// Don't run it while `next dev` is up: both write .next.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';

/** Tools, not checks: they need arguments or an LLM key. */
const SKIP = new Set(['check-googleable.ts', 'check-all.ts']);
const PARALLEL = 4;
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function run(label: string, cmd: string, args: string[]): Promise<{ label: string; ok: boolean; ms: number; tail: string }> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { shell: process.platform === 'win32', env: process.env });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => {
      const lines = out.trim().split('\n');
      resolve({ label, ok: code === 0, ms: Date.now() - started, tail: (code === 0 ? lines.slice(-1) : lines.slice(-15)).join('\n') });
    });
  });
}

const report = (r: Awaited<ReturnType<typeof run>>) =>
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.label.padEnd(26)} ${(r.ms / 1000).toFixed(0).padStart(4)}s  ${r.ok ? r.tail.slice(0, 90) : '\n' + r.tail}`);

async function main(): Promise<void> {
  const failed: string[] = [];
  for (const [label, args] of [
    ['typecheck', ['tsc', '--noEmit', '-p', '.']],
    ['lint', ['next', 'lint']],
    ['build', ['next', 'build']],
  ] as const) {
    const r = await run(label, npx, [...args]);
    report(r);
    if (!r.ok) {
      console.error(`check:all stopped: ${label} failed`);
      process.exit(1);
    }
  }

  const queue = readdirSync('scripts').filter((f) => /^check-.*\.ts$/.test(f) && !SKIP.has(f)).sort();
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const r = await run(f.replace(/\.ts$/, ''), npx, ['tsx', '--conditions=react-server', `scripts/${f}`]);
      report(r);
      if (!r.ok) failed.push(r.label);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  if (failed.length) {
    console.error(`check:all FAILED: ${failed.join(', ')}`);
    process.exit(1);
  }
  console.log('check:all ok');
}

main();
