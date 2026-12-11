import { TILES, LANDS, GROUPS, OWNABLE, N } from './data.ts';
import type { Band } from './data.ts';
import { buildOptions, stepCost, tollOf, takeoverCost, reachOf, monopoly, valueOf, hitChance, bandOf, hasGroup, isSpot, spotCount } from './engine.ts';
import type { Action, State } from './engine.ts';

/** 盤面から決まる擬似乱数（サーバーの出目の乱数とは別物。未来の出目は見ていない） */
function noise(s: State, k: number) { let h = (s.round * 73856093) ^ (s.turn * 19349663) ^ (k * 83492791); for (const p of s.players) h = Math.imul(h ^ (p.cash * 31 + p.pos * 7 + 11), 0x5bd1e995); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
const opp = (s: State) => s.players.map((_, i) => i).filter(i => i !== s.turn && !s.players[i].bankrupt);
function reserve(s: State) { let m = 0; for (const i of OWNABLE) { const o = s.lands[i].owner; if (o !== null && o !== s.turn) m = Math.max(m, tollOf(s, i, s.turn)); } return Math.min(70, 12 + m * 0.35); }
const blocks = (s: State, tile: number) => opp(s).some(o => s.reach[o].includes(tile) || (s.lands[tile].owner === o && (monopoly(s, o) !== null || reachOf(s, o).length > 0)));
const completes = (s: State, tile: number) => GROUPS[(TILES[tile] as any).color].every(i => i === tile || s.lands[i].owner === s.turn);

function score(s: State, tile: number): number {
  const p = s.turn, me = s.players[p], t = TILES[tile];
  if (t.kind === 'event') return 8; if (t.kind === 'game') return 12; if (t.kind === 'start') return 14; if (t.kind === 'sky') return 16; if (t.kind === 'onsen') return -4;
  if (t.kind === 'fest') return OWNABLE.some(i => s.lands[i].owner === p) ? 18 : 6;
  const l = s.lands[tile];
  if (t.kind === 'spot') { if (l.owner === p) return 4; if (l.owner === null) return me.cash < t.price ? 0 : 30 + 22 * spotCount(s, p); return -tollOf(s, tile, p) - (tollOf(s, tile, p) > me.cash ? 60 : 0); }
  if (l.owner === p) return l.level < 4 ? 18 : 4;
  if (l.owner === null) { if (me.cash < (t as any).price) return 0; return monopoly(s, p, tile) ? 900 : blocks(s, tile) ? 160 : completes(s, tile) ? 55 : 24; }
  const toll = tollOf(s, tile, p), can = me.cash - toll >= takeoverCost(s, tile) && !s.players[l.owner].guard;
  if (can && monopoly(s, p, tile)) return 800;
  return (can && blocks(s, tile) ? 120 : can && completes(s, tile) ? 35 : 0) - toll - (toll > me.cash ? 60 : 0);
}
export function cpuAction(s: State): Action {
  const p = s.turn, me = s.players[p];
  if (s.phase === 'roll') {
    if (!s.cardUsed && s.forced === null) {
      if (me.cards.includes('guard') && (reachOf(s, p).length || monopoly(s, p))) return { t: 'card', card: 'guard' };
      if (me.cards.includes('boost') && LANDS.filter(i => s.lands[i].owner === p).length >= 3 && noise(s, 1) < 0.6) return { t: 'card', card: 'boost' };
      if (me.cards.includes('navi') && !me.fly) { let best = 7, bs = -1e9; for (let n = 2; n <= 12; n++) { const v = score(s, (me.pos + n) % N); if (v > bs) { bs = v; best = n; } } if (bs >= 50 || (bs >= 20 && noise(s, 2) < 0.35)) return { t: 'card', card: 'navi', value: best }; }
    }
    if (me.fly) { let best = -1, bs = -1e9; for (let i = 0; i < N; i++) if (i !== me.pos) { const v = score(s, i) + (i < me.pos ? 12 : 0) + (TILES[i].kind === 'land' ? noise(s, i) * 6 : -10); if (v > bs) { bs = v; best = i; } } return { t: 'fly', to: best }; }
    const acc = 0.25 + 0.7 * noise(s, 3); let best: Band = 'mid', bs = -1e9;
    for (const band of ['small', 'mid', 'big'] as Band[]) {
      const h = hitChance(band, acc, me.char); let v = 0;
      for (let d1 = 1; d1 <= 6; d1++) for (let d2 = 1; d2 <= 6; d2++) { const n = d1 + d2, inB = bandOf(n) === band, base = band === 'mid' ? 16 : 10; v += score(s, (me.pos + n) % N) * (inB ? h / base : (1 - h) / (36 - base)); }
      if (v > bs) { bs = v; best = band; }
    }
    return { t: 'roll', band: best, acc };
  }
  if (s.phase === 'mini') { const st = s.mini?.step ?? 0, go = st === 0 || (st === 1 ? noise(s, 7) < 0.75 : noise(s, 8) < 0.45); return go ? { t: 'mini', pick: Math.floor(noise(s, 9) * 3) } : { t: 'mini', stop: true }; }
  if (s.phase === 'toll') return { t: 'toll', shield: tollOf(s, me.pos, p) >= 12 || tollOf(s, me.pos, p) > me.cash };
  if (s.phase === 'festival') { const mine = OWNABLE.filter(i => s.lands[i].owner === p).sort((a, b) => tollOf(s, b, null) - tollOf(s, a, null)); return { t: 'festival', tile: mine[0] }; }
  if (s.phase === 'takeover') {
    const tile = me.pos, c = takeoverCost(s, tile), left = me.cash - c, owner = s.lands[tile].owner!;
    if (monopoly(s, p, tile)) return { t: 'takeover', yes: true };
    const threat = monopoly(s, owner) !== null || reachOf(s, owner).length > 0;
    if (threat) return { t: 'takeover', yes: left >= 0 };
    const breaks = hasGroup(s, owner, tile), makes = completes(s, tile);
    if ((breaks || makes) && left >= reserve(s) * (s.players.length === 2 ? 0.3 : 0.5)) return { t: 'takeover', yes: s.players.length === 2 || noise(s, 4) < 0.9 };
    return { t: 'takeover', yes: left >= reserve(s) * 0.8 + 8 && noise(s, 5) < (s.players.length === 2 ? 1 : 0.6) };
  }
  // 建設
  if (isSpot(me.pos)) return { t: 'build', level: me.cash - stepCost(s, p, me.pos, 0, false) >= reserve(s) * 0.5 ? 0 : -1 };
  const tile = me.pos, canDisc = me.cards.includes('discount') && !s.cardUsed; const opts = buildOptions(s, canDisc);
  const must = s.lands[tile].owner === null && (monopoly(s, p, tile) || blocks(s, tile) || completes(s, tile));
  const keep = reserve(s) * (s.round >= 13 ? 0.6 : 1) + (noise(s, 6) < (s.players.length === 2 ? 0.75 : 0.45) ? 40 : 0); // ときどき買収用の資金を残す
  let lv = -1;
  for (const o of opts) if (me.cash - stepCost(s, p, tile, o, canDisc) >= keep) lv = o;
  if (lv < 0 && must && opts.length) lv = opts[0];
  if (lv < 0 && s.lands[tile].owner === null && opts.length && me.cash - stepCost(s, p, tile, opts[0], canDisc) >= 8) lv = opts[0];
  // 更地のまま買うときに割引カードは使わない
  const useDisc = canDisc && lv >= 2; if (lv >= 0 && !useDisc && !buildOptions(s, false).includes(lv)) lv = Math.max(-1, ...buildOptions(s, false));
  return useDisc ? { t: 'build', level: lv, discount: true } : { t: 'build', level: lv };
}
void valueOf;
