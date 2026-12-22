// Prime number races (Chebyshev's bias) with a mod-24 wheel sieve.
//
// Every prime p > 3 is 24k + r with r in R below. The sieve keeps one bitset per
// residue class r (bit k ↔ the number 24k + r, bit set = composite), so the 32 bits
// of one word in class r are 32 consecutive numbers of that class, and the same
// word index in all 8 classes covers the same 768 integers. A race between residue
// classes mod 3, 4, 8, 12 or 24 is then a sum of popcounts per word; the order of
// the individual primes only matters where the race comes close to a tie.

export const R = [1, 5, 7, 11, 13, 17, 19, 23] as const;
export const NC = 8;

/** One race: D(x) = π(x; q, a) − π(x; q, b). a = 1 (the quadratic residue) in all races we follow. */
export interface Race {
  id: string;
  q: number;
  a: number;
  b: number;
  /** delta[j] = +1 if R[j] ≡ a, −1 if R[j] ≡ b (mod q), else 0 */
  delta: Int8Array;
  A: number[];
  B: number[];
}

export function makeRace(q: number, a: number, b: number): Race {
  const delta = new Int8Array(NC);
  const A: number[] = [], B: number[] = [];
  R.forEach((r, j) => {
    if (r % q === a) { delta[j] = 1; A.push(j); }
    else if (r % q === b) { delta[j] = -1; B.push(j); }
  });
  return { id: `${q}:${a},${b}`, q, a, b, delta, A, B };
}

/** The races followed prime by prime near their ties. */
export const RACES: Race[] = [
  makeRace(3, 1, 2), makeRace(4, 1, 3),
  makeRace(8, 1, 3), makeRace(8, 1, 5), makeRace(8, 1, 7),
  makeRace(12, 1, 5), makeRace(12, 1, 7), makeRace(12, 1, 11),
];

/** Contribution of the primes 2 and 3 (not on the wheel) to π(x; q, c). */
export function smallCount(q: number, c: number, x: number): number {
  let n = 0;
  for (const p of [2, 3]) if (p <= x && p % q === c) n++;
  return n;
}

/** π(x; q, c) from the 8 wheel-class counts at x. */
export function piQ(counts: ArrayLike<number>, q: number, c: number, x: number): number {
  let n = smallCount(q, c, x);
  R.forEach((r, j) => { if (r % q === c) n += counts[j]; });
  return n;
}

export function popcount(v: number): number {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export function simplePrimes(n: number): Int32Array {
  const s = new Uint8Array(n + 1);
  const out: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (s[i]) continue;
    out.push(i);
    for (let j = i * i; j <= n; j += i) s[j] = 1;
  }
  return Int32Array.from(out);
}

function inverse(a: number, m: number): number {
  let [r0, r1, t0, t1] = [m, a % m, 0, 1];
  while (r1) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [t0, t1] = [t1, t0 - q * t1]; }
  return ((t0 % m) + m) % m;
}

/**
 * Segmented wheel-24 sieve. sieveInto(bits, P, k0, kLen) marks composites for the
 * positions [k0, k0 + kLen) of every class into bits[j * P/32 + …], segment by segment.
 * Calls must come in increasing k0 order after init(k0); the next multiple of each
 * sieving prime in each class is carried over from segment to segment.
 */
export class WheelSieve {
  readonly N: number;
  readonly L: number;
  readonly ps: Int32Array;
  private readonly start: Float64Array; // per (prime, class): residue class of k mod p
  private readonly off: Float64Array; // per (prime, class): next k (absolute)
  /** Pre-sieve: multiples of 5·7·11·13 per class repeat every 5005 positions, i.e. every 5005 words. */
  private readonly pattern: Int32Array;
  static readonly PRE = 4; // ps[0..3] = 5, 7, 11, 13 come from the pattern
  constructor(N: number, L = 1 << 20) {
    if (L % 32) throw new Error('L must be a multiple of 32');
    this.N = N;
    this.L = L;
    const all = simplePrimes(Math.floor(Math.sqrt(N)) + 1);
    this.ps = all.filter((p) => p >= 5);
    const np = this.ps.length;
    this.start = new Float64Array(np * NC);
    this.off = new Float64Array(np * NC);
    for (let i = 0; i < np; i++) {
      const p = this.ps[i];
      const inv = inverse(24 % p, p);
      for (let j = 0; j < NC; j++) this.start[i * NC + j] = (p - ((R[j] * inv) % p)) % p;
    }
    const PW = 5005;
    this.pattern = new Int32Array(PW * NC);
    for (let j = 0; j < NC; j++)
      for (let k = 0; k < PW * 32; k++) {
        const n = 24 * k + R[j];
        if (n % 5 === 0 || n % 7 === 0 || n % 11 === 0 || n % 13 === 0) this.pattern[j * PW + (k >>> 5)] |= 1 << (k & 31);
      }
  }
  /** Position the multiples for a run that starts at position k0. */
  init(k0: number): void {
    const { ps, start, off } = this;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      for (let j = 0; j < NC; j++) {
        const kmin = Math.ceil((p * p - R[j]) / 24); // never cross out p itself
        const base = Math.max(k0, kmin);
        const s = start[i * NC + j];
        off[i * NC + j] = base + ((((s - (base % p)) % p) + p) % p);
      }
    }
  }
  /** Sieve positions [k0, k0 + kLen) (kLen a multiple of 32) into bits; class j at word offset j * P/32. */
  sieveInto(bits: Int32Array, P: number, k0: number, kLen: number): void {
    const { ps, off, L, N, pattern } = this;
    const WP = P >>> 5;
    const PW = 5005;
    if (k0 % 32) throw new Error('k0 must be a multiple of 32');
    for (let s0 = 0; s0 < kLen; s0 += L) {
      const len = Math.min(L, kLen - s0);
      const segEnd = k0 + s0 + len;
      const nwords = len >>> 5;
      const ph0 = ((k0 + s0) / 32) % PW;
      for (let j = 0; j < NC; j++) {
        const base = j * WP + (s0 >>> 5);
        // pre-sieved pattern
        for (let t = 0, ph = ph0, pb = j * PW; t < nwords; t++) { bits[base + t] = pattern[pb + ph]; if (++ph === PW) ph = 0; }
        for (let i = WheelSieve.PRE, o = WheelSieve.PRE * NC + j; i < ps.length; i++, o += NC) {
          let k = off[o];
          if (k >= segEnd) continue;
          const p = ps[i];
          let rel = k - k0 - s0;
          for (; rel < len; rel += p) bits[base + (rel >>> 5)] |= 1 << (rel & 31);
          off[o] = k0 + s0 + rel;
        }
      }
    }
    // 1 is not a prime, 5, 7, 11, 13 are (the pattern crossed them out); numbers above N are cut off.
    if (k0 === 0) { bits[0] |= 1; for (let j = 1; j <= 4; j++) bits[j * WP] &= ~1; }
    for (let j = 0; j < NC; j++) {
      // first k with 24k + R[j] > N
      const kc = Math.floor((N - R[j]) / 24) + 1;
      if (kc >= k0 + kLen) continue;
      for (let rel = Math.max(0, kc - k0); rel < kLen; rel++) {
        if ((rel & 31) === 0 && rel + 32 <= kLen) { bits[j * WP + (rel >>> 5)] = -1; rel += 31; continue; }
        bits[j * WP + (rel >>> 5)] |= 1 << (rel & 31);
      }
    }
  }
}

/** Per-race results for one chunk (or a whole run). */
export interface RaceOut {
  D: number; // D at the end
  pos: number; // primes p with D(p) > 0
  changes: number; // sign changes of D (−,0,+ as three states)
  time: [number, number, number]; // integers x with D(x) < 0, = 0, > 0
  logTime: [number, number, number]; // ∫ dx/x over the same sets
  max: number; // max D(p) (only tracked when > 0)
  argmax: number;
  min: number; // min D(p) while D ≤ 2 (bounded tracking: exact only inside the band)
  ev: number[]; // p * 5 + (D + 2) for every prime p with |D(p)| ≤ 2
}

export interface ChunkOut {
  x0: number;
  x1: number; // integers [x0, x1)
  counts: number[]; // 8 class counts (+ index 8: the primes 2 and 3) at x1 − 1, absolute
  races: RaceOut[];
  checkpoints: { x: number; counts: number[] }[];
}

/** Class counts (prime bits) of a sieved chunk: words [0, nw) of each class. */
export function chunkCounts(bits: Int32Array, P: number, nw: number): number[] {
  const WP = P >>> 5;
  const c = new Array(NC).fill(0);
  for (let j = 0; j < NC; j++) {
    let s = 0;
    for (let w = j * WP, e = w + nw; w < e; w++) s += popcount(~bits[w]);
    c[j] = s;
  }
  return c;
}

/**
 * Walk the races over a sieved chunk of positions [k0, k0 + nw*32), starting from the
 * exact state at the chunk start: D0 per race and cnt0 (9 absolute counts).
 * checkpoints: sorted integers in [x0, x1) at which to record the absolute class counts.
 */
export function analyzeChunk(
  bits: Int32Array, P: number, k0: number, nw: number, N: number,
  races: Race[], D0: number[], cnt0: number[], checkpoints: number[] = [],
): ChunkOut {
  const WP = P >>> 5;
  const nr = races.length;
  const x0 = Math.max(1, 24 * k0);
  const x1 = Math.min(N + 1, 24 * (k0 + nw * 32));
  const D = Int32Array.from(D0);
  const outs: RaceOut[] = races.map((_, r): RaceOut => ({
    D: 0, pos: 0, changes: 0, time: [0, 0, 0], logTime: [0, 0, 0], max: Math.max(0, D0[r]), argmax: 0, min: 3, ev: [],
  }));
  const sgn = Int8Array.from(D0, (d) => Math.sign(d));
  const last = new Float64Array(nr).fill(x0);
  const cnt = cnt0.slice();
  const cps: ChunkOut['checkpoints'] = [];
  let ci = 0;
  const dA = races.map((rc) => rc.A), dB = races.map((rc) => rc.B);
  const deltas = races.map((rc) => rc.delta);
  const plist = new Float64Array(256), jlist = new Int8Array(256);

  const visit = (r: number, p: number, d: number) => {
    const o = outs[r];
    if (d > 0) { o.pos++; if (d > o.max) { o.max = d; o.argmax = p; } }
    if (d <= 2 && d >= -2) { o.ev.push(p * 5 + d + 2); if (d < o.min) o.min = d; }
    const s = d > 0 ? 1 : d < 0 ? -1 : 0;
    if (s !== sgn[r]) {
      o.time[sgn[r] + 1] += p - last[r];
      o.logTime[sgn[r] + 1] += Math.log(p / last[r]);
      last[r] = p; sgn[r] = s; o.changes++;
    }
  };

  if (k0 === 0) {
    // the primes 2 and 3 come first
    for (const p of [2, 3]) {
      cnt[8]++;
      races.forEach((rc, r) => {
        if (p % rc.q === rc.a) D[r]++;
        else if (p % rc.q === rc.b) D[r]--;
        visit(r, p, D[r]);
      });
    }
  }

  // Blocks of 32 words (24 576 integers): one bound check per race and block; a race
  // is only followed word by word (and then prime by prime) where it can come within
  // 2 of a tie or above its running maximum.
  const BW = 32;
  const pcw = new Int32Array(BW * NC);
  const bs = new Int32Array(NC);
  for (let b0 = 0; b0 < nw; b0 += BW) {
    const bn = Math.min(BW, nw - b0);
    bs.fill(0);
    let btot = 0;
    for (let j = 0; j < NC; j++) {
      const base = j * WP + b0;
      let s = 0;
      for (let t = 0; t < bn; t++) { const c = popcount(~bits[base + t]); pcw[t * NC + j] = c; s += c; }
      bs[j] = s; btot += s;
    }
    // checkpoints inside this block
    if (ci < checkpoints.length && checkpoints[ci] < 24 * (k0 + (b0 + bn) * 32)) {
      const c = cnt.slice();
      for (let t = 0; t < bn && ci < checkpoints.length; t++) {
        const kw = k0 + (b0 + t) * 32;
        while (ci < checkpoints.length && checkpoints[ci] < 24 * (kw + 32)) {
          const x = checkpoints[ci++];
          const cc = c.slice();
          for (let j = 0; j < NC; j++) { const v = ~bits[j * WP + b0 + t]; for (let i = 0; i < 32; i++) if ((v >>> i) & 1 && 24 * (kw + i) + R[j] <= x) cc[j]++; }
          cps.push({ x, counts: cc });
        }
        for (let j = 0; j < NC; j++) c[j] += pcw[t * NC + j];
      }
    }
    for (let r = 0; r < nr; r++) {
      const a = dA[r], b = dB[r];
      let cA = 0, cB = 0;
      for (let t = 0; t < a.length; t++) cA += bs[a[t]];
      for (let t = 0; t < b.length; t++) cB += bs[b[t]];
      const d = D[r];
      const o = outs[r];
      if ((d - cB >= 3 || d + cA <= -3) && !(d + cA > o.max && d + cA > 0)) {
        if (d - cB >= 3) o.pos += btot;
        D[r] = d + cA - cB;
        continue;
      }
      // word by word through this block
      let dw = d;
      for (let t = 0; t < bn; t++) {
        let wA = 0, wB = 0, wt = 0;
        for (let j = 0; j < NC; j++) wt += pcw[t * NC + j];
        if (wt === 0) continue;
        for (let u = 0; u < a.length; u++) wA += pcw[t * NC + a[u]];
        for (let u = 0; u < b.length; u++) wB += pcw[t * NC + b[u]];
        if ((dw - wB >= 3 || dw + wA <= -3) && !(dw + wA > o.max && dw + wA > 0)) {
          if (dw - wB >= 3) o.pos += wt;
          dw += wA - wB;
          continue;
        }
        const kw = k0 + (b0 + t) * 32;
        let plen = 0;
        for (let i = 0; i < 32; i++) for (let j = 0; j < NC; j++) if ((~bits[j * WP + b0 + t] >>> i) & 1) { plist[plen] = 24 * (kw + i) + R[j]; jlist[plen++] = j; }
        const de = deltas[r];
        for (let u = 0; u < plen; u++) { dw += de[jlist[u]]; visit(r, plist[u], dw); }
      }
      D[r] = dw;
    }
    for (let j = 0; j < NC; j++) cnt[j] += bs[j];
  }
  while (ci < checkpoints.length) cps.push({ x: checkpoints[ci++], counts: cnt.slice() });
  outs.forEach((o, r) => {
    o.D = D[r];
    o.time[sgn[r] + 1] += x1 - last[r];
    o.logTime[sgn[r] + 1] += Math.log(x1 / last[r]);
  });
  return { x0, x1, counts: cnt, races: outs, checkpoints: cps };
}

/** Number of positions per class needed to cover 1..N, rounded up to whole words. */
export function positionsFor(N: number): number {
  return Math.ceil((Math.floor(N / 24) + 1) / 32) * 32;
}

/**
 * Sequential driver (browser, tests): run the whole range 1..N chunk by chunk,
 * merging the chunk outputs exactly as the parallel tool does.
 */
export function runRaces(N: number, races: Race[] = RACES, opts: { P?: number; L?: number; checkpoints?: number[]; onChunk?: (o: ChunkOut, done: number) => void } = {}): RunOut {
  const P = opts.P ?? 1 << 22;
  const sieve = new WheelSieve(N, opts.L ?? 1 << 20);
  const K = positionsFor(N);
  const bits = new Int32Array((P >>> 5) * NC);
  const cps = (opts.checkpoints ?? []).filter((x) => x <= N).sort((a, b) => a - b);
  const acc = newRun(races, N);
  sieve.init(0);
  for (let k0 = 0; k0 < K; k0 += P) {
    const len = Math.min(P, K - k0);
    sieve.sieveInto(bits, P, k0, len);
    const x0 = Math.max(1, 24 * k0), x1 = Math.min(N + 1, 24 * (k0 + len));
    const out = analyzeChunk(bits, P, k0, len >>> 5, N, races, acc.races.map((r) => r.D), acc.counts, cps.filter((x) => x >= x0 && x < x1));
    mergeChunk(acc, out);
    opts.onChunk?.(out, (k0 + len) / K);
  }
  return acc;
}

export interface RunOut {
  N: number;
  ids: string[];
  counts: number[];
  races: RaceOut[];
  checkpoints: { x: number; counts: number[] }[];
}

export function newRun(races: Race[], N: number): RunOut {
  return {
    N, ids: races.map((r) => r.id), counts: new Array(NC + 1).fill(0),
    races: races.map(() => ({ D: 0, pos: 0, changes: 0, time: [0, 0, 0], logTime: [0, 0, 0], max: 0, argmax: 0, min: 3, ev: [] })),
    checkpoints: [],
  };
}

export function mergeChunk(acc: RunOut, out: ChunkOut): void {
  acc.counts = out.counts;
  out.races.forEach((o, r) => {
    const a = acc.races[r];
    a.D = o.D; a.pos += o.pos; a.changes += o.changes;
    for (let s = 0; s < 3; s++) { a.time[s] += o.time[s]; a.logTime[s] += o.logTime[s]; }
    if (o.max > a.max) { a.max = o.max; a.argmax = o.argmax; }
    if (o.min < a.min) a.min = o.min;
    for (const e of o.ev) a.ev.push(e);
  });
  for (const c of out.checkpoints) acc.checkpoints.push(c);
}

export const evP = (e: number) => Math.floor(e / 5);
export const evD = (e: number) => (e % 5) - 2;

/** Leader changes (strict lead switches) from the |D| ≤ 2 event list, as in OEIS A007350 / A007352. */
export function leaderChanges(ev: number[]): { p: number; leader: number }[] {
  const out: { p: number; leader: number }[] = [];
  let lead = 0;
  for (const e of ev) {
    const d = evD(e);
    const s = Math.sign(d);
    if (s !== 0 && s !== lead) { out.push({ p: evP(e), leader: s }); lead = s; }
  }
  return out;
}

/** Zones where D > 0: primes with D(p) ∈ {1, 2} from the band list, a new zone when the gap exceeds ZONE_GAP · p.
 * Up to 10^13 the gaps inside a published zone are at most 2.2 % of p and those between zones at least 6.9 %. */
export const ZONE_GAP = 0.05;
export function zonesFromEvents(ev: number[]): { start: number; end: number; events: number }[] {
  const z: { start: number; end: number; events: number }[] = [];
  for (const e of ev) {
    if (evD(e) <= 0) continue;
    const p = evP(e);
    const cur = z[z.length - 1];
    if (cur && p - cur.end < ZONE_GAP * p) { cur.end = p; cur.events++; } else z.push({ start: p, end: p, events: 1 });
  }
  return z;
}
