import { runBars } from './vendor/makefun-bars.ts';
/* Vol-Scaled True-Anchor Washout Sniper V212-24h — BTC race bot (btc-race-24h-20261130-0200) */
/* Latch arming murni: sekali armed, setup hidup sampai trigger kena, staging abandon, atau sell fill. */
const MIC = 1000000n; const CHUNK = 145n * MIC; const MICRO = 1500000n;
const K_VOL = 3.8, OFF = -79, TP = 248n, SL = 145n, TROUGH_WAIT = 8, REB = 20, TRAIL_ARM = 130n, TRAIL_GIVE = 80n, COOL = 120, WIN_LO = 60, WIN_HI = 1350, MAX_SHOT = 2, INS_BAR = 1436;
let SYM = 'CBBTC'; const closes: number[] = []; let open0 = 0;
let armed = false, trough = 0, troughBar = -1, trigBar = -1, stagesSent = 0, stagesFilled = 0, shots = 0, lastShot = -10000, entered = false, exitSent = false, insDone = false, fillsFilled = 0, wasHolding = false;
let peak = 0n; const sent = new Map<string, string>(); const att = new Map<number, number>();
function sma(a: number[], n: number): number { const k = Math.min(n, a.length); if (k === 0) return 0; let s = 0; for (let j = a.length - k; j < a.length; j++) s += a[j]; return s / k; }
function ret(a: number[], back: number): number { const n = a.length; if (n <= back) return 0; return (a[n - 1] - a[n - 1 - back]) / a[n - 1 - back] * 10000; }
function vol60(): number { const n = closes.length; const m = Math.min(120, n - 1); if (m <= 0) return 0; let ss = 0; for (let k = n - m; k < n; k++) { const r = Math.abs(closes[k] - closes[k - 1]) / closes[k - 1] * 10000; ss += r * r; } return Math.sqrt(ss / m) * Math.sqrt(60); }
function maxClose(w: number): number { const k = Math.min(w, closes.length); let mx = 0; for (let j = closes.length - k; j < closes.length; j++) if (closes[j] > mx) mx = closes[j]; return mx; }
function stageId(stage: number): string { const a = (att.get(stage) ?? 0) + 1; att.set(stage, a); return `c${trigBar}s${stage}a${a}`; }
async function main(): Promise<void> { await runBars({ onHello(s) { SYM = s.hello.symbols[0]?.symbol ?? 'CBBTC'; }, onBatch(state, batch) {
  if (state.warmingUp) return [];
  const i = state.seq - state.warmupBars;
  const bar = batch.bars.find((b) => b.symbol === SYM);
  if (!bar) return [];
  const c = Number(BigInt(bar.c)) / 100000; const o = Number(BigInt(bar.o)) / 100000;
  if (closes.length === 0) open0 = o;
  closes.push(c);
  for (const f of batch.fills) { if (f.status === 'filled') { fillsFilled++; const kind = sent.get(f.client_id); if (kind === 's1' || kind === 's2' || kind === 's3') stagesFilled++; if (kind === 'exit') { armed = false; entered = false; stagesSent = 0; stagesFilled = 0; trigBar = -1; peak = 0n; exitSent = false; lastShot = i; shots++; } if (kind === 'ins') insDone = true; } else if (f.status === 'rejected') { const kind = sent.get(f.client_id); if (kind === 's1' || kind === 's2' || kind === 's3') stagesSent = stagesFilled; if (kind === 'exit') exitSent = false; } }
  const n = closes.length;
  if (n < 50) return [];
  const held = state.positions.get(SYM);
  const holding = held != null && state.value(SYM, held.qty) >= MIC;
  if (holding && !wasHolding) peak = 0n;
  wasHolding = holding;
  let gain = 0n;
  if (holding) { const val = state.value(SYM, held.qty); gain = (val - held.cost) * 10000n / held.cost; if (gain > peak) peak = gain; }
  if (holding && !exitSent) {
    if (gain <= -SL || gain >= TP || (peak >= TRAIL_ARM && gain <= peak - TRAIL_GIVE)) { const id = `x${i}`; sent.set(id, 'exit'); exitSent = true; return [{ side: 'sell', client_id: id, symbol: SYM, qty: held.qty, max_slippage_bps: 100 }]; }
  }
  if (exitSent) return [];
  if (i === INS_BAR && fillsFilled === 0 && !insDone && state.cash >= 2000000n) { const id = `ins${i}`; sent.set(id, 'ins'); return [{ side: 'buy', client_id: id, symbol: SYM, notional_quote_units: MICRO, max_slippage_bps: 30 }]; }
  if (stagesSent > 0 && stagesFilled === 0 && i - trigBar > 10) { armed = false; entered = false; stagesSent = 0; stagesFilled = 0; trigBar = -1; peak = 0n; }
  if (stagesSent > 0 && stagesFilled === stagesSent && stagesSent < 3 && i - trigBar <= 10) { stagesSent++; const id = stageId(stagesSent); sent.set(id, `s${stagesSent}`); return [{ side: 'buy', client_id: id, symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30 }]; }
  if (stagesSent === 0 && !armed && !entered && shots < MAX_SHOT && i >= WIN_LO && i <= WIN_HI && i - lastShot >= COOL) { const dd = Math.max(130, K_VOL * vol60()); const drop = (1 - c / maxClose(480)) * 10000; const anchor = Math.min(open0, sma(closes, 360)); if (drop >= dd && c <= anchor * (1 - OFF / 10000)) { armed = true; trough = c; troughBar = i; } }
  if (armed && trigBar < 0) { if (c < trough) { trough = c; troughBar = i; } if (i - troughBar >= TROUGH_WAIT && (c - trough) / trough * 10000 >= REB && ret(closes, 5) > 0 && ret(closes, 30) >= -40) { trigBar = i; stagesSent = 1; stagesFilled = 0; att.clear(); entered = true; const id = stageId(1); sent.set(id, 's1'); return [{ side: 'buy', client_id: id, symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30 }]; } }
  return [];
} }); }
main();
