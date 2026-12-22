import './style.css';
import data from '../runs/page.json';
import { piQ } from './race.ts';
import type { Job, Msg } from './worker.ts';

type Zone = { start: number; end: number; events: number; pos: number; max: number; argmax: number };
type Sum = { id: string; q: number; a: number; b: number; D: number; pos: number; changes: number; logShare: number[]; leaders: number; ties: number; firstLead: number | null; zones: Zone[] };
type Check = { id: string; what: string; ok: boolean; detail: string };
const N = data.N as number;
const summary = data.summary as Sum[];
const checks = data.checks as Check[];
const curve = data.curve as { x: number; c: number[] }[];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => n.toLocaleString('en-US');
const sup = (e: number) => [...String(e)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('');
const pow = (x: number) => { const e = Math.round(Math.log10(x)); return 10 ** e === x ? `10${sup(e)}` : fmt(x); };
const BLUE = '#338ced', ORANGE = '#e76624';
// Log densities of "b leads" (GRH + LI): Rubinstein–Sarnak 1994 (mod 3, 4), Feuerverger–Martin 2000, tables 4.6 and 4.12 (mod 8, 12)
const RS: Record<string, string> = { '3:1,2': '0.9991', '4:1,3': '0.9959', '8:1,3': '0.9996', '8:1,5': '0.9974', '8:1,7': '0.9989', '12:1,5': '0.9992', '12:1,7': '0.9986', '12:1,11': '0.99998' };

// ---------------------------------------------------------------- lede, checks, race table
{
  const ok = checks.filter((c) => c.ok).length;
  const r3 = summary.find((s) => s.id === '3:1,2')!, r4 = summary.find((s) => s.id === '4:1,3')!;
  $('Nlabel').textContent = pow(N);
  $('lede').innerHTML =
    `Up to <b>${pow(N)}</b>: π = ${fmt(data.pi as number)} primes in ${(data.workerHours as number).toFixed(0)} worker-hours (3.4 h of wall time) on a shared Mac. ` +
    `The mod 4 race changed leader <b>${fmt(r4.leaders)}</b> times in ${r4.zones.length} zones. The mod 3 race changed leader <b>${fmt(r3.leaders)}</b> times in ${r3.zones.length} zones. ` +
    `${ok} of ${checks.length} checks agree.`;
  $('checks').innerHTML = checks
    .map((c) => `<div class="claim">${c.ok ? '<span class="ok">✓</span>' : '<span class="ng">✗</span>'} <b>${c.id}</b> <span class="src">${c.what}</span><div class="res">${c.detail}</div></div>`)
    .join('');
  let h = '<tr><th>q: a vs b</th><th class="r">a first leads</th><th class="r">leader changes</th><th class="r">zones</th><th class="r">log share</th></tr>';
  for (const s of summary) h += `<tr><td>${s.q}: ${s.a} vs ${s.b}</td><td class="num">${s.firstLead ? fmt(s.firstLead) : '<span class="dim">never</span>'}</td><td class="num">${fmt(s.leaders)}</td><td class="num">${s.zones.length}</td><td class="num">${(s.logShare[2] * 100).toPrecision(3)} %</td></tr>`;
  $('races').innerHTML = h;
}

// ---------------------------------------------------------------- chart
const sel = $<HTMLSelectElement>('race');
for (const s of summary) sel.add(new Option(`mod ${s.q}: ${s.b} vs ${s.a}`, s.id));
const cv = $<HTMLCanvasElement>('chart');
const W = cv.width, H = cv.height, L = 78, Rm = 24, T = 20, B = 64;
const X0 = 3, X1 = Math.log10(N);
const X = (x: number) => L + ((Math.log10(x) - X0) / (X1 - X0)) * (W - L - Rm);
let YMIN = -1, YMAX = 3;
const Y = (v: number) => T + ((YMAX - v) / (YMAX - YMIN)) * (H - T - B);
let pts: { x: number; e: number; d: number }[] = [];
function series(s: Sum) {
  pts = curve.filter((c) => c.x >= 1000).map((c) => {
    const d = piQ(c.c, s.q, s.b, c.x) - piQ(c.c, s.q, s.a, c.x);
    return { x: c.x, d, e: (Math.log(c.x) / Math.sqrt(c.x)) * d };
  });
  YMIN = Math.min(-1, Math.floor(Math.min(...pts.map((p) => p.e)) * 2) / 2);
  YMAX = Math.max(2.5, Math.ceil(Math.max(...pts.map((p) => p.e)) * 2) / 2);
}
function draw(hi: number | null) {
  const s = summary.find((q) => q.id === sel.value)!;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  // zones: where a leads
  g.fillStyle = 'rgba(231, 102, 36, 0.28)';
  for (const z of s.zones) { const x0 = X(Math.max(z.start, 1000)), x1 = X(Math.max(z.end, 1000)); g.fillRect(x0 - 2, T, Math.max(4, x1 - x0 + 4), H - T - B); }
  g.font = '21px ui-monospace, Menlo, monospace';
  g.strokeStyle = '#34373e'; g.lineWidth = 1; g.fillStyle = '#9c9fa6';
  for (let v = Math.ceil(YMIN); v <= YMAX; v += YMAX - YMIN > 6 ? 2 : 1) {
    g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - Rm, Y(v)); g.stroke();
    g.textAlign = 'right'; g.fillText(String(v), L - 10, Y(v) + 7);
  }
  g.textAlign = 'center';
  for (let e = X0; e <= X1; e++) g.fillText(`10${sup(e)}`, X(10 ** e), H - B + 30);
  g.fillText('x (log scale)', (L + W - Rm) / 2, H - 6);
  // zero line and the mean 1
  g.strokeStyle = '#9c9fa6'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - Rm, Y(0)); g.stroke();
  g.setLineDash([8, 6]); g.beginPath(); g.moveTo(L, Y(1)); g.lineTo(W - Rm, Y(1)); g.stroke(); g.setLineDash([]);
  g.strokeStyle = BLUE; g.lineWidth = 2.5; g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.e)) : g.moveTo(X(p.x), Y(p.e))));
  g.stroke();
  if (hi !== null) {
    const p = pts[hi];
    g.strokeStyle = '#9c9fa6'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(p.x), T); g.lineTo(X(p.x), H - B); g.stroke();
    g.beginPath(); g.arc(X(p.x), Y(p.e), 7, 0, 7); g.fillStyle = BLUE; g.fill(); g.lineWidth = 2; g.strokeStyle = '#1d1f23'; g.stroke();
  }
  g.fillStyle = '#ecebe7'; g.font = '20px ui-sans-serif, system-ui, sans-serif'; g.textAlign = 'left';
  const z = s.zones.filter((q) => q.end >= 1000);
  if (z.length) {
    const big = z.reduce((a, b) => (b.pos > a.pos ? b : a));
    g.textAlign = X(big.start) > W / 2 ? 'right' : 'left';
    g.fillText(`${s.a} leads from ${fmt(big.start)}`, X(big.start) + (X(big.start) > W / 2 ? -12 : 12), H - B - 14);
  }
}
function select() {
  const s = summary.find((q) => q.id === sel.value)!;
  series(s);
  draw(null);
  history.replaceState(null, '', `#${s.id}`);
  $('raceNote').textContent = RS[s.id] ? `${s.q < 5 ? 'Rubinstein–Sarnak' : 'Feuerverger–Martin'}: ${s.b} leads on a log density of ${RS[s.id]}` : '';
  $('legend').innerHTML = `<span><i style="background:${BLUE}"></i>normalized lead of ${s.b} mod ${s.q} over ${s.a} mod ${s.q}</span><span><i style="background:rgba(231,102,36,0.55);border-radius:2px"></i>zones where ${s.a} leads</span><span><i class="dash"></i>mean 1</span>`;
  $('chartNote').textContent =
    `${curve.length} sample points, at least 40 per decade, from the exact class counts of the run. The curve sits around 1, as Rubinstein and Sarnak predict under GRH. ` +
    `It wanders on a log scale and rarely dips below 0. Short zones are widened so they stay visible.`;
  let h = '<tr><th class="r">x</th><th class="r">π(x; ' + `${s.q}, ${s.b}) − π(x; ${s.q}, ${s.a})</th><th class="r">normalized</th></tr>`;
  for (const p of pts.filter((q) => Number.isInteger(Math.log10(q.x)) || q.x % 2.5e11 === 0)) h += `<tr><td class="num">${pow(p.x)}</td><td class="num">${fmt(p.d)}</td><td class="num">${p.e.toFixed(3)}</td></tr>`;
  $('curveTable').innerHTML = h;
  h = '<tr><th>#</th><th class="r">first p with a ahead</th><th class="r">last</th><th class="r">primes with a ahead</th><th class="r">max lead</th><th class="r">at</th></tr>';
  s.zones.forEach((z, i) => { h += `<tr><td>${i + 1}</td><td class="num">${fmt(z.start)}</td><td class="num">${fmt(z.end)}</td><td class="num">${fmt(z.pos)}</td><td class="num">${fmt(z.max)}</td><td class="num">${fmt(z.argmax)}</td></tr>`; });
  $('zones').innerHTML = s.zones.length ? h : `<tr><td class="dim">${s.a} mod ${s.q} never leads ${s.b} mod ${s.q} up to ${pow(N)}.</td></tr>`;
  $('zonesNote').textContent = `Zone = the primes with π(p; ${s.q}, ${s.a}) > π(p; ${s.q}, ${s.b}), split where the gap exceeds 5 % of p (inside a zone the gaps stay below 2.3 %, between zones they are above 6.9 %). "max lead" is the largest π(p; ${s.q}, ${s.a}) − π(p; ${s.q}, ${s.b}).`;
}
sel.onchange = select;
const h0 = location.hash.slice(1);
if (summary.some((s) => s.id === h0)) sel.value = h0; else sel.value = '4:1,3';
select();
cv.addEventListener('mousemove', (e) => {
  const rect = cv.getBoundingClientRect();
  const mx = ((e.clientX - rect.left) / rect.width) * W;
  let best = 0;
  pts.forEach((p, i) => { if (Math.abs(X(p.x) - mx) < Math.abs(X(pts[best].x) - mx)) best = i; });
  const p = pts[best];
  draw(best);
  const s = summary.find((q) => q.id === sel.value)!;
  const tip = $('tip');
  tip.hidden = false;
  tip.innerHTML = `x = ${fmt(p.x)}<br>π(x;${s.q},${s.b}) − π(x;${s.q},${s.a}) = <b>${fmt(p.d)}</b><br>normalized ${p.e.toFixed(3)}`;
  tip.style.left = `${Math.min(e.clientX - rect.left + 14, rect.width - 270)}px`;
  tip.style.top = `${e.clientY - rect.top + 14}px`;
});
cv.addEventListener('mouseleave', () => { $('tip').hidden = true; draw(null); });

// ---------------------------------------------------------------- live run
let worker: Worker | null = null;
function live() {
  const n = Number($<HTMLSelectElement>('liveN').value);
  worker?.terminate();
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const prog = $<HTMLProgressElement>('prog');
  prog.hidden = false; prog.value = 0;
  $('runOut').innerHTML = '<p class="dim">sieving…</p>';
  worker.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (m.type === 'progress') { prog.value = m.done; return; }
    prog.hidden = true;
    let h = `<p>π(${pow(m.N)}) = <b>${fmt(m.pi)}</b> in ${(m.ms / 1000).toFixed(2)} s.</p><table><tr><th>q: a vs b</th><th class="r">a first leads</th><th class="r">leader changes</th><th class="r">ties</th><th class="r">zones</th><th class="r">primes with a ahead</th></tr>`;
    for (const r of m.races) {
      const [q, ab] = r.id.split(':');
      h += `<tr><td>${q}: ${ab.replace(',', ' vs ')}</td><td class="num">${r.firstLead ? fmt(r.firstLead) : '<span class="dim">—</span>'}</td><td class="num">${fmt(r.leaders)}</td><td class="num">${fmt(r.ties)}</td><td class="num">${r.zones.length}</td><td class="num">${fmt(r.pos)}</td></tr>`;
    }
    $('runOut').innerHTML = h + '</table><p class="small dim">Same code as the 10¹³ run: wheel-24 bitsets, popcounts per block, prime-by-prime only near ties.</p>';
  };
  worker.postMessage({ N: n } satisfies Job);
}
$('go').onclick = live;
if (new URLSearchParams(location.search).get('run')) live();
void ORANGE;
