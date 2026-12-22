// node tools/crosscheck.mts <N> <name>: the parallel run must equal the sequential driver.
import { runRaces } from '../src/race.ts';
import { aggregate } from './aggregate.ts';
import { checkpointsUpTo } from './checkpoints.ts';
const N = Number(process.argv[2]);
const par = aggregate(process.argv[3], N);
const seq = runRaces(N, undefined, { checkpoints: checkpointsUpTo(N) });
const strip = (r: any) => JSON.stringify({ counts: r.counts, races: r.races.map((o: any) => ({ ...o, logTime: o.logTime.map((v: number) => v.toFixed(6)) })), checkpoints: r.checkpoints });
console.log(strip(par) === strip(seq) ? `parallel == sequential at N = ${N}` : 'MISMATCH');
console.log('π =', seq.counts.reduce((a: number, b: number) => a + b, 0), 'events', seq.races.map((r) => r.ev.length).join(','));
