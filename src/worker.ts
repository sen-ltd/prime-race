import { RACES, evD, leaderChanges, runRaces, zonesFromEvents } from './race.ts';

export interface Job { N: number }
export type Msg =
  | { type: 'progress'; done: number }
  | { type: 'result'; N: number; ms: number; pi: number; races: { id: string; D: number; pos: number; leaders: number; ties: number; firstLead: number | null; zones: { start: number; end: number; events: number }[] }[] };

self.onmessage = (e: MessageEvent<Job>) => {
  const { N } = e.data;
  const t0 = performance.now();
  let last = 0;
  const run = runRaces(N, RACES, {
    onChunk: (_, done) => { const t = performance.now(); if (t - last > 120) { last = t; (self as unknown as Worker).postMessage({ type: 'progress', done } satisfies Msg); } },
  });
  (self as unknown as Worker).postMessage({
    type: 'result', N, ms: performance.now() - t0, pi: run.counts.reduce((a, b) => a + b, 0),
    races: run.races.map((o, r) => {
      const lc = leaderChanges(o.ev);
      return { id: RACES[r].id, D: o.D, pos: o.pos, leaders: lc.length, ties: o.ev.filter((x) => evD(x) === 0).length, firstLead: lc.find((c) => c.leader > 0)?.p ?? null, zones: zonesFromEvents(o.ev) };
    }),
  } satisfies Msg);
};
