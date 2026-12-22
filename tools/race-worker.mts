// One worker: sieve a chunk, report its class counts, wait for the exact state at the
// chunk start (which needs every earlier chunk's counts), then walk the races.
import { parentPort, workerData } from 'node:worker_threads';
import { NC, RACES, WheelSieve, analyzeChunk, chunkCounts } from '../src/race.ts';

const { N, P } = workerData as { N: number; P: number };
const sieve = new WheelSieve(N, 1 << 20);
const bits = new Int32Array((P >>> 5) * NC);
let pendingGo: ((m: any) => void) | null = null;

parentPort!.on('message', async (m: any) => {
  if (m.type === 'go') { pendingGo!(m); return; }
  if (m.type !== 'chunk') return;
  const t0 = performance.now();
  sieve.init(m.k0);
  sieve.sieveInto(bits, P, m.k0, m.len);
  const rel = chunkCounts(bits, P, m.len >>> 5);
  const ts = performance.now() - t0;
  const go: any = await new Promise((res) => { pendingGo = res; parentPort!.postMessage({ type: 'counts', c: m.c, rel }); });
  const t1 = performance.now();
  const out = analyzeChunk(bits, P, m.k0, m.len >>> 5, N, RACES, go.D0, go.cnt0, go.cps);
  parentPort!.postMessage({ type: 'done', c: m.c, rel, out, ms: [ts, performance.now() - t1] });
});
