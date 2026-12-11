import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply } from '../src/engine/engine.ts';
import { cpuAction } from '../src/engine/ai.ts';
import { pickMoment } from '../src/clip.ts';
import type { Tape } from '../src/clip.ts';
const names = ['A', 'B', 'C', 'D'];
function record(seed: number, n = 3) { let s = createGame({ players: names.slice(0, n).map((name, i) => ({ name, char: (['haru', 'gen', 'koto', 'mogu'] as const)[i], cpu: true })), seed }); const tape: Tape[] = []; while (s.phase !== 'over') { const r = apply(s, cpuAction(s)); tape.push({ before: s, events: r.events }); s = r.state; } return { tape, s }; }
test('どの試合でも名場面が1つ選ばれ、その番の最初（サイコロか気球）から始まる', () => {
  for (let g = 0; g < 40; g++) { const { tape, s } = record(g * 13 + 1, 2 + g % 3); const m = pickMoment(tape, s, names, 0)!; assert.ok(m, '選ばれない'); assert.ok(m.start <= m.end); assert.ok(tape[m.end].events.includes(m.key)); const who = tape[m.end].before.turn; for (let k = m.start; k <= m.end; k++) assert.equal(tape[k].before.turn, who, '別の人の番が混ざる'); const first = tape.slice(m.start, m.end + 1).findIndex(t => t.events.some(e => (e.e === 'dice' || e.e === 'fly') && e.p === who)); assert.ok(first >= 0, 'サイコロがない'); assert.ok(tape.slice(m.start, m.start + first).every(t => t.events.every(e => e.e === 'card')), '番の最初から始まらない'); assert.ok(m.headline.length > 4); }
});
test('独占で勝った試合は、その勝利の場面が選ばれる', () => { let found = 0; for (let g = 0; g < 300 && found < 3; g++) { const { tape, s } = record(g * 7 + 3); if (s.reason !== 'line' && s.reason !== 'triple') continue; found++; assert.equal(pickMoment(tape, s, names, 0)!.kind, 'mono'); } assert.ok(found > 0); });
test('買収は、ふつうの建設より優先される', () => {
  let s = createGame({ players: [{ name: 'A', char: 'haru', cpu: true }, { name: 'B', char: 'gen', cpu: true }], seed: 9 }); s.lands[7] = { owner: 1, level: 2 }; s.players[0].cash = 999; s.players[0].pos = 3; s.players[0].cards = ['navi'];
  const tape: Tape[] = []; const step = (a: any) => { const r = apply(s, a); tape.push({ before: s, events: r.events }); s = r.state; };
  step({ t: 'card', card: 'navi', value: 4 }); step({ t: 'roll', band: 'mid', acc: 0 }); step({ t: 'takeover', yes: true }); step({ t: 'roll', band: 'mid', acc: 0 });
  if (s.phase === 'build') step({ t: 'build', level: 1 });
  const m = pickMoment(tape, s, ['A', 'B'], 0)!; assert.equal(m.kind, 'take'); assert.equal(m.start, 0, 'カードを使ったところから始まる'); assert.match(m.headline, /ムンバイ/);
});
test('破産した番は、通行料ではなく破産として選ばれる', () => { let n = 0; for (let g = 0; g < 120 && n < 4; g++) { const { tape, s } = record(g * 5 + 2); const m = pickMoment(tape, s, names, 0)!; if (tape[m.end].events.some(e => e.e === 'bankrupt')) { n++; assert.ok(m.kind === 'bust' || m.kind === 'mono', m.headline); } } assert.ok(n > 0); });
