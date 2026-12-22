// node tools/race.mts <N> [workers] [name]
// Parallel pipeline: chunks of P positions per wheel class are sieved in any order;
// each is walked as soon as all earlier chunks have been counted. Results stream to
// runs/<name>.parts.jsonl (one line per chunk, resumable).
import { Worker } from 'node:worker_threads';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { NC, RACES, R, positionsFor } from '../src/race.ts';
import { checkpointsUpTo } from './checkpoints.ts';

const N = Number(process.argv[2]);
const W = Number(process.argv[3] ?? 10);
const name = process.argv[4] ?? `race-${N.toExponential().replace('+', '')}`;
const P = 1 << 25;
const K = positionsFor(N);
const C = Math.ceil(K / P);
const cps = checkpointsUpTo(N);
mkdirSync('runs', { recursive: true });
const parts = `runs/${name}.parts.jsonl`;
const rel: (number[] | undefined)[] = new Array(C);
const done = new Set<number>();
if (existsSync(parts)) for (const line of readFileSync(parts, 'utf8').split('\n')) if (line) { const o = JSON.parse(line); rel[o.c] = o.rel; done.add(o.c); }
console.log(`${name}: N = ${N}, ${C} chunks of ${P} positions/class (${(24 * P).toExponential(2)} integers), ${done.size} done, ${W} workers, ${cpus().length} cpus`);
const t0 = performance.now();
const el = () => (performance.now() - t0) / 1000;

const todo: number[] = [];
for (let c = 0; c < C; c++) if (!done.has(c)) todo.push(c);
const waiting = new Map<number, Worker>(); // chunk → worker waiting for 'go'
let nextGo = 0;
const prefix = new Array(NC + 1).fill(0);
let finished = 0, sieveMs = 0, walkMs = 0;
const workers: Worker[] = [];

function smallD(r: number, x: number) {
  const rc = RACES[r];
  let d = 0;
  for (const p of [2, 3]) if (p <= x) { if (p % rc.q === rc.a) d++; else if (p % rc.q === rc.b) d--; }
  return d;
}
function pump() {
  while (nextGo < C && rel[nextGo]) {
    const c = nextGo;
    if (!done.has(c)) {
      const wk = waiting.get(c);
      if (!wk) return;
      waiting.delete(c);
      const k0 = c * P, len = Math.min(P, K - k0);
      const x0 = Math.max(1, 24 * k0), x1 = Math.min(N + 1, 24 * (k0 + len));
      const cnt0 = prefix.slice();
      const D0 = RACES.map((rc, r) => (k0 === 0 ? 0 : smallD(r, x0) + rc.delta.reduce((s, d, j) => s + d * cnt0[j], 0)));
      wk.postMessage({ type: 'go', c, cnt0, D0, cps: cps.filter((x) => x >= x0 && x < x1) });
    }
    for (let j = 0; j < NC; j++) prefix[j] += rel[c]![j];
    if (c === 0) prefix[NC] = 2;
    nextGo++;
  }
}
await new Promise<void>((resolve) => {
  if (!todo.length) return resolve();
  const feed = (wk: Worker) => {
    const c = todo.shift();
    if (c === undefined) return;
    const k0 = c * P;
    wk.postMessage({ type: 'chunk', c, k0, len: Math.min(P, K - k0) });
  };
  for (let w = 0; w < Math.min(W, todo.length); w++) {
    const wk = new Worker(new URL('./race-worker.mts', import.meta.url), { workerData: { N, P } });
    wk.on('error', (e) => { console.error('worker error', e); process.exit(1); });
    wk.on('message', (m: any) => {
      if (m.type === 'counts') { rel[m.c] = m.rel; waiting.set(m.c, wk); pump(); return; }
      appendFileSync(parts, JSON.stringify({ c: m.c, rel: m.rel, out: m.out, ms: m.ms.map(Math.round) }) + '\n');
      done.add(m.c); finished++; sieveMs += m.ms[0]; walkMs += m.ms[1];
      if (finished % 50 === 0 || done.size === C) {
        const rate = finished / el();
        console.log(`  ${done.size}/${C} chunks (x ≈ ${(24 * P * done.size).toExponential(2)}), ${el().toFixed(0)} s, eta ${((C - done.size) / rate / 60).toFixed(1)} min, sieve ${(sieveMs / finished / 1000).toFixed(2)} s/chunk, walk ${(walkMs / finished / 1000).toFixed(2)} s/chunk`);
      }
      if (done.size === C) resolve(); else feed(wk);
    });
    workers.push(wk);
    feed(wk);
  }
  pump();
});
for (const wk of workers) await wk.terminate();
console.log(`done ${N}: ${el().toFixed(0)} s`);
void R;
