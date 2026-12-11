import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, TURN_MS, sha } from '../server/core.ts';
import { memoryDb } from '../server/memory.ts';
import { cpuAction } from '../src/engine/ai.ts';

const setup = () => { const db = memoryDb(); let now = Date.parse('2026-12-10T12:00:00Z'); const ctx = { db, now: () => now, rnd: Math.random }; const call = (token: string | null, b: any) => handle(ctx as any, token, b); return { db, call, tick: (ms: number) => (now += ms) }; };
const join = async (x: any, name: string) => { const r = await x.call(null, { op: 'hello', name }); return r.token as string; };
const fails = (p: Promise<any>, re: RegExp) => assert.rejects(p, re);
/** 全員がCPUの考えで最後まで遊ぶ */
async function playOut(x: any, code: string, tokens: string[], max = 900) { let v: any; for (let k = 0; k < max; k++) { let acted = false; for (const t of tokens) { v = await x.call(t, { op: 'sync', code, since: 0 }); if (v.status === 'over') return v; if (v.state.turn === v.you) { const s = structuredClone(v.state); const a = cpuAction({ ...s, rng: 1 }); v = await x.call(t, { op: 'act', code, seq: v.seq, action: a }); acted = true; if (v.status === 'over') return v; } } if (!acted) x.tick(TURN_MS * 4); } throw new Error('終わらない'); }
async function room(x: any, names: string[], size = names.length) { const ts: string[] = []; for (const n of names) ts.push(await join(x, n)); const r = await x.call(ts[0], { op: 'create', char: 'haru', size }); for (let i = 1; i < ts.length; i++) await x.call(ts[i], { op: 'join', code: r.code, char: ['riri', 'gen', 'koto'][i - 1] }); return { ts, code: r.code as string }; }

test('名前だけで参加でき、合言葉は6文字', async () => { const x = setup(); const t = await join(x, 'たろう'); const r = await x.call(t, { op: 'create', char: 'haru', size: 2 }); assert.match(r.code, /^[2-9A-HJKMNP-Z]{6}$/); assert.equal(r.seats[0].name, 'たろう'); assert.equal(r.you, 0); assert.equal(r.status, 'lobby'); });
test('合言葉で友達が入れる。小文字でもよい', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); assert.equal((await x.call(ts[1], { op: 'sync', code: code.toLowerCase(), since: 0 })).seats.length, 2); });
test('ないはずの合言葉・満員・開始後は入れない', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); const c = await join(x, 'C'); await fails(x.call(c, { op: 'join', code: 'ZZZZZZ', char: 'haru' }), /見つかりません/); await fails(x.call(c, { op: 'join', code, char: 'haru' }), /満員/); await x.call(ts[0], { op: 'start', code }); await fails(x.call(c, { op: 'join', code, char: 'haru' }), /始まって/); });
test('同じ人が2回入っても席は1つ（再接続）', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); const r = await x.call(ts[1], { op: 'join', code, char: 'gen' }); assert.equal(r.seats.length, 2); assert.equal(r.you, 1); });
test('鍵がなければ何もできない', async () => { const x = setup(); await fails(x.call(null, { op: 'create', char: 'haru', size: 2 }), /ログイン/); await fails(x.call('nise', { op: 'me' }), /ログイン/); });
test('部屋にいない人は盤面を見られず、操作もできない', async () => { const x = setup(); const { code } = await room(x, ['A', 'B']); const c = await join(x, 'C'); await fails(x.call(c, { op: 'sync', code, since: 0 }), /参加していません/); await fails(x.call(c, { op: 'act', code, seq: 0, action: { t: 'roll', band: 'mid', acc: 1 } }), /参加していません/); });
test('始められるのは部屋を作った人だけ。空席はCPUが入る', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B'], 4); await fails(x.call(ts[1], { op: 'start', code }), /作った人/); const r = await x.call(ts[0], { op: 'start', code }); assert.equal(r.state.players.length, 4); assert.equal(r.state.players.filter((p: any) => p.cpu).length, 2); });
test('乱数の種と相手の手札は端末に送られない', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); await x.call(ts[0], { op: 'start', code }); const raw = (await x.db.room(code))!; raw.state!.players.forEach(p => (p.cards = ['shield', 'navi'])); const v = await x.call(ts[0], { op: 'sync', code, since: 0 }); assert.equal(v.state.rng, 0); for (const e of v.entries) assert.equal(e.state.rng, 0); assert.deepEqual(v.state.players[v.you].cards, ['shield', 'navi']); assert.ok(v.state.players[1 - v.you].cards.every((c: any) => c === null)); });
test('自分の番でない操作・古い操作・不正な操作は通らない', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); let v = await x.call(ts[0], { op: 'start', code }); const mine = ts[v.state.turn === v.you ? 0 : 1], other = ts[v.state.turn === v.you ? 1 : 0]; const a = { t: 'roll', band: 'mid', acc: 1 }; await fails(x.call(other, { op: 'act', code, seq: v.seq, action: a }), /番ではありません/); await fails(x.call(mine, { op: 'act', code, seq: v.seq, action: { t: 'build', level: 4 } }), /建てられません/); await fails(x.call(mine, { op: 'act', code, seq: v.seq, action: { t: 'fly', to: 5 } }), /飛べません/); await x.call(mine, { op: 'act', code, seq: v.seq, action: a }); const before = (await x.db.room(code))!.seq; await x.call(mine, { op: 'act', code, seq: v.seq, action: a }).catch(() => {}); assert.equal((await x.db.room(code))!.seq, before); });
test('離席すると時間切れでCPUが代わりに動かす', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); let v = await x.call(ts[0], { op: 'start', code }); const s0 = v.seq; v = await x.call(ts[0], { op: 'sync', code, since: 0 }); assert.equal(v.seq, s0, '時間内は動かない'); x.tick(TURN_MS * 3); v = await x.call(ts[0], { op: 'sync', code, since: 0 }); assert.ok(v.seq > s0); });
test('同時に操作が来ても1回しか進まない', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); const v = await x.call(ts[0], { op: 'start', code }); const mine = ts[v.state.turn === v.you ? 0 : 1]; const a = { op: 'act', code, seq: v.seq, action: { t: 'roll', band: 'mid', acc: 1 } }; await Promise.allSettled([x.call(mine, a), x.call(mine, a), x.call(mine, a)]); const r = (await x.db.room(code))!; assert.equal(r.log.filter(e => e.a?.t === 'roll').length, 1); });
test('2人で最後まで遊ぶと、順位とコインが記録され、もう一度遊べる', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); const c0 = (await x.call(ts[0], { op: 'me' })).coins; await x.call(ts[0], { op: 'start', code }); const v = await playOut(x, code, ts); assert.equal(v.status, 'over'); assert.ok((await x.call(ts[0], { op: 'me' })).coins > c0); const k = await x.call(ts[0], { op: 'ranking' }); assert.equal(k.week.length, 2); assert.equal(k.week.reduce((a: number, r: any) => a + r.wins, 0), 1); assert.equal(k.week[0].wins, 1); const g0 = v.game; const r2 = await x.call(ts[0], { op: 'start', code }); assert.equal(r2.status, 'play'); assert.notEqual(r2.game, g0); });
test('4人戦・CPU混じりでも最後まで終わる', async () => { const x = setup(); const a = await room(x, ['A', 'B', 'C', 'D']); await x.call(a.ts[0], { op: 'start', code: a.code }); await playOut(x, a.code, a.ts); const b = await room(x, ['E', 'F'], 4); await x.call(b.ts[0], { op: 'start', code: b.code }); await playOut(x, b.code, b.ts); });
test('1人だけの部屋（残りCPU）はランキングに入らない', async () => { const x = setup(); const { ts, code } = await room(x, ['A'], 2); await x.call(ts[0], { op: 'start', code }); await playOut(x, code, ts); assert.equal((await x.call(ts[0], { op: 'ranking' })).week.length, 0); });
test('ランキングは一緒に遊んだ人だけ。先週の分は今週に入らない', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); await x.call(ts[0], { op: 'start', code }); await playOut(x, code, ts); const c = await join(x, 'C'); assert.equal((await x.call(c, { op: 'ranking' })).week.length, 0); x.tick(8 * 864e5); const r = await x.call(ts[0], { op: 'ranking' }); assert.equal(r.week.length, 0); assert.equal(r.all.length, 2); });
test('ガチャはサーバーで引く。コインが足りなければ断る', async () => { const x = setup(); const t = await join(x, 'A'); const r = await x.call(t, { op: 'gacha', n: 1 }); assert.equal(r.got.length, 1); assert.equal(r.me.items.length, 1); await x.call(t, { op: 'gacha', n: 1 }); await fails(x.call(t, { op: 'gacha', n: 10 }), /コイン/); });
test('装備は持っている物だけ', async () => { const x = setup(); const t = await join(x, 'A'); await fails(x.call(t, { op: 'equip', slot: 'dice', id: 'd_star' }), /持っていません/); });
test('CPU戦のコインは1日10試合まで', async () => { const x = setup(); const t = await join(x, 'A'); let c = 0; for (let i = 0; i < 12; i++) { x.tick(120000); c = (await x.call(t, { op: 'cpu', rank: 1 })).coins; } assert.equal(c, 300 + 120 * 10); });
test('引き継ぎコードで別の端末から同じデータを使える。コードは1回だけ', async () => { const x = setup(); const t = await join(x, 'A'); await x.call(t, { op: 'gacha', n: 1 }); const { code } = await x.call(t, { op: 'handover' }); const r = await x.call(null, { op: 'redeem', handover: code }); assert.notEqual(r.token, t); assert.equal((await x.call(r.token, { op: 'me' })).items.length, 1); await fails(x.call(null, { op: 'redeem', handover: code }), /コード/); });
test('名前は10文字まで・空は断る', async () => { const x = setup(); await fails(x.call(null, { op: 'hello', name: '　 ' }), /名前/); const r = await x.call(null, { op: 'hello', name: 'あいうえおかきくけこさしす' }); assert.equal(r.me.name.length, 10); });
test('スタンプは部屋の全員に届く。持っていないスタンプは使えない', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B']); await x.call(ts[0], { op: 'start', code }); await x.call(ts[0], { op: 'stamp', code, id: 'f_hi' }); const v = await x.call(ts[1], { op: 'sync', code, since: 0 }); assert.equal(v.stamps.at(-1).id, 'f_hi'); await fails(x.call(ts[0], { op: 'stamp', code, id: 's_lucky' }), /持っていません/); });
test('待合室から抜けられる。作った人が抜けたら次の人が引き継ぐ', async () => { const x = setup(); const { ts, code } = await room(x, ['A', 'B'], 3); await x.call(ts[0], { op: 'leave', code }); const v = await x.call(ts[1], { op: 'sync', code, since: 0 }); assert.equal(v.seats.length, 1); assert.equal(v.host, true); });

// ---- ランクマッチ ----
test('ランクマッチ：1人目は待ち、2人目でレートの近い相手と2人対戦が始まる', async () => {
  const x = setup(); const a = await join(x, 'A'), b = await join(x, 'B');
  const r1 = await x.call(a, { op: 'rank', char: 'haru' }); assert.equal(r1.waiting, true); assert.equal(r1.code, undefined);
  const r2 = await x.call(b, { op: 'rank', char: 'gen' }); assert.match(r2.code, /^[2-9A-HJKMNP-Z]{6}$/);
  const r3 = await x.call(a, { op: 'rank', char: 'haru' }); assert.equal(r3.code, r2.code, '待っていた人にも同じ部屋が届く');
  const v = await x.call(a, { op: 'sync', code: r2.code, since: 0 }); assert.equal(v.status, 'play'); assert.equal(v.ranked, true); assert.equal(v.seats.length, 2); assert.ok(v.seats.every((s: any) => !s.cpu));
});
test('ランクマッチ：レートが離れていると、待ち時間が短いうちは組まない', async () => {
  const x = setup(); const a = await join(x, 'A'), b = await join(x, 'B'); const pa = (await x.db.tokenOwner(await sha(a)))!; const p = (await x.db.player(pa))!; p.rate = 1600; await x.db.savePlayer(p);
  await x.call(a, { op: 'rank', char: 'haru' }); assert.equal((await x.call(b, { op: 'rank', char: 'gen' })).waiting, true);
  for (let k = 0; k < 8; k++) { x.tick(5000); await x.call(a, { op: 'rank', char: 'haru' }); } x.tick(5000); assert.ok((await x.call(b, { op: 'rank', char: 'gen' })).code, '長く待つと範囲が広がって組める');
});
test('ランクマッチ：やめると待ち行列から外れる。返事がない人も外れる', async () => {
  const x = setup(); const a = await join(x, 'A'), b = await join(x, 'B'), c = await join(x, 'C');
  await x.call(a, { op: 'rank', char: 'haru' }); await x.call(a, { op: 'rank_cancel' }); assert.equal((await x.call(b, { op: 'rank', char: 'gen' })).waiting, true);
  x.tick(20000); assert.equal((await x.call(c, { op: 'rank', char: 'riri' })).waiting, true, 'Bは20秒返事がないので外れている');
});
test('ランクマッチの決着でレートが動き、勝った人は上がる。合計は変わらない', async () => {
  const x = setup(); const a = await join(x, 'A'), b = await join(x, 'B'); await x.call(a, { op: 'rank', char: 'haru' }); const { code } = await x.call(b, { op: 'rank', char: 'gen' });
  await playOut(x, code, [a, b]); const v = await x.call(a, { op: 'sync', code, since: 0 }); const ma = await x.call(a, { op: 'me' }), mb = await x.call(b, { op: 'me' });
  assert.equal(ma.rate + mb.rate, 2000); assert.notEqual(ma.rate, 1000); assert.equal(ma.rgames, 1);
  const win = v.state.ranking[0] === v.you ? ma : mb; assert.ok(win.rate > 1000); assert.equal(v.delta.length, 2); assert.equal(v.delta[0] + v.delta[1], 0);
  const r = await x.call(a, { op: 'ranking' }); assert.equal(r.rate.length, 2); assert.ok(r.rate[0].rate >= r.rate[1].rate);
});
test('ふつうの部屋の対戦ではレートは動かない', async () => {
  const x = setup(); const { ts, code } = await room(x, ['A', 'B']); await x.call(ts[0], { op: 'start', code }); await playOut(x, code, ts); assert.equal((await x.call(ts[0], { op: 'me' })).rate, 1000);
});
// ---- データ削除 ----
test('アカウントを削除すると名前と景品が消え、その鍵は使えなくなる', async () => {
  const x = setup(); const a = await join(x, 'たろう'); await x.call(a, { op: 'gacha', n: 1 }); const r = await x.call(a, { op: 'delete' }); assert.equal(r.ok, true);
  await fails(x.call(a, { op: 'me' }), /ログイン/);
});
