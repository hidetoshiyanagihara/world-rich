// ルール本体。画面にもサーバーにも依存しない純粋な計算だけを置く。
import { TILES, RULES, CHARS, EVENTS, GROUPS, LINES, LANDS, SPOTS, OWNABLE, N } from './data.ts';
import type { Band, CardId, CharId } from './data.ts';

export interface Player { name: string; char: CharId; cpu: boolean; cash: number; pos: number; cards: CardId[]; bankrupt: boolean; outOrder: number; rest: boolean; fly: boolean; boost: boolean; guard: boolean }
export type Reason = 'triple' | 'line' | 'last' | 'time';
export interface State {
  rng: number; round: number; turn: number; phase: 'roll' | 'build' | 'toll' | 'takeover' | 'festival' | 'mini' | 'over'; mini?: { step: number } | null;
  players: Player[]; lands: Record<number, { owner: number | null; level: number }>;
  cardUsed: boolean; forced: number | null; festival: number | null; reach: number[][];
  winner: number | null; reason: Reason | null; ranking: number[];
}
export type Action =
  | { t: 'roll'; band: Band; acc: number } | { t: 'fly'; to: number } | { t: 'card'; card: CardId; value?: number }
  | { t: 'build'; level: number; discount?: boolean } | { t: 'toll'; shield: boolean } | { t: 'takeover'; yes: boolean } | { t: 'festival'; tile: number } | { t: 'mini'; pick?: number; stop?: boolean };
export type Ev = { e: string; [k: string]: any };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function rand(s: State) { s.rng = (s.rng + 0x6d2b79f5) | 0; let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const die = (s: State) => 1 + Math.floor(rand(s) * 6);

export function createGame(o: { players: { name: string; char: CharId; cpu: boolean }[]; seed: number }): State {
  const lands: State['lands'] = {}; for (const i of OWNABLE) lands[i] = { owner: null, level: 0 };
  const bonus = o.players.length > 2 ? RULES.seatBonus : [0, RULES.seatBonus[1]];
  return {
    rng: o.seed | 0, round: 1, turn: 0, phase: 'roll', mini: null, lands, cardUsed: false, forced: null, festival: null, winner: null, reason: null, ranking: [],
    reach: o.players.map(() => []),
    players: o.players.map((p, i) => ({ ...p, cash: RULES.startCash + bonus[i], pos: 0, cards: [], bankrupt: false, outOrder: 0, rest: false, fly: false, boost: false, guard: false })),
  };
}

// ---- 金額の計算 ----
const price = (i: number) => (TILES[i] as any).price as number;
export function valueOf(s: State, tile: number, level = s.lands[tile].level) { let v = 0; for (let l = 0; l <= level; l++) v += Math.round(price(tile) * RULES.build[l]); return v; }
export const isSpot = (i: number) => TILES[i].kind === 'spot';
export const spotCount = (s: State, owner: number) => SPOTS.filter(i => s.lands[i].owner === owner).length;
export const takeoverCost = (s: State, tile: number, payer = s.turn) => Math.round(valueOf(s, tile) * (s.lands[tile].level === 4 ? RULES.takeoverLandmark : RULES.takeover) * CHARS[s.players[payer].char].take);
export const hasGroup = (s: State, owner: number, tile: number) => !isSpot(tile) && GROUPS[(TILES[tile] as any).color].every(i => s.lands[i].owner === owner);
export function baseToll(s: State, tile: number, owner = s.lands[tile].owner, level = s.lands[tile].level) {
  if (owner === null) return 0;
  let t = isSpot(tile) ? RULES.spotToll * 2 ** (spotCount(s, owner) - 1) : Math.round(price(tile) * RULES.toll[level]);
  if (hasGroup(s, owner, tile)) t *= 2;
  if (s.festival === tile) t *= 2;
  return t;
}
export function tollOf(s: State, tile: number, payer: number | null) {
  const o = s.lands[tile].owner; if (o === null) return 0;
  let t = baseToll(s, tile);
  if (s.players[o].boost) t *= RULES.boost;
  if (payer !== null) t *= CHARS[s.players[payer].char].toll;
  return Math.max(1, Math.round(t));
}
export function stepCost(s: State, p: number, tile: number, to: number, discount: boolean) {
  const l = s.lands[tile]; let c = 0; const from = l.owner === null ? 0 : l.level + 1;
  for (let k = from; k <= to; k++) {
    const base = Math.round(price(tile) * RULES.build[k]);
    c += k === 0 ? base : Math.max(1, Math.round(base * CHARS[s.players[p].char].build * (discount ? RULES.discount : 1)));
  }
  return c;
}
export const assets = (s: State, p: number) => s.players[p].cash + OWNABLE.reduce((a, i) => a + (s.lands[i].owner === p ? valueOf(s, i) : 0), 0);
export function buildOptions(s: State, discount = false): number[] {
  const p = s.players[s.turn], l = s.lands[p.pos]; if (!l) return [];
  const from = l.owner === null ? 0 : l.level + 1, to = isSpot(p.pos) ? 0 : l.owner === null ? 3 : 4; const out: number[] = [];
  for (let k = from; k <= to; k++) if (stepCost(s, s.turn, p.pos, k, discount) <= p.cash) out.push(k);
  return out;
}
export const bandOf = (n: number): Band => (n <= 5 ? 'small' : n <= 8 ? 'mid' : 'big');
/** 狙いの帯が出る確率。画面にもこの数字をそのまま出す */
export function hitChance(band: Band, acc: number, char: CharId = 'haru') { const q = aimPower(acc, char); return q + (1 - q) * (band === 'mid' ? 16 / 36 : 10 / 36); }
const aimPower = (acc: number, char: CharId) => 0.1 + CHARS[char].aim + 0.5 * clamp(Number.isFinite(acc) ? acc : 0, 0, 1);

// ---- 独占とリーチ ----
export function monopoly(s: State, p: number, extra = -1): 'triple' | 'line' | null {
  const mine = (i: number) => i === extra || s.lands[i].owner === p;
  if (LINES.some(l => l.every(mine))) return 'line';
  if (GROUPS.filter(g => g.every(mine)).length >= 3) return 'triple';
  return null;
}
export function reachOf(s: State, p: number): number[] {
  if (s.players[p].bankrupt || monopoly(s, p)) return [];
  return LANDS.filter(i => s.lands[i].owner !== p && monopoly(s, p, i));
}

// ---- 進行 ----
export function apply(prev: State, a: Action): { state: State; events: Ev[] } {
  const s = structuredClone(prev), ev: Ev[] = [];
  const p = s.turn, me = s.players[p];
  const need = (ok: any, msg: string) => { if (!ok) throw new Error(msg); };
  const spend = (card: CardId) => { const i = me.cards.indexOf(card); need(i >= 0, 'そのカードを持っていません'); need(!s.cardUsed, 'カードは1ターン1枚までです'); me.cards.splice(i, 1); s.cardUsed = true; ev.push({ e: 'card', p, card }); };
  need(s.phase !== 'over', '試合は終わっています');

  if (a.t === 'card') {
    need(s.phase === 'roll', '今は使えません');
    need(a.card === 'navi' || a.card === 'boost' || a.card === 'guard', 'このタイミングでは使えません');
    if (a.card === 'navi') need(Number.isInteger(a.value) && a.value! >= 2 && a.value! <= 12, '出目は2〜12です');
    spend(a.card);
    if (a.card === 'navi') s.forced = a.value!; else me[a.card as 'boost' | 'guard'] = true;
  } else if (a.t === 'roll') {
    need(s.phase === 'roll', '今は振れません'); need(['small', 'mid', 'big'].includes(a.band), '帯が不正です');
    me.fly = false;
    let d1 = 0, d2 = 0; const forced = s.forced;
    if (forced !== null) { d1 = clamp(Math.ceil(forced / 2), 1, 6); d2 = forced - d1; s.forced = null; }
    else { const aimed = rand(s) < aimPower(a.acc, me.char); do { d1 = die(s); d2 = die(s); } while (aimed && bandOf(d1 + d2) !== a.band); }
    ev.push({ e: 'dice', p, d1, d2, total: d1 + d2, hit: forced !== null || bandOf(d1 + d2) === a.band, band: a.band });
    walk(s, ev, p, d1 + d2); land(s, ev, p);
  } else if (a.t === 'fly') {
    need(s.phase === 'roll' && me.fly, '今は飛べません'); need(Number.isInteger(a.to) && a.to >= 0 && a.to < N && a.to !== me.pos, '行き先が不正です');
    me.fly = false; s.forced = null; const from = me.pos; me.pos = a.to; ev.push({ e: 'fly', p, from, to: a.to });
    if (a.to < from) salary(s, ev, p);
    land(s, ev, p, true);
  } else if (a.t === 'build') {
    need(s.phase === 'build', '今は建てられません'); const tile = me.pos, l = s.lands[tile];
    if (a.level >= 0) {
      const disc = !!a.discount; need(Number.isInteger(a.level) && buildOptions(s, disc).includes(a.level), 'その段階は建てられません');
      if (disc) { need(me.cards.includes('discount'), 'そのカードを持っていません'); }
      const cost = stepCost(s, p, tile, a.level, disc), from = l.owner === null ? -1 : l.level;
      if (disc) spend('discount');
      me.cash -= cost; l.owner = p; l.level = a.level; ev.push({ e: 'build', p, tile, from, level: a.level, cost });
      if (from < 0 && hasGroup(s, p, tile)) ev.push({ e: 'group', p, color: (TILES[tile] as any).color, tile });
    }
    endTurn(s, ev);
  } else if (a.t === 'toll') {
    need(s.phase === 'toll', '今は使えません');
    if (a.shield) { spend('shield'); ev.push({ e: 'shield', p, tile: me.pos }); endTurn(s, ev); } else payToll(s, ev, p);
  } else if (a.t === 'takeover') {
    need(s.phase === 'takeover', '今は買収できません');
    if (a.yes) {
      const tile = me.pos, c = takeoverCost(s, tile), from = s.lands[tile].owner!; need(me.cash >= c, 'お金が足りません');
      me.cash -= c; s.players[from].cash += c; s.lands[tile].owner = p; ev.push({ e: 'takeover', p, from, tile, cost: c });
      if (hasGroup(s, p, tile)) ev.push({ e: 'group', p, color: (TILES[tile] as any).color, tile });
    }
    endTurn(s, ev);
  } else if (a.t === 'festival') {
    need(s.phase === 'festival', '今は選べません'); need(s.lands[a.tile]?.owner === p, '自分の土地を選んでください');
    s.festival = a.tile; ev.push({ e: 'festival', p, tile: a.tile }); endTurn(s, ev);
  } else if (a.t === 'mini') {
    need(s.phase === 'mini' && s.mini, '今は遊べません'); const m = s.mini!;
    if (a.stop) { const v = m.step > 0 ? RULES.miniPrize[m.step - 1] : 0; ev.push({ e: 'ministop', p, amount: v }); if (v) gain(s, ev, p, v, 'カミナリよけ'); s.mini = null; endTurn(s, ev); }
    else {
      need(Number.isInteger(a.pick) && a.pick! >= 0 && a.pick! <= 2, '雲を選んでください');
      // カミナリの位置は、選んだあとにサーバーの乱数で決まる（先に知る方法はない）
      const thunder = Math.floor(rand(s) * 3), ok = a.pick !== thunder; if (ok) m.step++;
      ev.push({ e: 'minipick', p, pick: a.pick, thunder, ok, step: m.step, pot: ok ? RULES.miniPrize[m.step - 1] : 0 });
      if (!ok) { s.mini = null; endTurn(s, ev); } else if (m.step >= RULES.miniPrize.length) { gain(s, ev, p, RULES.miniPrize[m.step - 1], 'カミナリよけ'); s.mini = null; endTurn(s, ev); }
    }
  } else need(false, '不明な操作です');
  return { state: s, events: ev };
}

function gain(s: State, ev: Ev[], p: number, n: number, why: string, bonus = true) { const v = Math.round(n * (bonus ? CHARS[s.players[p].char].income : 1)); s.players[p].cash += v; ev.push({ e: 'gain', p, amount: v, why }); }
function salary(s: State, ev: Ev[], p: number) { const v = Math.round(RULES.salary * CHARS[s.players[p].char].salary); s.players[p].cash += v; ev.push({ e: 'salary', p, amount: v }); }
function drawCard(s: State, ev: Ev[], p: number) {
  const pool: CardId[] = ['shield', 'navi', 'discount', 'boost', 'guard']; const card = pool[Math.floor(rand(s) * pool.length)];
  if (s.players[p].cards.length >= RULES.hand) { gain(s, ev, p, 8, '手札がいっぱいなのでお金に交換'); return; }
  s.players[p].cards.push(card); ev.push({ e: 'draw', p, card });
}
function walk(s: State, ev: Ev[], p: number, n: number) {
  const me = s.players[p], path: number[] = []; let crossed = false;
  for (let i = 1; i <= n; i++) { const t = (me.pos + i) % N; path.push(t); if (t === 0) crossed = true; }
  const from = me.pos; me.pos = path[path.length - 1]; ev.push({ e: 'move', p, from, path, crossed });
  if (crossed) salary(s, ev, p);
}
function land(s: State, ev: Ev[], p: number, flew = false): void {
  const me = s.players[p], tile = me.pos, t = TILES[tile];
  if (t.kind === 'land' || t.kind === 'spot') {
    const l = s.lands[tile];
    if (l.owner === null || l.owner === p) { if (buildOptions(s).length) { s.phase = 'build'; return; } if (l.owner === null || (t.kind === 'land' && l.level < 4)) ev.push({ e: 'nomoney', p, tile }); return endTurn(s, ev); }
    if (me.cards.includes('shield') && !s.cardUsed) { s.phase = 'toll'; return; }
    return payToll(s, ev, p);
  }
  if (t.kind === 'start') { drawCard(s, ev, p); return endTurn(s, ev); }
  if (t.kind === 'game') { s.phase = 'mini'; s.mini = { step: 0 }; ev.push({ e: 'mini', p }); return; }
  if (t.kind === 'sky') { if (!flew) { me.fly = true; ev.push({ e: 'sky', p }); } return endTurn(s, ev); }
  if (t.kind === 'onsen') { me.rest = true; ev.push({ e: 'onsen', p }); gain(s, ev, p, 14, '湯けむり休暇'); drawCard(s, ev, p); return endTurn(s, ev); }
  if (t.kind === 'fest') { if (OWNABLE.some(i => s.lands[i].owner === p)) { s.phase = 'festival'; return; } gain(s, ev, p, 14, '屋台のお手伝い'); return endTurn(s, ev); }
  const k = EVENTS[Math.floor(rand(s) * EVENTS.length)]; ev.push({ e: 'event', p, id: k.id, name: k.name, desc: k.desc });
  if (k.id === 'tour') gain(s, ev, p, 30, k.name);
  else if (k.id === 'hit') gain(s, ev, p, 20, k.name);
  else if (k.id === 'cardA' || k.id === 'cardB') drawCard(s, ev, p);
  else if (k.id === 'wind') { walk(s, ev, p, 3); return land(s, ev, p); }
  else if (k.id === 'gift') {
    let sum = 0; s.players.forEach((o, i) => { if (i !== p && !o.bankrupt) { const v = Math.min(8, o.cash); o.cash -= v; sum += v; ev.push({ e: 'lose', p: i, amount: v, why: k.name }); } }); gain(s, ev, p, sum, k.name);
  } else if (k.id === 'storm') { const n = LANDS.reduce((x, i) => x + (s.lands[i].owner === p ? s.lands[i].level : 0), 0); const v = Math.min(me.cash, n * 2); me.cash -= v; ev.push({ e: 'lose', p, amount: v, why: k.name }); }
  else if (k.id === 'tax') { const v = Math.floor(me.cash * 0.1); me.cash -= v; ev.push({ e: 'lose', p, amount: v, why: k.name }); }
  endTurn(s, ev);
}
function payToll(s: State, ev: Ev[], p: number) {
  const me = s.players[p], tile = me.pos, o = s.lands[tile].owner!, toll = tollOf(s, tile, p);
  // 足りないときは、安い土地から順に売る
  while (me.cash < toll) {
    const mine = OWNABLE.filter(i => s.lands[i].owner === p).sort((x, y) => valueOf(s, x) - valueOf(s, y)); if (!mine.length) break;
    const sell = mine.find(i => me.cash + Math.round(valueOf(s, i) * RULES.sell) >= toll) ?? mine[0];
    const v = Math.round(valueOf(s, sell) * RULES.sell); me.cash += v; s.lands[sell] = { owner: null, level: 0 }; if (s.festival === sell) s.festival = null; ev.push({ e: 'sell', p, tile: sell, amount: v });
  }
  if (me.cash < toll) {
    const v = me.cash; me.cash = 0; s.players[o].cash += v; ev.push({ e: 'toll', p, to: o, tile, amount: v, due: toll });
    me.bankrupt = true; me.outOrder = s.players.filter(x => x.bankrupt).length; me.cards = []; me.boost = me.guard = me.fly = me.rest = false;
    for (const i of OWNABLE) if (s.lands[i].owner === p) s.lands[i] = { owner: null, level: 0 };
    ev.push({ e: 'bankrupt', p, by: o }); return endTurn(s, ev);
  }
  me.cash -= toll; s.players[o].cash += toll; ev.push({ e: 'toll', p, to: o, tile, amount: toll, due: toll });
  if (!isSpot(tile) && me.cash >= takeoverCost(s, tile) && !s.players[o].guard) { s.phase = 'takeover'; return; }
  endTurn(s, ev);
}
function finish(s: State, ev: Ev[], winner: number, reason: Reason) {
  const others = s.players.map((_, i) => i).filter(i => i !== winner)
    .sort((x, y) => { const A = s.players[x], B = s.players[y]; if (A.bankrupt !== B.bankrupt) return A.bankrupt ? 1 : -1; return A.bankrupt ? B.outOrder - A.outOrder : assets(s, y) - assets(s, x); });
  s.phase = 'over'; s.winner = winner; s.reason = reason; s.ranking = [winner, ...others]; s.reach = s.players.map(() => []);
  ev.push({ e: 'over', winner, reason, ranking: s.ranking });
}
const richest = (s: State, list: number[]) => list.sort((x, y) => assets(s, y) - assets(s, x))[0];
function checkMonopoly(s: State, ev: Ev[]) {
  if (s.round < RULES.winFromRound) return false;
  const w = s.players.map((_, i) => i).filter(i => !s.players[i].bankrupt && monopoly(s, i)); if (!w.length) return false;
  const x = richest(s, w); finish(s, ev, x, monopoly(s, x)!); return true;
}
function endTurn(s: State, ev: Ev[]) {
  const alive = s.players.map((_, i) => i).filter(i => !s.players[i].bankrupt);
  if (alive.length === 1) return finish(s, ev, alive[0], 'last');
  if (checkMonopoly(s, ev)) return;
  for (let i = 0; i < s.players.length; i++) {
    const r = reachOf(s, i); if (r.some(t => !s.reach[i].includes(t))) ev.push({ e: 'reach', p: i, tiles: r });
    s.reach[i] = r;
  }
  for (;;) {
    const cur = s.turn; let n = cur; do n = (n + 1) % s.players.length; while (s.players[n].bankrupt);
    if (n <= cur) {
      if (s.round >= RULES.maxRounds) return finish(s, ev, richest(s, alive), 'time');
      s.round++; ev.push({ e: 'round', round: s.round }); if (checkMonopoly(s, ev)) return;
    }
    s.turn = n; s.phase = 'roll'; s.cardUsed = false; s.forced = null; const np = s.players[n]; np.boost = np.guard = false;
    if (np.rest) { np.rest = false; ev.push({ e: 'rest', p: n }); continue; }
    ev.push({ e: 'turn', p: n }); return;
  }
}
