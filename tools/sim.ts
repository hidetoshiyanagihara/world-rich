import { createGame, apply } from '../src/engine/engine.ts';
import { cpuAction } from '../src/engine/ai.ts';
import type { CharId } from '../src/engine/data.ts';
import { RULES, SPOTS } from '../src/engine/data.ts';
Object.assign(RULES, JSON.parse(process.env.R || '{}'));
const N = +(process.argv[2] ?? 1200); const C: CharId[] = ['haru', 'riri', 'gen', 'sora', 'koto', 'mogu'];
let hs = 12345; const rnd = () => ((hs = (Math.imul(hs, 1103515245) + 12345) >>> 0) / 4294967296);
for (const n of [2, 3, 4]) {
  const reason: any = {}, win: any = {}, play: any = {}, seat = Array(n).fill(0); let sp4 = 0, spPay = 0, spMax = 0, spBought = 0, rounds = 0, tk = 0, tkGames = 0, bk = 0, lm = 0, turns = 0, early = 99, maxlv3 = 0, flips = 0;
  for (let g = 0; g < N; g++) {
    const chars = Array.from({ length: n }, () => C[Math.floor(rnd() * 6)]);
    let s = createGame({ players: chars.map((char, i) => ({ name: '' + i, char, cpu: true })), seed: (rnd() * 2 ** 31) | 0 }); let t0 = 0;
    while (s.phase !== 'over') { const r = apply(s, cpuAction(s)); s = r.state; for (const e of r.events) { if (e.e === 'takeover') { tk++; t0++; } if (e.e === 'toll' && SPOTS.includes(e.tile)) { spPay += e.amount; spMax = Math.max(spMax, e.amount); } if (e.e === 'build' && SPOTS.includes(e.tile)) spBought++; if (e.e === 'bankrupt') bk++; if (e.e === 'turn') turns++; if (e.e === 'build') { if (e.level === 4) lm++; if (e.level === 3) maxlv3++; } } }
    if (t0) tkGames++; if (s.players.some((_, i) => SPOTS.every(t => s.lands[t].owner === i))) sp4++; rounds += s.round; reason[s.reason!] = (reason[s.reason!] ?? 0) + 1; seat[s.winner!]++;
    if (s.reason === 'line' || s.reason === 'triple') early = Math.min(early, s.round);
    chars.forEach((c, i) => { play[c] = (play[c] ?? 0) + 1; if (i === s.winner) win[c] = (win[c] ?? 0) + 1; });
  }
  const pc = (x: number) => (100 * x / N).toFixed(1) + '%';
  console.log(`${n}人 ${N}試合: 平均${(rounds / N).toFixed(2)}R 手番${(turns / N).toFixed(0)} | 独占${pc((reason.line ?? 0) + (reason.triple ?? 0))}(line ${pc(reason.line ?? 0)}) 破産決着${pc(reason.last ?? 0)} 時間${pc(reason.time ?? 0)} | 買収${(tk / N).toFixed(2)}/試合 (1回以上 ${pc(tkGames)}) 破産${(bk / N).toFixed(2)} タワー${(maxlv3 / N).toFixed(2)} LM${(lm / N).toFixed(2)} | 最速独占R${early}`);
  console.log(`   名所 購入${(spBought / N).toFixed(1)}/試合 通行料計${(spPay / N).toFixed(0)}万/試合 最大${spMax}万 4つ独り占め${pc(sp4)}`);
  console.log(`   キャラ ${C.map(c => c + ' ' + (100 * win[c] / play[c]).toFixed(1)).join(' / ')}  席 ${seat.map(x => pc(x)).join(' ')}`);
}
