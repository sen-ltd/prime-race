// node tools/zonewalk.mts <name> <race id> <anchor x> <hi>
// (anchor = a checkpoint x, or "before:<x>" = the end of the last chunk below x)
// Independent recheck of one zone: a plain odd-only byte sieve (no wheel, no bitsets, no
// block skipping) walks every prime in (anchor, hi], starting from the run's exact class
// counts at the checkpoint x = anchor. Prints the primes with D > 0, the max lead and the
// band events, to compare with the pipeline.
import { readFileSync, writeFileSync } from 'node:fs';
import { RACES, piQ, simplePrimes } from '../src/race.ts';

const [name, id, a, h] = process.argv.slice(2);
const hi = Number(h);
let anchor = a.startsWith('before:') ? 0 : Number(a);
const rc = RACES.find((r) => r.id === id)!;
let cp: { x: number; counts: number[] } | undefined;
for (const line of readFileSync(`runs/${name}.parts.jsonl`, 'utf8').split('\n')) {
  if (!line) continue;
  const o = JSON.parse(line);
  if (a.startsWith('before:')) {
    const end = o.out.x1 - 1;
    if (end < Number(a.slice(7)) && end > anchor) { anchor = end; cp = { x: end, counts: o.out.counts }; }
  } else for (const c of o.out.checkpoints) if (c.x === anchor) cp = c;
}
if (!cp) throw new Error('no checkpoint at anchor');
let D = piQ(cp.counts, rc.q, rc.a, anchor) - piQ(cp.counts, rc.q, rc.b, anchor);
const small = simplePrimes(Math.floor(Math.sqrt(hi)) + 1).slice(1); // odd primes
const SEG = 1 << 22; // odd numbers per segment
const seg = new Uint8Array(SEG);
let pos = 0, max = 0, argmax = 0, first = 0, last = 0, band = 0;
const firstPos: number[] = [];
const t0 = performance.now();
let lo = anchor + 1; if (lo % 2 === 0) lo++;
for (; lo <= hi; lo += 2 * SEG) {
  seg.fill(0);
  const top = Math.min(hi, lo + 2 * SEG - 1);
  for (const p of small) {
    if (p * p > top) break;
    let m = Math.max(p * p, Math.ceil(lo / p) * p);
    if (m % 2 === 0) m += p;
    for (let i = (m - lo) / 2; i < SEG; i += p) seg[i] = 1;
  }
  for (let i = 0; i < SEG; i++) {
    const n = lo + 2 * i;
    if (n > top) break;
    if (seg[i]) continue;
    const r = n % rc.q;
    if (r === rc.a) D++; else if (r === rc.b) D--;
    if (D > 0) { pos++; if (!first) first = n; last = n; if (firstPos.length < 20000) firstPos.push(n); if (D > max) { max = D; argmax = n; } }
    if (D >= -2 && D <= 2) band++;
  }
}
const out = { id, anchor, hi, Dend: D, pos, max, argmax, first, last, band, seconds: Math.round((performance.now() - t0) / 1000) };
console.log(JSON.stringify(out));
writeFileSync(`runs/zonewalk-${id.replace(/[:,]/g, '_')}-${anchor}.json`, JSON.stringify({ ...out, firstPos }));
