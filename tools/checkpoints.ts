/** x values at which the absolute class counts are recorded. */
export function checkpointsUpTo(N: number): number[] {
  const s = new Set<number>();
  for (let e = 40; e <= 13 * 40; e++) s.add(Math.round(10 ** (e / 40)));
  for (let k = 1; k <= 13; k++) s.add(10 ** k);
  for (let m = 1; m <= 40; m++) s.add(m * 2.5e11); // every 2.5·10^11
  s.add(7e12);
  return [...s].filter((x) => x <= N).sort((a, b) => a - b);
}
