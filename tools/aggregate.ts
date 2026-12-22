// Merge runs/<name>.parts.jsonl (chunk lines, any order) into one RunOut.
import { readFileSync } from 'node:fs';
import { RACES, mergeChunk, newRun, type RunOut } from '../src/race.ts';

export function aggregate(name: string, N: number): RunOut & { chunks: number; sieveMs: number; walkMs: number } {
  const lines = readFileSync(`runs/${name}.parts.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const byC = new Map<number, any>();
  for (const o of lines) byC.set(o.c, o);
  const cs = [...byC.keys()].sort((a, b) => a - b);
  cs.forEach((c, i) => { if (c !== i) throw new Error(`chunk ${i} missing`); });
  const acc = newRun(RACES, N);
  let sieveMs = 0, walkMs = 0;
  for (const c of cs) { const o = byC.get(c); mergeChunk(acc, o.out); sieveMs += o.ms[0]; walkMs += o.ms[1]; }
  return { ...acc, chunks: cs.length, sieveMs, walkMs };
}
