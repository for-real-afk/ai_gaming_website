// Builds the organiser review page for the v2 question banks: one HTML file with both games,
// filters, and the "googleable?" result of scripts/check-googleable.ts for every question.
// Run: npx --yes tsx@4.19.2 scripts/gen-review.ts <googleable.json> <out.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { QUESTIONS_V2 as BREAKER } from '../src/lib/breaker/questions.v2';
import { QUESTIONS_V2 as ESCAPE } from '../src/lib/escape/questions.v2';
import { ROOMS } from '../src/lib/escape/rooms';

const [resultsPath, outPath] = process.argv.slice(2);
if (!resultsPath || !outPath) throw new Error('usage: gen-review.ts <googleable.json> <out.html>');
const results = JSON.parse(readFileSync(resultsPath, 'utf8')) as {
  model: string;
  at: string;
  rows: { id: string; without: { answer: string; confident: boolean; correct: boolean }; with: { answer: string; correct: boolean }; verdict: string }[];
};
const byId = new Map(results.rows.map((r) => [r.id, r]));
const LEVEL = ['', 'Early', 'Middle', 'Late'];
// Questions rewritten after the first test run flagged them as too googleable.
const REWRITTEN = new Set(['b2-08', 'b2-09', 'b2-10', 'b2-29', 'b2-30']);

const rows = [
  ...BREAKER.map((b) => ({
    game: 'breaker',
    id: b.id,
    where: `${LEVEL[b.difficulty]} · difficulty ${b.difficulty}`,
    pattern: b.pattern,
    evidence: b.evidence,
    question: b.question,
    answer: b.options[0],
    others: b.options.slice(1).join(' · '),
    hint1: b.hint1,
    hint2: b.hint2,
    lesson: b.lesson,
    est: b.est_seconds,
    rewritten: REWRITTEN.has(b.id),
    test: byId.get(b.id) ?? null,
  })),
  ...ESCAPE.map((e) => {
    const room = ROOMS.find((r) => r.number === e.room);
    return {
      game: 'escape',
      id: e.id,
      where: `Room ${e.room} · ${room?.name ?? ''}`,
      pattern: e.pattern,
      evidence: e.evidence,
      question: e.question,
      answer: e.canonical,
      others: e.variants.join(' · '),
      hint1: e.hint1,
      hint2: e.hint2,
      lesson: e.lesson,
      est: e.est_seconds,
      rewritten: false,
      test: byId.get(e.id) ?? null,
    };
  }),
];

// JSON inside <script>: escape "<" so no text can close the tag.
const data = JSON.stringify({ rows, model: results.model, at: results.at }).replace(/</g, '\\u003c');

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Question bank review</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;600;800&family=JetBrains+Mono&display=swap" rel="stylesheet">
<style>
/* VOICE: an editor's proof sheet, calm and exact.
   IDEA: a pharmacy-style label per question: evidence on the left, contents listed on the right.
   PICTURE: the first-screen summary: pattern mix bars against the 25% cap, and the test verdicts.
   COLOUR and TYPE: white, an emerald block, pale pink for flags; Schibsted Grotesk, mono for evidence.
   LAYOUT: emerald title band with summary, sticky filter row, one card per question, stacking on phones. */
:root{color-scheme:light dark;--bg:light-dark(#fff,#04140d);--ink:light-dark(#101312,#e8f2ec);--muted:light-dark(#56605b,#9fb3a8);--line:light-dark(#dfe5e1,#1d3a2c);--em:light-dark(#00a86b,#2fd197);--emk:light-dark(#fff,#04140d);--pink:light-dark(#ffd6e0,#4a1f2b);--card:light-dark(#f6f8f7,#08201a);--ev:light-dark(#fbfcfb,#061a14);--ans:light-dark(#e6f7ef,#0d3325)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Schibsted Grotesk",system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(24px,4vw,56px) max(5vw,16px)}
.wrap{max-width:1240px;margin:0 auto}
h1{font-weight:800;font-size:clamp(32px,5vw,48px);line-height:1.05;margin:0 0 10px;text-wrap:balance}
.top{background:var(--em);color:var(--emk)}
.lede{max-width:72ch;margin:0}
.sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:20px;margin-top:28px}
.box{background:var(--bg);color:var(--ink);border-radius:10px;padding:18px}
.box h2{font-size:17px;margin:0 0 10px}
.bar{display:grid;grid-template-columns:9.5em minmax(0,1fr) 4.5em;gap:8px;align-items:center;font-size:14px;margin:5px 0}
.track{height:10px;border-radius:5px;background:var(--line);position:relative}
.track i{position:absolute;inset:0 auto 0 0;border-radius:5px;background:var(--em)}.track i.over{background:#d6336c}
.track b{position:absolute;top:-3px;bottom:-3px;left:25%;width:2px;background:var(--ink);opacity:.5}
.bar span:last-child{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.big{font-size:32px;font-weight:800;line-height:1}
.verd{display:flex;gap:22px;flex-wrap:wrap;margin-bottom:6px}
.note{font-size:14px;color:var(--muted);margin:10px 0 0}
.filters{position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line);padding:10px max(5vw,16px);display:flex;flex-wrap:wrap;gap:8px;align-items:center}
button,select{font:inherit;font-size:15px;min-height:44px;padding:6px 14px;border-radius:22px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
button:focus-visible,select:focus-visible{outline:3px solid var(--em);outline-offset:2px}
.count{margin-left:auto;color:var(--muted);font-size:14px}
.cards{display:grid;gap:18px}
.q{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.q.flag{border-color:#d6336c}
.qh{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;padding:12px 16px;background:var(--card);font-size:14px}
.qh b{font-size:15px}.tag{border-radius:4px;padding:1px 8px;background:var(--line)}
.res{margin-left:auto;font-weight:600;white-space:nowrap}.res.ok{color:var(--em)}.res.bad{background:var(--pink);padding:1px 8px;border-radius:4px}
.qb{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
.ev{margin:0;padding:14px 16px;font:13.5px/1.5 "JetBrains Mono",ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;border-right:1px solid var(--line);background:var(--ev)}
dl{margin:0;padding:14px 16px;display:grid;grid-template-columns:7em minmax(0,1fr);gap:6px 12px;font-size:15px}
dt{color:var(--muted)}dd{margin:0}
.qtext{font-weight:600}.ans{background:var(--ans);border-radius:4px;padding:0 6px}
.test{font-size:14px}
@media(max-width:760px){.qb{grid-template-columns:1fr}.ev{border-right:0;border-bottom:1px solid var(--line)}}
@media(max-width:600px){dl{grid-template-columns:1fr;gap:2px}dt{margin-top:8px}.res{margin-left:0}.count{width:100%;margin-left:0}.bar{grid-template-columns:8em minmax(0,1fr) 4.2em}}
</style></head><body>
<header class="band top"><div class="wrap">
<h1>Question bank review: Agent Breaker and Midnight at the Lab</h1>
<p class="lede">Draft v2, “think, don’t recall”: every question is answered from its evidence card. Nothing is seeded yet. Mark up what to change and send it back.</p>
<div class="sum" id="sum"></div>
</div></header>
<nav class="filters" aria-label="Filters">
<button data-game="all" aria-pressed="true">Both games</button><button data-game="breaker" aria-pressed="false">Agent Breaker</button><button data-game="escape" aria-pressed="false">Midnight at the Lab</button>
<select id="pat" aria-label="Pattern"><option value="">All patterns</option></select>
<button id="flagged" aria-pressed="false">Rewritten after test</button>
<span class="count" id="count"></span>
</nav>
<main class="band"><div class="wrap cards" id="cards"></div></main>
<script>
{
const D=${data};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PAT=['evidence_detail','source_over_memory','spot_hallucination','scenario_math','find_injection','judgement','multi_hop'];
const label=p=>p.replace(/_/g,' ');
let game='all',pat='',rew=false;
const sel=document.getElementById('pat');
sel.innerHTML+=PAT.map(p=>'<option value="'+p+'">'+esc(label(p))+'</option>').join('');
function summary(){
  const box=(g,title)=>{const rs=D.rows.filter(r=>r.game===g);
    const bars=PAT.map(p=>{const n=rs.filter(r=>r.pattern===p).length,pc=n/rs.length*100;
      return '<div class="bar"><span>'+esc(label(p))+'</span><span class="track"><i class="'+(pc>25?'over':'')+'" style="width:'+pc+'%"></i><b title="25% cap"></b></span><span>'+n+' · '+Math.round(pc)+'%</span></div>'}).join('');
    const v=k=>rs.filter(r=>(r.test?r.test.verdict:'')===k).length;
    return '<div class="box"><h2>'+esc(title)+' · '+rs.length+' questions</h2><div class="verd"><div><div class="big">'+v('ok')+'</div>pass both checks</div><div><div class="big">'+v('too googleable')+'</div>too googleable</div><div><div class="big">'+v('check answer')+'</div>check answer</div></div><h2 style="margin-top:14px">Pattern mix (line = 25% cap)</h2>'+bars+'</div>'};
  document.getElementById('sum').innerHTML=box('breaker','Agent Breaker')+box('escape','Midnight at the Lab')+
    '<p class="note" style="grid-column:1/-1;color:inherit;opacity:.85">Tested with '+esc(D.model)+' on '+esc(D.at.slice(0,10))+', one run per question: (a) question only, (b) question + evidence. Five Agent Breaker judgement questions were too googleable on the first run; they were rewritten and re-tested.</p>';
}
function card(r){
  const t=r.test;
  const res=!t?'<span class="res bad">not tested</span>':t.verdict==='ok'?'<span class="res ok">✓ passes both checks</span>':'<span class="res bad">'+esc(t.verdict)+'</span>';
  const testLine=t?'(a) no evidence: “'+esc(t.without.answer)+'”, '+(t.without.confident?'confident':'unsure')+', '+(t.without.correct?'right':'wrong')+'<br>(b) with evidence: “'+esc(t.with.answer)+'”, '+(t.with.correct?'right':'wrong'):'';
  return '<article class="q'+(t&&t.verdict!=='ok'?' flag':'')+'"><div class="qh"><b>'+esc(r.id)+'</b><span>'+esc(r.where)+'</span><span class="tag">'+esc(label(r.pattern))+'</span><span>about '+r.est+' s</span>'+(r.rewritten?'<span class="tag">rewritten</span>':'')+res+'</div>'+
    '<div class="qb"><pre class="ev">'+esc(r.evidence)+'</pre><dl>'+
    '<dt>Question</dt><dd class="qtext">'+esc(r.question)+'</dd>'+
    '<dt>Answer</dt><dd><span class="ans">'+esc(r.answer)+'</span></dd>'+
    '<dt>'+(r.game==='breaker'?'Other options':'Also accepted')+'</dt><dd>'+(esc(r.others)||'none')+'</dd>'+
    '<dt>Hint 1</dt><dd>'+esc(r.hint1)+'</dd><dt>Hint 2</dt><dd>'+esc(r.hint2)+'</dd>'+
    '<dt>Lesson</dt><dd>'+esc(r.lesson)+'</dd>'+
    '<dt>Googleable?</dt><dd class="test">'+testLine+'</dd></dl></div></article>';
}
function render(){
  const rs=D.rows.filter(r=>(game==='all'||r.game===game)&&(!pat||r.pattern===pat)&&(!rew||r.rewritten));
  document.getElementById('cards').innerHTML=rs.map(card).join('')||'<p>No questions match these filters.</p>';
  document.getElementById('count').textContent=rs.length+' of '+D.rows.length+' questions';
}
document.querySelectorAll('[data-game]').forEach(b=>b.addEventListener('click',()=>{game=b.dataset.game;document.querySelectorAll('[data-game]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render()}));
sel.addEventListener('change',()=>{pat=sel.value;render()});
const fb=document.getElementById('flagged');fb.addEventListener('click',()=>{rew=!rew;fb.setAttribute('aria-pressed',String(rew));render()});
summary();render();
}
</script></body></html>`;

writeFileSync(outPath, html);
process.stdout.write(`review page: ${rows.length} questions → ${outPath}\n`);
