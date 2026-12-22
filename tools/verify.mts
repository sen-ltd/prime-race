// node tools/verify.mts <N> <name>
// Aggregate the parallel run and check it against the OEIS b-files and the numbers in
// their comments. Writes runs/verify.json (checks) and runs/page.json (data for the page).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { RACES, evD, evP, leaderChanges, piQ, R, runRaces, simplePrimes, zonesFromEvents, type ChunkOut } from '../src/race.ts';
import { aggregate } from './aggregate.ts';

const N = Number(process.argv[2]);
const name = process.argv[3];
const run = aggregate(name, N);
const idx = (id: string) => RACES.findIndex((r) => r.id === id);
const race = (id: string) => run.races[idx(id)];
const bfile = (a: string): number[] =>
  readFileSync(`ref/b${a.slice(1)}.txt`, 'utf8').split('\n').filter((l) => /^\d/.test(l)).map((l) => Number(l.trim().split(/\s+/)[1]));
const fmt = (n: number) => n.toLocaleString('en-US');
type Check = { id: string; what: string; ok: boolean; detail: string };
const checks: Check[] = [];
const check = (id: string, what: string, ok: boolean, detail: string) => { checks.push({ id, what, ok, detail }); console.log(`${ok ? 'OK ' : 'NG '} ${id}: ${detail}`); };

/** Compare our list with a b-file up to N (b-files may stop earlier). */
function compareList(id: string, what: string, ours: number[], a: string, note = '') {
  const ref = bfile(a);
  const lim = Math.min(N, ref[ref.length - 1]);
  const o = ours.filter((p) => p <= lim);
  const r = ref.filter((p) => p <= lim);
  if (!r.length && !o.length) { check(id, what, ours.length === 0, `the first OEIS term is ${fmt(ref[0])}; we find none ≤ ${fmt(N)} either`); return ours; }
  let first = -1;
  for (let i = 0; i < Math.max(o.length, r.length); i++) if (o[i] !== r[i]) { first = i; break; }
  const ok = first < 0;
  check(id, what, ok, ok
    ? `all ${fmt(r.length)} terms ≤ ${fmt(lim)} identical${note}; we have ${fmt(ours.length)} up to ${fmt(N)}, last ${fmt(ours[ours.length - 1] ?? 0)}`
    : `first difference at term ${first + 1}: ours ${o[first]}, OEIS ${r[first]} (${o.length} vs ${r.length} terms)`);
  return ours;
}
const level = (id: string, d: number) => race(id).ev.filter((e) => evD(e) === d).map(evP);
const after = (id: string, d: number) => { const ev = race(id).ev; const out: number[] = []; for (let i = 0; i + 1 < ev.length; i++) if (evD(ev[i]) === d) out.push(evP(ev[i + 1])); return out; };
const cp = (x: number) => run.checkpoints.find((c) => c.x === x);
const pi = (c: number[]) => c.reduce((s, v) => s + v, 0);

// ---------------------------------------------------------------- π(10^k)
{
  const known = [4, 25, 168, 1229, 9592, 78498, 664579, 5761455, 50847534, 455052511, 4118054813, 37607912018, 346065536839];
  const got = known.map((_, k) => cp(10 ** (k + 1))).filter(Boolean).map((c) => pi(c!.counts));
  check('π(10^k)', 'prime counting function, k = 1 … 13', got.every((v, k) => v === known[k]), got.map((v, k) => `π(10^${k + 1}) = ${fmt(v)}`).slice(-3).join(', '));
  const a1 = bfile('A091098'), a3 = bfile('A091099');
  const ok = got.every((_, k) => { const c = cp(10 ** (k + 1))!.counts; return piQ(c, 4, 1, 10 ** (k + 1)) === a1[k] && piQ(c, 4, 3, 10 ** (k + 1)) === a3[k]; });
  const k = got.length; const c = cp(10 ** k)!.counts;
  check('A091098/9', 'primes 4k+1 and 4k+3 below 10^n', ok, `n = 1 … ${k}; at 10^${k}: ${fmt(piQ(c, 4, 1, 10 ** k))} vs ${fmt(piQ(c, 4, 3, 10 ** k))}`);
}

// ---------------------------------------------------------------- mod 4
const r4 = '4:1,3';
compareList('A007350', 'where the race 4k−1 vs 4k+1 changes leader', leaderChanges(race(r4).ev).map((c) => c.p), 'A007350');
compareList('A007351', 'where the race 4k−1 vs 4k+1 is tied', level(r4, 0), 'A007351');
compareList('A051025', 'primes with π(p;4,3) − π(p;4,1) = −1', level(r4, 1), 'A051025');
compareList('A096447', 'odd primes p with a tie just below p', after(r4, 0).filter((p) => p > 2), 'A096447');
compareList('A096448', 'primes p with π(p−1;4,1) = π(p−1;4,3) − 1', after(r4, -1), 'A096448', ', plus p = 5');
if (N >= 9.6e12) {
  const lc = leaderChanges(race(r4).ev).map((c) => c.p), ties = level(r4, 0), m1 = level(r4, 1);
  const okz = lc.length === 194367 && lc[lc.length - 1] === 9543313015387 && lc[12501] === 9103362505801
    && ties.length === 419467 && ties[ties.length - 1] === 9543313015351 && ties[27409] === 9103362505753
    && m1.length === 418933 && m1[m1.length - 1] === 9543313015309 && m1[27555] === 9103362505801;
  check('8 zones (mod 4)', 'Shchebetov 2017: the first 8 sign-changing zones', okz,
    `${fmt(lc.length)} leader changes (last ${fmt(lc[lc.length - 1])}), ${fmt(ties.length)} ties (last ${fmt(ties[ties.length - 1])}), ${fmt(m1.length)} primes at −1 (last ${fmt(m1[m1.length - 1])}); zone 8 starts at ${fmt(m1[27555])}`);
}
{
  // the band list only holds |D| ≤ 2, so walk every prime up to the last b-file term
  const ref = bfile('A199547');
  const ps = simplePrimes(ref[ref.length - 1]);
  let D = 0; const all: number[] = [];
  for (const p of ps) { if (p % 4 === 1) D++; else if (p % 4 === 3) D--; if (D > 0) all.push(p); }
  const pos12 = run.races[idx(r4)];
  check('A199547', 'primes with π(p;4,3) < π(p;4,1)', JSON.stringify(all) === JSON.stringify(ref),
    `all 1000 terms ≤ ${fmt(ref[ref.length - 1])} identical (plain walk); ${fmt(pos12.pos)} such primes up to ${fmt(N)}`);
}

// ---------------------------------------------------------------- full lists (OEIS a-files, not committed: see README)
{
  const full = [
    ['a007350-194367', leaderChanges(race(r4).ev).map((c) => c.p)], ['a007351-419467', level(r4, 0)],
    ['a051025-418933', level(r4, 1)], ['a401958', level('8:1,5', 1)],
  ] as [string, number[]][];
  if (N >= 9.6e12 && full.every(([f]) => existsSync(`ref/full/${f}.txt`))) {
    const res = full.map(([f, ours]) => {
      const ref = readFileSync(`ref/full/${f}.txt`, 'utf8').split('\n').filter((l) => /^\s*\d+\s+\d+/.test(l)).map((l) => Number(l.trim().split(/\s+/)[1]));
      return { f, n: ref.length, ok: ref.length === ours.length && ref.every((v, i) => v === ours[i]) };
    });
    check('full lists', 'the complete OEIS a-files: 8 zones mod 4, 5 zones mod 8', res.every((r) => r.ok),
      res.map((r) => `${r.f.slice(0, 7).toUpperCase()}: ${r.ok ? 'all' : 'MISMATCH in'} ${fmt(r.n)} terms`).join(', ') + (res.every((r) => r.ok) ? ' identical' : ''));
  } else console.log('full lists: skipped (ref/full/ missing)');
}

// ---------------------------------------------------------------- mod 3
const r3 = '3:1,2';
compareList('A007352', 'where the race 3k−1 vs 3k+1 changes leader', leaderChanges(race(r3).ev).map((c) => c.p), 'A007352');
compareList('A297006', 'primes with π(p;3,2) − π(p;3,1) = −1', level(r3, 1), 'A297006');

// ---------------------------------------------------------------- mod 8 and 12
const r85 = '8:1,5';
compareList('A401958', 'primes with π(p;8,5) − π(p;8,1) = −1', level(r85, 1), 'A401958');
compareList('A297448', 'the same, p ≡ 1 (mod 4)', level(r85, 1).filter((p) => p % 4 === 1), 'A297448');
{
  const c = cp(7e12);
  if (c) {
    const want = [30659637567, 30659688364, 30659698140, 30659716342, 30659718072, 30659718286, 30659752652, 30659759379];
    const D = piQ(c.counts, 8, 5, 7e12) - piQ(c.counts, 8, 1, 7e12);
    const m1 = level(r85, 1).filter((p) => p < 7e12);
    check('A401958 (x0)', 'Jianing Song: the 8 classes mod 24 below 7·10^12', JSON.stringify(c.counts.slice(0, 8)) === JSON.stringify(want) && D === 50583 && m1.length === 396877,
      `${c.counts.slice(0, 8).map(fmt).join(', ')}; D(x0) = ${fmt(D)}; ${fmt(m1.length)} terms below x0`);
  }
}
compareList('A297355', 'p ≡ 1 (4) with π(p;12,5) − π(p;12,1) = −1', level('12:1,5', 1).filter((p) => p % 4 === 1), 'A297355');
compareList('A297357', 'p ≡ 1 (3) with π(p;12,7) − π(p;12,1) = −1', level('12:1,7', 1).filter((p) => p % 3 === 1), 'A297357');
{
  const s = race('12:1,11'), t = race('8:1,7'), u = race('8:1,3');
  check('A275939', 'first lead of nk+1 over nk−1: n = 3, 4, 6, 8, 12',
    leaderChanges(race(r3).ev).find((c) => c.leader > 0)?.p === 608981813029 && leaderChanges(race(r4).ev).find((c) => c.leader > 0)?.p === 26861
      && race(r3).ev.find((e) => evD(e) >= 0 && evP(e) > 2) !== undefined && s.pos === 0 && t.pos === 0,
    `n = 3: ${fmt(leaderChanges(race(r3).ev).find((c) => c.leader > 0)?.p ?? 0)}, n = 4: 26,861, n = 6: ${fmt(evP(race(r3).ev.find((e) => evD(e) >= 0 && evP(e) > 2) ?? 0))} (the mod 3 race without the prime 2), n = 8: none ≤ ${fmt(N)} (OEIS 192,252,423,729,713), n = 12: none; 8k+1 vs 8k+3: ${u.pos ? fmt(u.pos) + ' primes' : 'never'}`);
}

// ---------------------------------------------------------------- zones: maximal runs of D > 0, clustered by gaps
// Per-zone counts come from the chunk outputs; zones below 10^9 from a rerun in chunks of 98 304 integers.
const lines = readFileSync(`runs/${name}.parts.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const SMALL = Math.min(N, 1e9);
const smallLines: { out: ChunkOut }[] = [];
runRaces(SMALL, RACES, { P: 1 << 12, onChunk: (o) => smallLines.push({ out: { ...o, races: o.races.map((q) => ({ ...q, ev: [] })) } }) });
// A zone: primes with D(p) > 0, a new zone when the gap to the previous one exceeds ZONE_GAP = 5 % of p.
function zones(id: string) {
  const z = zonesFromEvents(race(id).ev);
  const r = idx(id);
  return z.map((zz) => {
    let pos = 0, max = 0, argmax = 0;
    for (const l of zz.end < SMALL ? smallLines : lines) {
      const o = l.out;
      if (o.x1 <= zz.start || o.x0 > zz.end) continue;
      pos += o.races[r].pos;
      if (o.races[r].max > max) { max = o.races[r].max; argmax = o.races[r].argmax; }
    }
    return { ...zz, pos, max, argmax };
  });
}
const Z: Record<string, ReturnType<typeof zones>> = {};
for (const rc of RACES) Z[rc.id] = zones(rc.id);
{
  const z = Z[r85].filter((q) => q.start < 7e12);
  const want = [[588067889, 20777, 57, 592258217], [35615130497, 51455838, 1945, 36983065913], [5267226902633, 1034627734, 6368, 5281864004321], [5758938230761, 144262817, 3808, 5760218241977], [6200509945537, 152357215, 4873, 6203954804129]];
  const okz = z.length === want.filter((w) => w[0] <= N).length && Z[r4].length === (N >= 9.6e12 ? 8 : 6) && z.every((q, i) => q.start === want[i][0] && q.pos === want[i][1] && q.max === want[i][2] && q.argmax === want[i][3]);
  check('A401958 zones', 'Jianing Song: 5 zones below 7·10^12 (start, primes with D < 0, min D, where)', okz,
    z.map((q) => `${fmt(q.start)}: ${fmt(q.pos)} primes, ${-q.max} at ${fmt(q.argmax)}`).join('; ') + `; total ${fmt(z.reduce((s, q) => s + q.pos, 0))} (OEIS 1,382,724,381)`);
}
// independent walks (tools/zonewalk.mts)
for (const f of readdirSync('runs').filter((f) => f.startsWith('zonewalk-')).sort()) {
  const w = JSON.parse(readFileSync(`runs/${f}`, 'utf8'));
  const z = Z[w.id].find((q) => q.start === w.first);
  const ok = !!z && z.end === w.last && z.pos === w.pos && z.max === w.max && z.argmax === w.argmax;
  check(`walk ${w.id} @ ${(w.first / 1e9).toFixed(1)}e9`, `independent byte-sieve walk of a zone, mod ${w.id.split(':')[0]}`, ok,
    `${fmt(w.first)} … ${fmt(w.last)}: ${fmt(w.pos)} primes with ${w.id.split(':')[1].split(',')[0]} ahead, max lead ${fmt(w.max)} at ${fmt(w.argmax)} (${w.seconds} s from x = ${fmt(w.anchor)})`);
  if (w.id === '3:1,2') {
    const ref = bfile('A306891');
    check('A306891', 'primes with π(p;3,2) < π(p;3,1)', JSON.stringify(w.firstPos.slice(0, ref.length)) === JSON.stringify(ref),
      `all ${fmt(ref.length)} terms identical (from the walk); ${fmt(race(r3).pos)} such primes up to ${fmt(N)}`);
  }
}
for (const id of Object.keys(Z)) console.log(id, JSON.stringify(Z[id].map((q) => [q.start, q.end, q.pos, q.max, q.argmax])));

// ---------------------------------------------------------------- page data
const curve = run.checkpoints.map((c) => ({ x: c.x, c: c.counts }));
const summary = RACES.map((rc, r) => {
  const o = run.races[r];
  const lt = o.logTime[0] + o.logTime[1] + o.logTime[2];
  return {
    id: rc.id, q: rc.q, a: rc.a, b: rc.b, D: o.D, pos: o.pos, changes: o.changes, time: o.time, logShare: o.logTime.map((v) => v / lt),
    leaders: leaderChanges(o.ev).length, ties: o.ev.filter((e) => evD(e) === 0).length, firstLead: leaderChanges(o.ev).find((c) => c.leader > 0)?.p ?? null,
    zones: Z[rc.id],
  };
});
const ok = checks.filter((c) => c.ok).length;
console.log(`${ok}/${checks.length} checks pass; sieve ${(run.sieveMs / 3.6e6).toFixed(2)} worker-h, walk ${(run.walkMs / 3.6e6).toFixed(2)} worker-h, ${run.chunks} chunks`);
writeFileSync('runs/verify.json', JSON.stringify({ N, checks }, null, 1));
writeFileSync('runs/page.json', JSON.stringify({ N, R, checks, summary, curve, pi: pi(run.counts), workerHours: (run.sieveMs + run.walkMs) / 3.6e6, chunks: run.chunks }));
