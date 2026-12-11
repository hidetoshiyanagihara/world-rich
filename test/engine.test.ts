import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, tollOf, valueOf, takeoverCost, assets, reachOf, buildOptions, stepCost, hitChance } from '../src/engine/engine.ts';
import { TILES, RULES, CHARS } from '../src/engine/data.ts';
import { cpuAction } from '../src/engine/ai.ts';
import type { State, Ev } from '../src/engine/engine.ts';

const game = (n = 2, chars = ['riri', 'riri', 'riri', 'riri']) =>
  createGame({ players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, char: chars[i] as any, cpu: true })), seed: 7 });
const lands = (pred: (t: any) => boolean) => TILES.map((t, i) => ({ t, i })).filter(x => x.t.kind === 'land' && pred(x.t)).map(x => x.i);
const own = (s: State, tile: number, owner: number, level = 0) => { s.lands[tile] = { owner, level }; };
/** 指定マスへ歩かせる */
const walkTo = (s: State, tile: number, steps = 4) => {
  s.players[s.turn].pos = (tile - steps + TILES.length) % TILES.length;
  s.players[s.turn].cards = ['navi', ...s.players[s.turn].cards];
  const a = apply(s, { t: 'card', card: 'navi', value: steps });
  a.state.cardUsed = false;
  return apply(a.state, { t: 'roll', band: 'mid', acc: 0 });
};
const has = (evs: Ev[], e: string) => evs.some(x => x.e === e);

test('盤は32マス・土地16・8色×2・1辺に土地4つ、名所1つ、イベントかミニゲームが2つ', () => {
  assert.equal(TILES.length, 32);
  assert.equal(lands(() => true).length, 16);
  for (let c = 0; c < 8; c++) assert.equal(lands(t => t.color === c).length, 2);
  for (let side = 0; side < 4; side++) {
    const k = TILES.slice(side * 8, side * 8 + 8).map(t => t.kind);
    assert.equal(k.filter(x => x === 'land').length, 4);
    assert.equal(k.filter(x => x === 'event' || x === 'game').length, 2);
    assert.equal(k.filter(x => x === 'spot').length, 1);
    assert.ok(!['land', 'event', 'spot', 'game'].includes(k[0]));
  }
  assert.equal(TILES.filter(t => t.kind === 'game').length, 2);
});
const GM = TILES.map((t, i) => (t.kind === 'game' ? i : -1)).filter(i => i >= 0);
test('ミニゲーム：止まると始まり、カミナリ以外を選ぶたびに賞金が上がる', () => {
  let r = walkTo(game(), GM[0]); assert.equal(r.state.phase, 'mini'); assert.deepEqual(r.state.mini, { step: 0 });
  assert.ok(r.events.some(e => e.e === 'mini'));
  // 当たるまで種を変えて試す（どの雲が外れかはサーバーの乱数で、選んだあとに決まる）
  let ok = 0, ng = 0;
  for (let seed = 1; seed < 400; seed++) { const s = structuredClone(r.state); s.rng = seed; const q = apply(s, { t: 'mini', pick: seed % 3 }); const ev = q.events.find(e => e.e === 'minipick') as any; assert.ok(ev); assert.ok([0, 1, 2].includes(ev.thunder)); if (ev.ok) { ok++; assert.equal(q.state.mini!.step, 1); assert.equal(q.state.phase, 'mini'); assert.notEqual(ev.thunder, seed % 3); } else { ng++; assert.equal(ev.thunder, seed % 3); assert.equal(q.state.phase === 'mini', false); assert.equal(q.state.players[0].cash, r.state.players[0].cash); } }
  assert.ok(Math.abs(ok / (ok + ng) - 2 / 3) < 0.07, String(ok / (ok + ng)));
});
test('ミニゲーム：やめると賞金を受け取り、3回成功で自動的に受け取る', () => {
  let s = walkTo(game(2, ['haru', 'haru']), GM[1]).state; s.mini = { step: 2 }; const c0 = s.players[0].cash;
  const q = apply(s, { t: 'mini', stop: true }); assert.equal(q.state.players[0].cash, c0 + RULES.miniPrize[1]); assert.equal(q.state.turn, 1);
  let found = false;
  for (let seed = 1; seed < 50 && !found; seed++) { const t = structuredClone(s); t.rng = seed; const q2 = apply(t, { t: 'mini', pick: 0 }); if ((q2.events.find(e => e.e === 'minipick') as any).ok) { found = true; assert.equal(q2.state.players[0].cash, c0 + RULES.miniPrize[2]); assert.equal(q2.state.turn, 1); assert.equal(q2.state.mini, null); } }
  assert.ok(found);
  assert.deepEqual(RULES.miniPrize, [12, 30, 60]);
});
test('ミニゲーム：1回も成功していないときにやめると何ももらえない', () => {
  const s = walkTo(game(), GM[0]).state; const c0 = s.players[0].cash; const q = apply(s, { t: 'mini', stop: true }); assert.equal(q.state.players[0].cash, c0); assert.equal(q.state.turn, 1);
  assert.throws(() => apply(q.state, { t: 'mini', pick: 0 }));
});
const SP = TILES.map((t, i) => (t.kind === 'spot' ? i : -1)).filter(i => i >= 0);
test('名所はどの土地よりも安い', () => {
  const cheapest = Math.min(...lands(() => true).map(i => (TILES[i] as any).price));
  for (const i of SP) assert.ok((TILES[i] as any).price < cheapest);
});
test('名所：空いていれば買える。建物は建てられない', () => {
  const s = game(); const r = walkTo(s, SP[0]); assert.equal(r.state.phase, 'build'); assert.deepEqual(buildOptions(r.state), [0]);
  const r2 = apply(r.state, { t: 'build', level: 0 }); assert.equal(r2.state.lands[SP[0]].owner, 0);
  assert.equal(r2.state.players[0].cash, 200 - (TILES[SP[0]] as any).price);
  r2.state.turn = 0; r2.state.phase = 'roll'; const r3 = walkTo(r2.state, SP[0]); assert.equal(r3.state.turn, 1, '自分の名所に止まっても建てる画面は出ない');
});
test('名所：持っている数で通行料が2倍、4倍、8倍になる', () => {
  const s = game(); own(s, SP[0], 1); const t1 = tollOf(s, SP[0], 0);
  own(s, SP[1], 1); assert.equal(tollOf(s, SP[0], 0), t1 * 2);
  own(s, SP[2], 1); assert.equal(tollOf(s, SP[0], 0), t1 * 4);
  own(s, SP[3], 1); assert.equal(tollOf(s, SP[0], 0), t1 * 8);
  own(s, SP[3], 0); assert.equal(tollOf(s, SP[0], 0), t1 * 4, '他の人の名所は数えない');
});
test('名所は買収されない（お金があっても聞かれない）', () => {
  const s = game(); own(s, SP[1], 1); s.players[0].cash = 999; const t = tollOf(s, SP[1], 0); const r = walkTo(s, SP[1]);
  assert.equal(r.state.players[0].cash, 999 - t); assert.equal(r.state.turn, 1); assert.equal(r.state.lands[SP[1]].owner, 1);
});
test('名所はライン独占・トリプル独占に数えない', () => {
  const s = game(); s.round = 5; SP.forEach(i => own(s, i, 0)); own(s, 1, 0); own(s, 2, 0);
  const r = apply(walkTo(s, 6).state, { t: 'build', level: 0 }); assert.notEqual(r.state.phase, 'over');
});
test('初期資金は200万', () => { assert.equal(game().players[0].cash, 200); });
test('STARTを通ると給料が入る', () => {
  const s = game(); const r = walkTo(s, 1, 4);
  assert.ok(has(r.events, 'salary'));
  assert.equal(r.state.players[0].cash, 200 + RULES.salary);
});
test('空き地に止まると買える。代金が減り持ち主になる', () => {
  const r = walkTo(game(), 7); assert.equal(r.state.phase, 'build');
  const c = stepCost(r.state, 0, 7, 0, false);
  const r2 = apply(r.state, { t: 'build', level: 0 });
  assert.equal(r2.state.lands[7].owner, 0);
  assert.equal(r2.state.players[0].cash, 200 - c);
  assert.equal(r2.state.turn, 1);
});
test('買わずに見送れる', () => {
  const r = apply(walkTo(game(), 2).state, { t: 'build', level: -1 });
  assert.equal(r.state.lands[2].owner, null); assert.equal(r.state.turn, 1);
});
test('初めての土地はスカイタワーまで、ランドマークは自分の土地に再び止まったとき', () => {
  const r = walkTo(game(), 2); r.state.players[0].cash = 9999;
  assert.deepEqual(buildOptions(r.state), [0, 1, 2, 3]);
  assert.throws(() => apply(r.state, { t: 'build', level: 4 }));
  const s = game(); s.players[0].cash = 9999; own(s, 2, 0, 1);
  assert.deepEqual(buildOptions(walkTo(s, 2).state), [2, 3, 4]);
});
test('払えない段階は選べない', () => {
  const r = walkTo(game(), 2); r.state.players[0].cash = stepCost(r.state, 0, 2, 1, false);
  assert.deepEqual(buildOptions(r.state), [0, 1]);
});
test('通行料は段階が上がるほど大きく増える', () => {
  const s = game(); let prev = 0; let prevDiff = 0;
  for (let l = 0; l <= 4; l++) { own(s, 2, 1, l); const t = tollOf(s, 2, 0); assert.ok(t - prev > prevDiff, 'Lv' + l); prevDiff = t - prev; prev = t; }
});
test('同じ色を全部持つと通行料2倍', () => {
  const s = game(); const [a, b] = lands(t => t.color === 3); own(s, a, 1, 2); const t1 = tollOf(s, a, 0); own(s, b, 1, 0);
  assert.equal(tollOf(s, a, 0), t1 * 2);
});
test('相手の土地に止まると通行料を払い、相手が受け取る', () => {
  const s = game(); own(s, 7, 1, 1); const t = tollOf(s, 7, 0); const r = walkTo(s, 7);
  assert.equal(r.state.players[0].cash, 200 - t); assert.equal(r.state.players[1].cash, 200 + RULES.seatBonus[1] + t); assert.equal(r.state.phase, 'takeover');
});
test('買収は評価額のRULES.takeover倍（130%）、代金は元の持ち主へ、建物ごと移る', () => {
  const s = game(); own(s, 2, 1, 1); assert.equal(takeoverCost(s, 2), Math.round(valueOf(s, 2) * RULES.takeover)); assert.equal(RULES.takeover, 1.3);
  const r = walkTo(s, 2); const c = takeoverCost(r.state, 2); const before = r.state.players.map(p => p.cash);
  const r2 = apply(r.state, { t: 'takeover', yes: true });
  assert.deepEqual(r2.state.lands[2], { owner: 0, level: 1 });
  assert.equal(r2.state.players[0].cash, before[0] - c); assert.equal(r2.state.players[1].cash, before[1] + c);
});
test('ランドマークの買収は250%', () => { const s = game(); own(s, 2, 1, 4); assert.equal(takeoverCost(s, 2), Math.round(valueOf(s, 2) * 2.5)); });
test('お金が足りなければ買収は聞かれない', () => {
  const s = game(); own(s, 7, 1, 1); s.players[0].cash = tollOf(s, 7, 0) + 1; const r = walkTo(s, 7);
  assert.equal(r.state.turn, 1);
});
test('通行料無効カードを使うと払わず、買収もできない', () => {
  const s = game(); own(s, 7, 1, 1); s.players[0].cards = ['shield']; const r = walkTo(s, 7); assert.equal(r.state.phase, 'toll');
  const r2 = apply(r.state, { t: 'toll', shield: true });
  assert.equal(r2.state.players[0].cash, 200); assert.equal(r2.state.players[0].cards.length, 0); assert.equal(r2.state.turn, 1);
});
test('買収防止中の相手の土地は買収できない', () => {
  const s = game(); own(s, 2, 1, 1); s.players[1].guard = true; assert.equal(walkTo(s, 2).state.turn, 1);
});
test('トリプル独占：3ラウンド目以降は即勝利', () => {
  const s = game(); s.round = 3; s.players[0].cash = 999;
  const l = [...lands(t => t.color === 0), ...lands(t => t.color === 2), ...lands(t => t.color === 4)];
  l.slice(0, 5).forEach(i => own(s, i, 0)); const r = walkTo(s, l[5]); const r2 = apply(r.state, { t: 'build', level: 0 });
  assert.equal(r2.state.phase, 'over'); assert.equal(r2.state.winner, 0); assert.equal(r2.state.reason, 'triple');
});
test('ライン独占：1辺の土地4つで即勝利', () => {
  const s = game(); s.round = 5; const l = lands(() => true).slice(0, 4); l.slice(1).forEach(i => own(s, i, 0));
  const r = apply(walkTo(s, l[0]).state, { t: 'build', level: 0 });
  assert.equal(r.state.reason, 'line'); assert.equal(r.state.winner, 0);
});
test('買収でそろえても独占勝利になる', () => {
  const s = game(); s.round = 5; s.players[0].cash = 999; const l = lands(() => true).slice(0, 4); l.slice(1).forEach(i => own(s, i, 0)); own(s, l[0], 1);
  const r = apply(walkTo(s, l[0]).state, { t: 'takeover', yes: true }); assert.equal(r.state.reason, 'line');
});
test('1〜2ラウンド目にそろえても勝たず、3ラウンド目に入った瞬間に勝つ', () => {
  const s = game(); const l = lands(() => true).slice(0, 4); l.slice(1).forEach(i => own(s, i, 0)); s.round = 2;
  let r = apply(walkTo(s, l[0]).state, { t: 'build', level: 0 });
  assert.notEqual(r.state.phase, 'over'); assert.equal(r.state.turn, 1);
  r.state.players[1].pos = 24; r = walkTo(r.state, 8, 4); // 相手の番を終える
  assert.equal(r.state.phase, 'over'); assert.equal(r.state.round, 3); assert.equal(r.state.winner, 0);
});
test('3ラウンド目までに買収で崩されたら勝利にならない', () => {
  const s = game(); const l = lands(() => true).slice(0, 4); l.forEach(i => own(s, i, 0)); s.round = 2; s.turn = 1;
  const r = apply(walkTo(s, l[0]).state, { t: 'takeover', yes: true });
  assert.equal(r.state.round, 3); assert.notEqual(r.state.phase, 'over');
});
test('リーチ：あと1つで勝てる土地を返し、全員に知らせる', () => {
  const s = game(); s.round = 4; const l = lands(() => true).slice(0, 4); l.slice(2).forEach(i => own(s, i, 0));
  const r = apply(walkTo(s, l[0]).state, { t: 'build', level: 0 });
  assert.deepEqual(reachOf(r.state, 0), [l[1]]); const ev = r.events.find(e => e.e === 'reach') as any; assert.deepEqual(ev.tiles, [l[1]]);
});
test('15ラウンドで終了し資産順に順位が決まる', () => {
  const s = game(); s.round = 15; s.turn = 1; s.players[0].cash = 50; s.players[1].cash = 500; s.players[1].pos = 26;
  const r = walkTo(s, 8, 4);
  assert.equal(r.state.phase, 'over'); assert.equal(r.state.reason, 'time'); assert.equal(r.state.winner, 1); assert.deepEqual(r.state.ranking, [1, 0]);
});
test('資産は現金＋土地と建物の評価額', () => { const s = game(); own(s, 2, 0, 2); assert.equal(assets(s, 0), 200 + valueOf(s, 2)); });
test('足りなければ土地を売って払う', () => {
  const s = game(); own(s, 31, 1, 3); own(s, 6, 0, 3); own(s, 7, 0, 3); own(s, 10, 0, 3); s.players[0].cash = tollOf(s, 31, 0) - 5; const r = walkTo(s, 31);
  assert.ok(has(r.events, 'sell')); assert.equal(r.state.players[0].bankrupt, false); assert.ok(r.state.players[0].cash >= 0);
});
test('全部売っても足りなければ破産し、1人残った人の勝ち', () => {
  const s = game(); own(s, 31, 1, 4); s.players[0].cash = 3; const r = walkTo(s, 31);
  assert.ok(has(r.events, 'bankrupt')); assert.equal(r.state.reason, 'last'); assert.equal(r.state.winner, 1); assert.equal(r.state.players[1].cash, 200 + RULES.seatBonus[1] + 3);
});
test('3人以上なら破産者を抜いて続き、土地は空き地に戻る', () => {
  const s = game(3); own(s, 31, 1, 4); own(s, 2, 0, 0); s.players[0].cash = 3; const r = walkTo(s, 31);
  assert.notEqual(r.state.phase, 'over'); assert.equal(r.state.lands[2].owner, null); assert.equal(r.state.turn, 1);
  r.state.turn = 2; r.state.phase = 'roll'; const r2 = walkTo(r.state, 8); assert.equal(r2.state.turn, 1); assert.equal(r2.state.round, 2);
});
test('キャラ能力：建設費・イベント収入・通行料', () => {
  const s = game(2, ['haru', 'gen']); const g = game(2);
  assert.ok(stepCost(s, 0, 2, 2, false) < stepCost(g, 0, 2, 2, false));
  assert.equal(stepCost(s, 0, 2, 0, false), stepCost(g, 0, 2, 0, false), '土地代は割引しない');
  own(s, 6, 0, 3); own(g, 6, 0, 3); assert.ok(tollOf(s, 6, 1) < tollOf(g, 6, 1));
  assert.equal(Object.keys(CHARS).length, 6);
});
test('手札は2枚まで・1ターン1枚まで', () => {
  const s = game(); s.players[0].cards = ['boost', 'guard']; const r = apply(s, { t: 'card', card: 'boost' });
  assert.equal(r.state.players[0].boost, true); assert.throws(() => apply(r.state, { t: 'card', card: 'guard' }));
  const s2 = game(); s2.players[0].cards = ['boost', 'guard']; s2.players[0].pos = 26;
  const r2 = apply(s2, { t: 'roll', band: 'mid', acc: 1 }); assert.ok(r2.state.players[0].cards.length <= 2);
});
test('通行料1.5倍カードは次の自分の番まで効く', () => {
  const s = game(); own(s, 2, 0, 3); const t = tollOf(s, 2, 1); s.players[0].boost = true; assert.equal(tollOf(s, 2, 1), Math.round(t * 1.5));
  s.turn = 1; const r = walkTo(s, 8); assert.equal(r.state.turn, 0); assert.equal(r.state.players[0].boost, false);
});
test('建設割引カードで安く建つ', () => {
  const s = game(); s.players[0].cards = ['discount']; const r = walkTo(s, 7);
  const full = stepCost(r.state, 0, 7, 3, false), cut = stepCost(r.state, 0, 7, 3, true); assert.ok(cut < full);
  const r2 = apply(r.state, { t: 'build', level: 3, discount: true }); assert.equal(r2.state.players[0].cash, 200 - cut); assert.equal(r2.state.players[0].cards.length, 0);
});
test('ゲージ：中央ほど狙いが当たり、表示確率と実際の確率が一致する', () => {
  assert.ok(hitChance('big', 1) > hitChance('big', .5)); assert.ok(hitChance('big', .5) > hitChance('big', 0));
  let hit = 0; const N = 6000;
  for (let i = 0; i < N; i++) { const s = createGame({ players: [{ name: 'a', char: 'haru', cpu: true }, { name: 'b', char: 'haru', cpu: true }], seed: i * 7919 + 1 });
    const d = apply(s, { t: 'roll', band: 'big', acc: 1 }).events.find(e => e.e === 'dice') as any; if (d.d1 + d.d2 >= 9) hit++; }
  assert.ok(Math.abs(hit / N - hitChance('big', 1)) < .03, `${hit / N} vs ${hitChance('big', 1)}`);
});
test('スカイポート：次の番に好きなマスへ飛べる', () => {
  let r = walkTo(game(), 8); assert.equal(r.state.players[0].fly, true);
  r.state.turn = 0; r.state.phase = 'roll'; r = apply(r.state, { t: 'fly', to: 11 }); assert.equal(r.state.players[0].pos, 11); assert.equal(r.state.players[0].fly, false);
});
test('温泉：次の番は1回休み', () => {
  const s = game(); const r = walkTo(s, 24); assert.equal(r.state.players[0].rest, true);
  r.state.turn = 1; r.state.players[1].pos = 2; const r2 = walkTo(r.state, 8); assert.ok(has(r2.events, 'rest')); assert.equal(r2.state.turn, 1);
});
test('フェス：選んだ土地の通行料が2倍', () => {
  const s = game(); own(s, 2, 0, 2); const t = tollOf(s, 2, 1); const r = walkTo(s, 16); assert.equal(r.state.phase, 'festival');
  const r2 = apply(r.state, { t: 'festival', tile: 2 }); assert.equal(tollOf(r2.state, 2, 1), t * 2);
});
test('apply は元の状態を書き換えない', () => { const s = game(); const j = JSON.stringify(s); apply(s, { t: 'roll', band: 'mid', acc: .5 }); assert.equal(JSON.stringify(s), j); });
test('同じ種なら同じ結果になる', () => {
  const play = () => { let s = game(4); let n = 0; while (s.phase !== 'over' && n++ < 2000) s = apply(s, cpuAction(s)).state; return JSON.stringify(s); };
  assert.equal(play(), play());
});
test('CPU同士60試合：必ず終わり、お金が負や小数にならない', () => {
  for (let g = 0; g < 60; g++) {
    let s = createGame({ players: Array.from({ length: 2 + g % 3 }, (_, i) => ({ name: '' + i, char: (['haru', 'riri', 'gen'] as const)[(g + i) % 3], cpu: true })), seed: g * 31 + 5 }); let n = 0;
    while (s.phase !== 'over') { s = apply(s, cpuAction(s)).state; assert.ok(n++ < 3000, '終わらない'); for (const p of s.players) { assert.ok(p.cash >= 0 && Number.isInteger(p.cash)); assert.ok(p.cards.length <= 2); } }
    assert.ok(s.winner !== null); assert.equal(s.ranking.length, s.players.length); assert.ok(s.round <= 15);
  }
});

test('ソラは給料が多い', () => { const s = game(2, ['sora', 'riri']); const r = walkTo(s, 1, 4); assert.equal(r.state.players[0].cash, 200 + Math.round(RULES.salary * CHARS.sora.salary)); assert.ok(CHARS.sora.salary > 1); });
test('コトは買収費が安い', () => { const s = game(2, ['koto', 'riri']); own(s, 7, 1, 2); assert.ok(takeoverCost(s, 7, 0) < takeoverCost(s, 7, 1)); s.players[0].cash = 900; const r = walkTo(s, 7); const c = takeoverCost(r.state, 7, 0), b = r.state.players[0].cash; assert.equal(apply(r.state, { t: 'takeover', yes: true }).state.players[0].cash, b - c); });
test('モグは狙いが当たりやすく、表示確率どおりに出る', () => {
  assert.ok(hitChance('big', 1, 'mogu') > hitChance('big', 1, 'haru')); let hit = 0; const N = 6000;
  for (let i = 0; i < N; i++) { const s = createGame({ players: [{ name: 'a', char: 'mogu' as any, cpu: true }, { name: 'b', char: 'haru', cpu: true }], seed: i * 7919 + 1 }); const d = apply(s, { t: 'roll', band: 'big', acc: 0.6 }).events.find(e => e.e === 'dice') as any; if (d.d1 + d.d2 >= 9) hit++; }
  assert.ok(Math.abs(hit / N - hitChance('big', 0.6, 'mogu')) < .03);
});
