// Prints one line per Lighthouse JSON: node perf/lighthouse/summary.cjs perf/lighthouse/after-*.json
for (const f of process.argv.slice(2)) {
  const r = require(require('path').resolve(f));
  if (r.runtimeError) { console.log(f, 'runtimeError', r.runtimeError.code); continue; }
  const a = r.audits;
  const js = a['resource-summary']?.details?.items?.find((i) => i.resourceType === 'script')?.transferSize ?? NaN;
  console.log(f.replace(/.*\//, ''), 'score', r.categories.performance.score, 'LCP', a['largest-contentful-paint'].displayValue,
    'TBT', a['total-blocking-time'].displayValue, 'CLS', a['cumulative-layout-shift'].displayValue, 'JS', Math.round(js / 1024) + 'KB');
}
