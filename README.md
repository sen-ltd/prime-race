# prime-race

Primes split almost evenly between 4k + 1 and 4k + 3, yet the 4k + 3 primes are ahead nearly all the time. **Chebyshev** noticed this in 1853. The 4k + 1 primes first take the lead at **26,861** (Leech, 1957). The 3k + 1 primes first lead at **608,981,813,029** (Bays & Hudson, 1978). Littlewood proved in 1914 that the lead changes sides infinitely often. Rubinstein and Sarnak (1994) showed, under GRH and a linear-independence hypothesis, that the 4k + 3 primes lead on a logarithmic density of 0.9959 of all x.

This repository walks every prime up to **10^13** through eight races at once: mod 3 (1 vs 2), mod 4 (1 vs 3), mod 8 (1 vs 3, 5, 7) and mod 12 (1 vs 5, 7, 11). It is a segmented sieve in plain TypeScript (no native code, no BigInt). The output is checked against the OEIS tables and the numbers quoted in their comments: Shchebetov's mod 4 zones, Bays–Hudson's mod 3 region, and the mod 8 zones and class counts in A401958.

Demo: https://sen.ltd/portfolio/prime-race/

![screenshot](assets/screenshot.png)

## Results up to 10^13

| q: a vs b | a first leads | leader changes | zones | log share of a, up to 10^13 | predicted, x → ∞ |
|---|---:|---:|---:|---:|---:|
| 3: 1 vs 2 | 608,981,813,029 | 39,215 | 2 | 0.004 % | 0.094 % |
| 4: 1 vs 3 | 26,861 | 194,367 | 8 | 0.278 % | 0.41 % |
| 8: 1 vs 3 | never | 1 | 0 | 0.000 % | 0.043 % |
| 8: 1 vs 5 | 588,067,889 | 92,243 | 5 | 0.141 % | 0.26 % |
| 8: 1 vs 7 | never | 1 | 0 | 0.000 % | 0.11 % |
| 12: 1 vs 5 | never | 1 | 0 | 0.000 % | 0.079 % |
| 12: 1 vs 7 | never | 1 | 0 | 0.000 % | 0.14 % |
| 12: 1 vs 11 | never | 1 | 0 | 0.000 % | 0.0023 % |

The predicted column is 1 minus the density from Rubinstein–Sarnak (mod 3, 4) and Feuerverger–Martin (mod 8, 12), under GRH + LI. The first entry in "leader changes" is the opening lead, as in the OEIS.

The eight mod 4 zones:

| zone | first p with 4k+1 ahead | last | primes with 4k+1 ahead | max lead |
|---:|---:|---:|---:|---:|
| 1 | 26,861 | 26,861 | 1 | 1 |
| 2 | 616,841 | 633,797 | 238 | 8 |
| 3 | 12,306,137 | 12,382,313 | 1,701 | 24 |
| 4 | 951,784,481 | 952,223,473 | 5,864 | 48 |
| 5 | 6,309,280,709 | 6,403,150,189 | 3,191,767 | 1,374 |
| 6 | 18,465,126,293 | 19,033,524,533 | 21,925,136 | 2,719 |
| 7 | 1,488,478,427,089 | 1,494,617,929,603 | 185,419,531 | 9,270 |
| 8 | 9,103,362,505,801 | 9,543,313,015,309 | 10,197,189,952 | 35,315 |

`tools/verify.mts` passes 23 of 23 checks (`runs/verify.json`), including four complete OEIS lists with 1,429,644 terms in total. Two of the checks (A297355, A297357, mod 12) are only negative: their first terms lie beyond 10^13.

A zone is a run of primes with a ahead, split where the gap exceeds 5 % of p. Inside the published zones the gaps are at most 2.2 %, and between them at least 6.96 %. The full run took about 3.4 hours (49 worker-hours, resumed once) on a shared 12-core Mac.

## How it works

### 1. One bitset per residue class mod 24

Every prime p > 3 is 24k + r with r ∈ {1, 5, 7, 11, 13, 17, 19, 23}. The sieve keeps **one bitset per class**: bit k of class r stands for the number 24k + r (set = composite). Then:

- the 32 bits of a word in class r are 32 consecutive members of that class, and
- the same word index in all eight classes covers the same 768 integers.

Every race mod 3, 4, 8, 12 or 24 is a union of these classes. For example, 4k + 1 = {1, 5, 13, 17} mod 24 and 8k + 5 = {5, 13}. So the change of π(x; 4, 1) − π(x; 4, 3) over 768 integers is a sum of **popcounts**, and the order of the individual primes doesn't matter.

Sieving primes p ≥ 17 step through each class with stride p (24k + r ≡ 0 mod p fixes k mod p). The multiples of 5, 7, 11 and 13 are copied from a precomputed pattern that repeats every 5 · 7 · 11 · 13 = 5005 words. Segments are 2^20 positions per class (128 KB), and a worker sieves 2^25 positions per class (8.05·10^8 integers) per chunk.

### 2. Prime by prime only near a tie

A race only needs individual primes where something can happen. For each race and each block of 32 words (24,576 integers), with D = π(x; q, 1) − π(x; q, b) at the block start and cA, cB the popcounts of the two sides:

- if D − cB ≥ 3, D stays ≥ 3 throughout: every prime in the block has D > 0 and no tie is possible;
- if D + cA ≤ −3, D stays ≤ −3 throughout: nothing to record;
- otherwise the block is narrowed down word by word, and the words that can reach |D| ≤ 2 are walked prime by prime.

The same test, with "D + cA above the running maximum", tracks the largest lead exactly. Everything the OEIS tables ask for — leader changes, ties, the primes with D = ±1, the primes just after a tie — lives in the **band |D| ≤ 2**, which is stored as a list of (p, D) pairs. Everything else is counted.

### 3. A pipeline for an inherently sequential walk

D at the start of a chunk depends on every earlier chunk, but only through their **class counts**. So workers sieve chunks in any order, send back eight popcount totals, and wait. The main thread turns the counts into the exact prefix (D and π per class) as soon as all earlier chunks have reported, and the worker then walks its chunk. Results stream to `runs/<name>.parts.jsonl`, one line per chunk, so a run can be resumed.

### 4. Tests and cross-checks

- `tests/race.test.ts`: the block / word / prime cascade against a plain prime-by-prime walk (every race, every field, every band event) for tiny and default segment sizes, cut-offs exactly at N, π(10^k), every class mod 3, 4, 8, 12 and 24, and the first terms of A007350 / A007351 / A051025.
- `tools/crosscheck.mts`: the parallel pipeline equals the sequential driver byte for byte (2·10^10).
- `tools/zonewalk.mts`: an independent odd-only byte sieve with no wheel and no skipping walks whole zones prime by prime from a checkpoint, and must reproduce the zone statistics.

## Run it

```sh
npm ci
npm test                         # 6 tests
npm run dev                      # the page (runs up to 2·10^10 in a Web Worker)
node tools/race.mts 1e13 11 race-1e13   # the full run (N, workers, name)
node tools/verify.mts 1e13 race-1e13    # OEIS checks → runs/verify.json, runs/page.json
node tools/zonewalk.mts race-1e13 3:1,2 595662143529 611000000000
```

The four complete lists are too big to commit. To include that check, put `a007350-194367.txt`, `a007351-419467.txt`, `a051025-418933.txt` (from the zip files linked in A007350, A007351 and A051025) and `a401958.txt` in `ref/full/`; without them it is skipped.

`ref/` holds the OEIS entries and b-files used (CC BY-SA 4.0, The OEIS Foundation).

## License

MIT © SEN LLC

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/prime-race/
- 📝 記事: https://qiita.com/sen-ltd/items/d1e98733947e7aa0f68f
<!-- /sen-publish:links -->
