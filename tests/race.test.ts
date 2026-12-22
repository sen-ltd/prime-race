import { describe, expect, it } from 'vitest';
import { RACES, leaderChanges, evD, evP, makeRace, piQ, popcount, runRaces, simplePrimes, type RunOut } from '../src/race.ts';

/** Plain reference: every prime in order, every race updated one prime at a time. */
function reference(N: number) {
  const ps = simplePrimes(N);
  return RACES.map((rc) => {
    let D = 0, pos = 0, changes = 0, sgn = 0, last = 1, max = 0, argmax = 0;
    const ev: number[] = [];
    const time = [0, 0, 0];
    for (const p of ps) {
      if (rc.q % p) { if (p % rc.q === rc.a) D++; else if (p % rc.q === rc.b) D--; }
      if (D > 0) { pos++; if (D > max) { max = D; argmax = p; } }
      if (Math.abs(D) <= 2) ev.push(p * 5 + D + 2);
      const s = Math.sign(D);
      if (s !== sgn) { time[sgn + 1] += p - last; last = p; sgn = s; changes++; }
    }
    time[sgn + 1] += N + 1 - last;
    return { D, pos, changes, time, max, argmax, ev };
  });
}

function same(run: RunOut, N: number) {
  const ref = reference(N);
  run.races.forEach((o, r) => {
    const f = ref[r];
    expect([o.D, o.pos, o.changes, o.max, o.argmax], RACES[r].id).toEqual([f.D, f.pos, f.changes, f.max, f.argmax]);
    expect(o.time, RACES[r].id).toEqual(f.time);
    expect(o.ev, RACES[r].id).toEqual(f.ev);
  });
}

describe('wheel-24 race sieve', () => {
  it('popcount', () => {
    for (const v of [0, 1, -1, 0x80000000, 0x12345678, 0x7fffffff]) expect(popcount(v)).toBe([...(v >>> 0).toString(2)].filter((c) => c === '1').length);
  });

  it('counts primes: π(10^k) and every class mod 24', () => {
    const N = 2_000_000;
    const run = runRaces(N, RACES, { checkpoints: [10, 100, 1000, 10_000, 100_000, 1_000_000, 1_999_999] });
    const pi = (c: number[]) => c.reduce((s, v) => s + v, 0);
    expect(run.checkpoints.map((c) => pi(c.counts))).toEqual([4, 25, 168, 1229, 9592, 78498, 148933]);
    const ps = simplePrimes(1_000_000);
    const at = run.checkpoints[5].counts;
    for (const q of [3, 4, 8, 12, 24]) for (let c = 1; c < q; c++) {
      expect(piQ(at, q, c, 1e6), `${q}:${c}`).toBe(ps.filter((p) => p % q === c).length);
    }
  });

  it('matches a prime-by-prime reference walk, for tiny and default segment/chunk sizes', () => {
    const N = 1_234_567;
    same(runRaces(N, RACES, { P: 1024, L: 256 }), N);
    same(runRaces(N, RACES, { P: 4096 * 32, L: 4096 }), N);
    same(runRaces(N), N);
  });

  it("Leech's 26861 and the start of OEIS A007350 / A007351 / A051025", () => {
    const run = runRaces(700_000);
    const r4 = run.races[RACES.findIndex((r) => r.id === '4:1,3')];
    const lc = leaderChanges(r4.ev).map((c) => c.p);
    expect(lc.slice(0, 6)).toEqual([3, 26861, 26879, 616841, 617039, 617269]);
    const ties = r4.ev.filter((e) => evD(e) === 0).map(evP);
    expect(ties.slice(0, 11)).toEqual([2, 5, 17, 41, 461, 26833, 26849, 26863, 26881, 26893, 26921]);
    expect(r4.ev.filter((e) => evD(e) === 1).map(evP).slice(0, 5)).toEqual([26861, 616841, 616849, 616877, 617011]);
    // the first x where π(x;4,1) > π(x;4,3)
    expect(r4.time[2] > 0 && lc[1] === 26861).toBe(true);
  });

  it('cuts off exactly at N, for N on and off the wheel', () => {
    for (const N of [26860, 26861, 26862, 1000, 24 * 1024 - 1, 24 * 1024, 24 * 1024 + 1]) same(runRaces(N, RACES, { P: 1024, L: 512 }), N);
  });

  it('makeRace splits the wheel classes', () => {
    expect(makeRace(4, 1, 3).A.length).toBe(4);
    expect(makeRace(8, 1, 5).B.length).toBe(2);
    expect(makeRace(12, 1, 11).delta.reduce((s, v) => s + Math.abs(v), 0)).toBe(4);
  });
});
