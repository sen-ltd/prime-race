import { runRaces } from '../src/race.ts';
const N = Number(process.argv[2] ?? 1e9);
for (const L of (process.argv[3] ?? '1048576').split(',').map(Number)) {
  const t = performance.now();
  const r = runRaces(N, undefined, { L, P: 1 << 22 });
  console.log(`N=${N} L=${L}: ${((performance.now() - t) / 1000).toFixed(2)} s, π=${r.counts.reduce((a, b) => a + b, 0)}`);
}
