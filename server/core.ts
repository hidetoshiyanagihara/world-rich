// オンライン対戦の本体。データベースの種類に依存しない（本番は Supabase、テストはメモリ）
import { createGame, apply } from '../src/engine/engine.ts';
import type { Action, Ev, State } from '../src/engine/engine.ts';
import { cpuAction } from '../src/engine/ai.ts';
import { CHARS } from '../src/engine/data.ts';
import type { CharId } from '../src/engine/data.ts';
import { pull, reward, equipOk, ITEMS, FREE_STAMPS, GIFT } from '../src/engine/gacha.ts';

export interface Profile { id: string; rev: number; name: string; coins: number; pity: number; items: string[]; equip: Record<string, string>; cpu_day: string; cpu_count: number; cpu_at: number; handover: string | null; rate?: number; rgames?: number }
export interface Seat { player: string | null; name: string; char: CharId; equip: Record<string, string>; seen: number; miss: number }
export interface Entry { seq: number; by: number; a: Action | null; auto: boolean; events: Ev[]; state: State }
export interface Room { code: string; ver: number; host: string; size: number; status: 'lobby' | 'play' | 'over'; seats: Seat[]; seatOf: number[]; game: string; state: State | null; seq: number; log: Entry[]; deadline: number; stamps: { n: number; seat: number; id: string }[]; updated: number; ranked?: boolean; rates?: number[]; delta?: number[]; queue?: QEntry[] }
/** ランクマッチの待ち行列（特別な部屋 RANKQ0 に入れておく） */
export interface QEntry { player: string; name: string; char: CharId; equip: Record<string, string>; rate: number; since: number; seen: number; room?: string }
export interface RankRow { player: string; name: string; games: number; wins: number; avg: number }
export interface Db {
  tokenOwner(hash: string): Promise<string | null>; addToken(hash: string, player: string): Promise<void>;
  player(id: string): Promise<Profile | null>; newPlayer(p: Omit<Profile, 'id'>): Promise<Profile>; savePlayer(p: Profile): Promise<boolean>; byHandover(hash: string): Promise<Profile | null>;
  room(code: string): Promise<Room | null>; newRoom(r: Room): Promise<boolean>; saveRoom(r: Room): Promise<boolean>;
  addResults(rows: { game: string; player: string; rank: number; n: number; at: number }[]): Promise<void>; ranking(player: string, since: number): Promise<RankRow[]>;
  topRates(): Promise<{ player: string; name: string; rate: number; rgames: number }[]>; deleteTokens(player: string): Promise<void>;
}
export interface Ctx { db: Db; now: () => number; rnd: () => number }
export const TURN_MS = 45000, ANIM_MS = 8000, LOG_MAX = 16;
export class Refuse extends Error {}
const no = (m: string): never => { throw new Refuse(m); };
const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const randomText = (n: number) => { let o = ''; while (o.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 248 && o.length < n) o += ABC[b % 31]; return o; };
const secure = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
export async function sha(s: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
const cleanName = (v: unknown) => [...String(v ?? '').replace(/[\p{C}<>&"']/gu, '').trim()].slice(0, 10).join('') || no('名前を入れてください');
const charOf = (v: unknown): CharId => (typeof v === 'string' && Object.hasOwn(CHARS, v) ? (v as CharId) : no('キャラを選んでください'));
const pub = (p: Profile) => ({ name: p.name, coins: p.coins, pity: p.pity, items: p.items, equip: p.equip, rate: p.rate ?? 1000, rgames: p.rgames ?? 0 });
export const QCODE = 'RANKQ0', RATE_K = 32;

async function edit<T>(c: Ctx, id: string, f: (p: Profile) => T | Promise<T>): Promise<{ p: Profile; out: T }> { for (let i = 0; i < 6; i++) { const p = await c.db.player(id); if (!p) no('ログインし直してください'); const out = await f(p!); if (await c.db.savePlayer(p!)) return { p: p!, out }; } return no('混み合っています。もう一度お試しください'); }
/** 部屋を読み、書きかえて保存する。同時に書かれたら読み直してやり直す */
async function editRoom(c: Ctx, code: string, f: (r: Room) => boolean | void | Promise<boolean | void>): Promise<Room> { for (let i = 0; i < 8; i++) { const r = await c.db.room(code); if (!r) no('その合言葉の部屋は見つかりません'); if ((await f(r!)) === false) return r!; r!.updated = c.now(); if (await c.db.saveRoom(r!)) { await settle(c, r!); return r!; } } return no('混み合っています。もう一度お試しください'); }
const settled = (r: Room) => (r as any).justOver as { game: string; player: string; rank: number; n: number; at: number }[] | undefined;
async function settle(c: Ctx, r: Room) { const rows = settled(r); if (!rows) return; delete (r as any).justOver; const dl = (r as any).justRated as Record<string, number> | undefined; delete (r as any).justRated; for (const x of rows) await edit(c, x.player, p => { p.coins += reward(x.rank); if (dl && x.player in dl) { p.rate = (p.rate ?? 1000) + dl[x.player]; p.rgames = (p.rgames ?? 0) + 1; } }); if (rows.length >= 2) await c.db.addResults(rows); }

const seatIndex = (r: Room, player: string) => r.seats.findIndex(s => s.player === player);
/** 盤面での自分の番号（試合中は席順を混ぜている） */
const turnOf = (r: Room, seat: number) => (r.status === 'lobby' ? seat : r.seatOf.indexOf(seat));
function maskState(s: State, you: number): State { return { ...s, rng: 0, players: s.players.map((p, i) => (i === you ? p : { ...p, cards: p.cards.map(() => null) as any })) }; }
const maskEv = (e: Ev, you: number): Ev => (e.e === 'draw' && e.p !== you ? { ...e, card: null } : e);
function view(c: Ctx, r: Room, player: string, since: number) {
  const seat = seatIndex(r, player); if (seat < 0) no('この部屋に参加していません'); const you = turnOf(r, seat); const order = r.status === 'lobby' ? r.seats.map((_, i) => i) : r.seatOf;
  return { code: r.code, status: r.status, size: r.size, host: r.host === player, you, game: r.game, seq: r.seq, left: Math.max(0, r.deadline - c.now()), stamps: r.stamps, ranked: !!r.ranked, rates: r.rates ? order.map(i => r.rates![i]) : null, delta: r.delta ? order.map(i => r.delta![i]) : null,
    seats: order.map(i => { const s = r.seats[i]; return s ? { name: s.name, char: s.char, equip: s.equip, cpu: !s.player, host: s.player === r.host, on: !s.player || c.now() - s.seen < 20000 } : null; }),
    state: r.state && maskState(r.state, you), entries: r.log.filter(e => e.seq > since).map(e => ({ ...e, events: e.events.map(x => maskEv(x, you)), state: maskState(e.state, you) })) };
}
const isCpu = (r: Room, turn: number) => !r.seats[r.seatOf[turn]].player;
function push(r: Room, a: Action, auto: boolean) { const by = r.state!.turn, x = apply(r.state!, a); r.state = x.state; r.seq++; r.log.push({ seq: r.seq, by, a, auto, events: x.events, state: x.state }); if (r.log.length > LOG_MAX) r.log.splice(0, r.log.length - LOG_MAX); }
/** CPUの番を進め、締め切りと決着を処理する */
function advance(c: Ctx, r: Room) {
  let n = 1; while (r.state!.phase !== 'over' && isCpu(r, r.state!.turn)) { push(r, cpuAction(r.state!), true); n++; }
  if (r.state!.phase === 'over') { r.status = 'over'; const rows = r.seatOf.map((seat, i) => ({ game: r.game, player: r.seats[seat].player!, rank: r.state!.ranking.indexOf(i) + 1, n: r.seatOf.length, at: c.now() })).filter(x => x.player); (r as any).justOver = rows; if (r.ranked && r.rates) rate(r); return; }
  const s = r.seats[r.seatOf[r.state!.turn]]; r.deadline = c.now() + Math.min(n, LOG_MAX) * ANIM_MS + (s.miss >= 2 ? 6000 : TURN_MS);
}
/** 2人のランクマッチ：イロレーティング。勝てば上がり、負ければ同じだけ下がる */
function rate(r: Room) {
  const w = r.seatOf[r.state!.ranking[0]], l = r.seatOf[r.state!.ranking[1]], ra = r.rates!, e = 1 / (1 + 10 ** ((ra[l] - ra[w]) / 400)), d = Math.max(1, Math.round(RATE_K * (1 - e)));
  r.delta = r.seats.map((_, i) => (i === w ? d : i === l ? -d : 0)); (r as any).justRated = Object.fromEntries(r.seats.map((s, i) => [s.player, r.delta![i]]));
}
/** 席を埋めて試合を始める（部屋の「開始」とランクマッチで共通） */
function startGame(c: Ctx, r: Room) {
  r.seats = r.seats.filter(s => s.player); const used = r.seats.map(s => s.char), rest = (Object.keys(CHARS) as CharId[]).filter(x => !used.includes(x)); while (r.seats.length < r.size) { const ch = rest.splice(Math.floor(c.rnd() * rest.length), 1)[0]; r.seats.push({ player: null, name: CHARS[ch].name, char: ch, equip: {}, seen: 0, miss: 0 }); }
  r.seatOf = r.seats.map((_, i) => i); for (let i = r.seatOf.length - 1; i > 0; i--) { const j = Math.floor(secure() * (i + 1)); [r.seatOf[i], r.seatOf[j]] = [r.seatOf[j], r.seatOf[i]]; }
  r.seats.forEach(s => { s.miss = 0; }); r.game = crypto.randomUUID(); r.status = 'play'; r.state = createGame({ players: r.seatOf.map(i => ({ name: r.seats[i].name, char: r.seats[i].char, cpu: !r.seats[i].player })), seed: crypto.getRandomValues(new Int32Array(1))[0] }); r.seq++; r.log = [{ seq: r.seq, by: -1, a: null, auto: true, events: [], state: r.state }]; advance(c, r); r.deadline += 8000;
}
/** 待つほど、組める相手のレートの幅が広がる */
const reach = (wait: number) => 100 + 15 * wait;
function weekStart(now: number) { const jst = now + 9 * 36e5, d = Math.floor(jst / 864e5), dow = (d + 3) % 7; return (d - dow) * 864e5 - 9 * 36e5; }

export async function handle(c: Ctx, token: string | null, b: any): Promise<any> {
  const op = String(b?.op ?? ''), code = String(b?.code ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6);
  if (op === 'hello') { const name = cleanName(b.name), t = randomText(40); const p = await c.db.newPlayer({ rev: 0, name, coins: GIFT, pity: 0, items: [], equip: {}, cpu_day: '', cpu_count: 0, cpu_at: 0, handover: null }); await c.db.addToken(await sha(t), p.id); return { token: t, me: pub(p) }; }
  if (op === 'redeem') { const k = String(b.handover ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); const p = k.length === 12 ? await c.db.byHandover(await sha(k)) : null; if (!p) return no('引き継ぎコードが違うか、もう使われています'); const t = randomText(40); p.handover = null; if (!(await c.db.savePlayer(p))) no('もう一度お試しください'); await c.db.addToken(await sha(t), p.id); return { token: t, me: pub(p) }; }
  const id = token && token.length < 200 ? await c.db.tokenOwner(await sha(token)) : null; if (!id) return no('ログインし直してください');
  const me = (await c.db.player(id)) ?? no('ログインし直してください') as never;

  switch (op) {
    case 'me': return pub(me);
    case 'rename': return pub((await edit(c, id, p => { p.name = cleanName(b.name); })).p);
    case 'handover': { const k = randomText(12); const h = await sha(k); await edit(c, id, p => { p.handover = h; }); return { code: k }; }
    case 'gacha': { const n = b.n === 10 ? 10 : 1; const { p, out } = await edit(c, id, p => { const got = []; for (let i = 0; i < n; i++) { let r; try { r = pull(p, secure); } catch { return no('コインが足りません'); } Object.assign(p, r.state); got.push({ id: r.item.id, dup: r.dup, back: r.back }); } return got; }); return { me: pub(p), got: out }; }
    case 'equip': { const slot = String(b.slot), it = String(b.id ?? ''); return pub((await edit(c, id, p => { if (!equipOk(p.items, slot, it)) no('その景品は持っていません'); if (it) p.equip = { ...p.equip, [slot]: it }; else { p.equip = { ...p.equip }; delete p.equip[slot]; } })).p); }
    case 'cpu': return pub((await edit(c, id, p => { const day = new Date(c.now() + 9 * 36e5).toISOString().slice(0, 10); if (p.cpu_day !== day) { p.cpu_day = day; p.cpu_count = 0; } if (p.cpu_count >= 10 || c.now() - p.cpu_at < 60000) return; p.cpu_count++; p.cpu_at = c.now(); p.coins += reward(Math.max(1, Math.min(4, Math.floor(Number(b.rank)) || 4))); })).p);
    case 'ranking': { const tag = (rows: RankRow[]) => rows.sort((x, y) => y.wins - x.wins || x.avg - y.avg || y.games - x.games).slice(0, 50).map(r => ({ name: r.name, games: r.games, wins: r.wins, avg: r.avg, you: r.player === id })); return { rate: (await c.db.topRates()).slice(0, 50).map(r => ({ name: r.name, rate: r.rate, games: r.rgames, you: r.player === id })), week: tag(await c.db.ranking(id, weekStart(c.now()))), all: tag(await c.db.ranking(id, 0)) }; }
    case 'create': {
      const char = charOf(b.char), size = [2, 3, 4].includes(b.size) ? b.size : 4;
      for (let i = 0; i < 6; i++) { const r: Room = { code: randomText(6), ver: 0, host: id, size, status: 'lobby', seats: [{ player: id, name: me.name, char, equip: me.equip, seen: c.now(), miss: 0 }], seatOf: [], game: '', state: null, seq: 0, log: [], deadline: 0, stamps: [], updated: c.now() }; if (await c.db.newRoom(r)) return view(c, r, id, 0); } return no('部屋を作れませんでした');
    }
    case 'join': { const char = charOf(b.char); const r = await editRoom(c, code, r => { const i = seatIndex(r, id); if (i >= 0) { r.seats[i].seen = c.now(); if (r.status === 'lobby') r.seats[i].char = char; return; } if (r.status !== 'lobby') no('この部屋の試合はもう始まっています'); if (r.seats.length >= r.size) no('この部屋は満員です'); r.seats.push({ player: id, name: me.name, char, equip: me.equip, seen: c.now(), miss: 0 }); }); return view(c, r, id, Number(b.since) || 0); }
    case 'setup': { const r = await editRoom(c, code, r => { const i = seatIndex(r, id); if (i < 0) no('この部屋に参加していません'); if (r.status === 'play') no('試合中は変えられません'); if (b.char) r.seats[i].char = charOf(b.char); if (b.size && r.host === id && [2, 3, 4].includes(b.size)) r.size = Math.max(b.size, r.seats.filter(s => s.player).length); r.seats[i].equip = me.equip; }); return view(c, r, id, r.seq); }
    case 'leave': { await editRoom(c, code, r => { const i = seatIndex(r, id); if (i < 0 || r.status === 'play') return false; r.seats.splice(i, 1); r.seatOf = r.seatOf.filter(x => x !== i).map(x => (x > i ? x - 1 : x)); if (r.status === 'over') { r.status = 'lobby'; r.seats = r.seats.filter(s => s.player); } if (r.host === id) r.host = r.seats.find(s => s.player)?.player ?? ''; }); return { ok: true }; }
    case 'start': {
      const r = await editRoom(c, code, r => {
        if (seatIndex(r, id) < 0) no('この部屋に参加していません'); if (r.host !== id) no('始められるのは部屋を作った人だけです'); if (r.status === 'play') return false;
        r.ranked = false; delete r.rates; delete r.delta; startGame(c, r); // 同じ部屋での再戦はレートに数えない
      }); return view(c, r, id, 0);
    }
    case 'sync': {
      let r = (await c.db.room(code)) ?? (no('その合言葉の部屋は見つかりません') as never); const i = seatIndex(r, id); if (i < 0) no('この部屋に参加していません');
      const late = r.status === 'play' && c.now() > r.deadline, stale = c.now() - r.seats[i].seen > 8000;
      if (late || stale) r = await editRoom(c, code, r => { const k = seatIndex(r, id); if (k < 0) no('この部屋に参加していません'); r.seats[k].seen = c.now(); if (r.status === 'play' && c.now() > r.deadline) { r.seats[r.seatOf[r.state!.turn]].miss++; push(r, cpuAction(r.state!), true); advance(c, r); } });
      return view(c, r, id, Number(b.since) || 0);
    }
    case 'act': {
      const r = await editRoom(c, code, r => { const seat = seatIndex(r, id); if (seat < 0) no('この部屋に参加していません'); if (r.status !== 'play') return false; if (r.seq !== b.seq) return false; if (r.state!.turn !== r.seatOf.indexOf(seat)) no('あなたの番ではありません'); r.seats[seat].miss = 0; r.seats[seat].seen = c.now(); try { push(r, b.action, false); } catch (e) { no((e as Error).message); } advance(c, r); });
      return view(c, r, id, Number(b.since) || 0);
    }
    case 'rank': {
      const char = charOf(b.char); let made: Room | null = null;
      if (!(await c.db.room(QCODE))) await c.db.newRoom({ code: QCODE, ver: 0, host: '', size: 0, status: 'play', seats: [], seatOf: [], game: '', state: null, seq: 0, log: [], deadline: 0, stamps: [], updated: c.now(), queue: [] });
      const q = await editRoom(c, QCODE, r => {
        const now = c.now(), Q = (r.queue ?? []).filter(e => now - e.seen < (e.room ? 60000 : 15000)); r.queue = Q; made = null;
        let mine = Q.find(e => e.player === id); if (mine?.room) { mine.seen = now; return; }
        if (!mine) { mine = { player: id, name: me.name, char, equip: me.equip, rate: me.rate ?? 1000, since: now, seen: now }; Q.push(mine); } else { mine.seen = now; mine.char = char; mine.equip = me.equip; }
        const m = mine, wait = (e: QEntry) => (now - e.since) / 1000;
        const opp = Q.filter(e => e.player !== id && !e.room).sort((x, y) => Math.abs(x.rate - m.rate) - Math.abs(y.rate - m.rate)).find(e => Math.abs(e.rate - m.rate) <= reach(Math.max(wait(e), wait(m))));
        if (opp) { const code = randomText(6); m.room = opp.room = code; const seat = (e: QEntry): Seat => ({ player: e.player, name: e.name, char: e.char === m.char && e !== m ? ((Object.keys(CHARS) as CharId[]).find(x => x !== m.char)!) : e.char, equip: e.equip, seen: now, miss: 0 }); made = { code, ver: 0, host: opp.player, size: 2, status: 'lobby', seats: [seat(opp), seat(m)], seatOf: [], game: '', state: null, seq: 0, log: [], deadline: 0, stamps: [], updated: now, ranked: true, rates: [opp.rate, m.rate] }; }
      });
      if (made) { const r: Room = made; startGame(c, r); await c.db.newRoom(r); }
      const mine = q.queue!.find(e => e.player === id)!; return mine.room ? { code: mine.room } : { waiting: true, n: q.queue!.filter(e => !e.room).length, sec: Math.round((c.now() - mine.since) / 1000), rate: me.rate ?? 1000 };
    }
    case 'rank_cancel': { if (await c.db.room(QCODE)) await editRoom(c, QCODE, r => { const n = (r.queue ?? []).length; r.queue = (r.queue ?? []).filter(e => e.player !== id || e.room); if (r.queue.length === n) return false; }); return { ok: true }; }
    case 'delete': {
      await edit(c, id, p => { p.name = '退会したプレイヤー'; p.coins = 0; p.pity = 0; p.items = []; p.equip = {}; p.handover = null; p.rate = 1000; p.rgames = 0; });
      if (await c.db.room(QCODE)) await editRoom(c, QCODE, r => { r.queue = (r.queue ?? []).filter(e => e.player !== id); });
      await c.db.deleteTokens(id); return { ok: true };
    }
    case 'stamp': { const it = String(b.id); if (!FREE_STAMPS.some(s => s[0] === it) && !(me.items.includes(it) && ITEMS.some(x => x.id === it && x.kind === 'stamp'))) no('そのスタンプは持っていません'); const r = await editRoom(c, code, r => { const seat = seatIndex(r, id); if (seat < 0) no('この部屋に参加していません'); r.stamps = [...r.stamps, { n: (r.stamps.at(-1)?.n ?? 0) + 1, seat: turnOf(r, seat), id: it }].slice(-8); }); return view(c, r, id, Number(b.since) || 0); }
  }
  return no('不明な操作です');
}
