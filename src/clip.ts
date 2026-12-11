// 名場面の自動動画。試合の記録から一番盛り上がった番を選び、縦長15秒前後の動画にする。
import type { World } from './gfx/world.ts';
import { OWNER, local } from './gfx/models.ts';
import { TILES, CARDS, OWNABLE, RULES } from './engine/data.ts';
import type { CardId, CharId } from './engine/data.ts';
import type { Ev, State } from './engine/engine.ts';
import { assets } from './engine/engine.ts';
import { portrait } from './portrait.ts';
import { diceFx, landFx, stepFx, turnFx, winFx } from './fx.ts';
import type { Equip } from './look.ts';
import { clock, wait } from './clock.ts';
import { sfx, music, audioStream } from './audio.ts';

export interface Tape { before: State; events: Ev[] }
export interface Moment { start: number; end: number; key: Ev; actor: number; score: number; headline: string; kind: string }
const city = (i: number) => TILES[i].name;
const actorOf = (e: Ev) => (e.e === 'over' ? e.winner : e.e === 'bankrupt' ? e.by : e.p) as number;

/** 盛り上がりの点数が一番高い出来事を選ぶ */
export function pickMoment(tape: Tape[], final: State, names: string[], me: number): Moment | null {
  let best: Moment | null = null;
  tape.forEach((t, k) => {
    for (const e of t.events) {
      let sc = 0, kind = '', hl = '';
      if (e.e === 'over' && (e.reason === 'line' || e.reason === 'triple')) { sc = 200; kind = 'mono'; hl = `${names[e.winner]}、${e.reason === 'line' ? 'ライン独占' : 'トリプル独占'}で勝利！`; }
      else if (e.e === 'takeover') { const blocked = t.before.reach[e.from]?.includes(e.tile); sc = Math.min(110, 70 + e.cost / 5) + (blocked ? 40 : 0) + (t.events.some(x => x.e === 'group') ? 20 : 0); kind = 'take'; hl = blocked ? `${names[e.p]}、${names[e.from]}のリーチを買収で阻止！` : `${names[e.p]}が${names[e.from]}の${city(e.tile)}を${e.cost}万で買収！`; }
      else if (e.e === 'bankrupt') { const toll = t.events.find(x => x.e === 'toll'); sc = 125; kind = 'bust'; hl = `${names[e.p]}、破産…${toll ? `（${names[e.by]}の${city(toll.tile)}で通行料${toll.due}万）` : ''}`; }
      else if (e.e === 'build' && e.level === 4) { sc = 55; kind = 'land'; hl = `${names[e.p]}が${city(e.tile)}にランドマーク！`; }
      else if (e.e === 'toll' && e.amount >= 60) { sc = Math.min(100, 30 + e.amount / 3); kind = 'toll'; hl = `${names[e.p]}、通行料${e.amount}万の大出費！`; }
      else if (e.e === 'reach') { sc = 35; kind = 'reach'; hl = `${names[e.p]}がリーチ！`; }
      else if (e.e === 'build' && e.level === 3 && e.from < 0) { sc = 28; kind = 'land'; hl = `${names[e.p]}が${city(e.tile)}にスカイタワー！`; }
      if (!sc) continue; const actor = actorOf(e); if (actor === me || e.p === me || e.from === me) sc += 12;
      if (!best || sc >= best.score) {
        // 同じ人の番の始まり（サイコロか気球）までさかのぼる
        const turn = t.before.turn; let start = k;
        for (let j = k; j >= 0 && tape[j].before.turn === turn && (j === k || !tape[j].events.some(x => x.e === 'turn' || x.e === 'rest')); j--) { start = j; if (tape[j].events.some(x => x.e === 'dice' || x.e === 'fly')) break; }
        // 振る前に使ったカードも入れる
        while (start > 0 && tape[start - 1].before.turn === turn && tape[start - 1].events.length && tape[start - 1].events.every(x => x.e === 'card')) start--;
        best = { start, end: k, key: e, actor, score: sc, headline: hl, kind };
      }
    }
  });
  if (!best && final.winner !== null) { const k = tape.length - 1; if (k >= 0) { let start = k; while (start > 0 && tape[start].before.turn === tape[k].before.turn && !tape[start].events.some(x => x.e === 'dice')) start--; best = { start, end: k, key: { e: 'over', winner: final.winner }, actor: final.winner, score: 1, headline: `${names[final.winner]}の勝ち！`, kind: 'win' }; } }
  return best;
}

// ---- 画面に重ねる絵（動画にも映る） ----
const W0 = 720, H0 = 1280, T = '"Dela Gothic One","Hiragino Sans","Noto Sans CJK JP",sans-serif', B = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Noto Sans CJK JP",sans-serif';
type Ov = { k: 'cap' | 'cut' | 'intro' | 'outro'; t0: number; d: number; [x: string]: any };
function txt(x: CanvasRenderingContext2D, s: string, X: number, Y: number, size: number, fill: string, stroke = '', sw = 0, font = T, align: CanvasTextAlign = 'center', maxW = 0) {
  x.font = `${font === T ? 400 : 800} ${size}px ${font}`; x.textAlign = align; x.textBaseline = 'middle'; x.lineJoin = 'round';
  if (maxW) while (x.measureText(s).width > maxW && size > 14) { size -= 2; x.font = `${font === T ? 400 : 800} ${size}px ${font}`; }
  if (sw) { x.lineWidth = sw; x.strokeStyle = stroke; x.strokeText(s, X, Y); } x.fillStyle = fill; x.fillText(s, X, Y);
}
function rr(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) { x.beginPath(); x.roundRect(X, Y, w, h, r); }
/** 1行を指定の幅で折り返す */
function wrap(x: CanvasRenderingContext2D, s: string, w: number, size: number, font = B) { x.font = `800 ${size}px ${font}`; const out: string[] = []; let cur = ''; for (const ch of s) { if (x.measureText(cur + ch).width > w && cur) { out.push(cur); cur = ''; } cur += ch; } if (cur) out.push(cur); return out; }
const easeOut = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export interface ClipCtx { W: World; tape: Tape[]; final: State; moment: Moment; names: string[]; looks: Equip[]; theme?: string; me: number; site: string; abort: () => boolean }
export const canFilm = () => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
/** 動画を作る。out は録画用の画面（そのまま見せてもよい） */
export async function film(c: ClipCtx, out: HTMLCanvasElement, onTick: (sec: number) => void): Promise<Blob | null> {
  const { W, final, moment: m, names, looks } = c, start = c.tape[m.start].before, chars = final.players.map(p => p.char as CharId);
  const x = out.getContext('2d')!; out.width = W0; out.height = H0;
  // 顔の絵を先に読みこむ
  const img: Record<string, HTMLImageElement> = {}; await Promise.all(final.players.flatMap((p, i) => (['normal', 'happy', 'fierce', 'sad'] as const).map(md => new Promise<void>(ok => { const im = new Image(); im.onload = im.onerror = () => ok(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(portrait(p.char, md, looks[i]).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')); img[i + md] = im; }))));
  try { await (document as any).fonts?.load?.(`400 40px "Dela Gothic One"`, '買収リーチ破産独占名場面'); } catch { /* 文字は代わりの書体で出る */ }
  // 盤面を、その番の始まりの状態にする
  W.reset(chars, looks); W.setTheme(c.theme); W.mark([], '', 'reach'); W.mark([], '', 'fest'); W.mark([], '', 'pick');
  for (const i of OWNABLE) { const l = start.lands[i]; W.setTile(i, l.owner, l.level); }
  start.players.forEach((p, i) => { if (p.bankrupt) { W.pawns[i].out = true; W.pawns[i].root.show = false; } else W.syncPawn(i, p.pos); });
  const reachTiles = start.reach.flatMap((r, i) => r.map(t => ({ t, i }))); if (reachTiles.length) W.mark(reachTiles.map(r => r.t), OWNER[reachTiles[0].i], 'reach'); if (start.festival !== null) W.mark([start.festival], '#ff8ad0', 'fest');
  W.panelH = 92; W.orbit = false; W.userYaw = 0; W.userZoom = 1; W.overview(1.05); W.cur = { ...W.want, target: [...W.want.target] as any }; W.want.yaw += 0.25; W.ease = 0.9; clock.speed = 1;
  const actor = m.actor; let round = start.round, live = actor, ovs: Ov[] = [];
  const add = (o: Omit<Ov, 't0'>) => { const v = { ...o, t0: clock.now } as Ov; ovs.push(v); return wait(o.d); };
  const cap = (s: string, d = 1.1, big = false) => add({ k: 'cap', d, s, big });
  const cut = (kind: string, p: number, title: string, sub: string, mood: string, d = 1.9) => add({ k: 'cut', d, kind, p, title, sub, mood });

  const draw = () => {
    const t = clock.now; x.drawImage(W.r.cv, 0, 0, W0, H0);
    // 上：ロゴとラウンド
    const g = x.createLinearGradient(0, 0, 0, 190); g.addColorStop(0, 'rgba(14,24,58,.55)'); g.addColorStop(1, 'rgba(14,24,58,0)'); x.fillStyle = g; x.fillRect(0, 0, W0, 190);
    txt(x, 'WORLD', 40, 62, 42, '#ffffff', '#1d2b53', 12, T, 'left'); txt(x, 'RICH', 214, 62, 42, '#ffc93c', '#1d2b53', 12, T, 'left');
    rr(x, 516, 36, 170, 54, 27); x.fillStyle = '#1d2b53'; x.fill(); txt(x, `${round} / ${RULES.maxRounds} R`, 601, 64, 28, '#ffffff', '', 0, B);
    // 下：参加者
    const n = final.players.length, cw = Math.min(170, (W0 - 40) / n), x0 = (W0 - cw * n) / 2;
    const g2 = x.createLinearGradient(0, H0 - 260, 0, H0); g2.addColorStop(0, 'rgba(14,24,58,0)'); g2.addColorStop(1, 'rgba(14,24,58,.6)'); x.fillStyle = g2; x.fillRect(0, H0 - 260, W0, 260);
    if (!ovs.some(o => o.k === 'outro')) final.players.forEach((p, i) => { const cx = x0 + cw * i + cw / 2, on = i === live, y = H0 - 150 - (on ? 10 : 0); x.save(); x.globalAlpha = W.pawns[i]?.out ? 0.45 : 1; x.beginPath(); x.arc(cx, y, 58, 0, 7); x.fillStyle = '#fffdf8'; x.fill(); x.lineWidth = on ? 10 : 6; x.strokeStyle = OWNER[i]; x.stroke(); x.save(); x.beginPath(); x.arc(cx, y, 54, 0, 7); x.clip(); const im = img[i + 'normal']; if (im?.width) x.drawImage(im, cx - 58, y - 46, 116, 120); x.restore(); txt(x, names[i], cx, y + 84, 26, '#ffffff', '#1d2b53', 8, B, 'center', cw - 8); x.restore(); });
    // 重ねる演出
    ovs = ovs.filter(o => t - o.t0 < o.d);
    for (const o of ovs) {
      const k = (t - o.t0) / o.d, a = Math.min(1, (t - o.t0) / 0.15, (o.d - (t - o.t0)) / 0.2);
      if (o.k === 'cap') { x.save(); x.globalAlpha = Math.max(0, a); const y = 250 - easeOut((t - o.t0) / 0.25) * 20; if (o.big) txt(x, o.s, W0 / 2, y, 86, '#ffffff', '#1d2b53', 18); else { const lines = wrap(x, o.s, 560, 34); const h = lines.length * 46 + 34; rr(x, 60, y - h / 2, 600, h, 28); x.fillStyle = 'rgba(29,43,83,.9)'; x.fill(); lines.forEach((l, j) => txt(x, l, W0 / 2, y - (lines.length - 1) * 23 + j * 46, 34, '#ffffff', '', 0, B)); } x.restore(); }
      if (o.k === 'cut') {
        x.save(); x.fillStyle = `rgba(12,18,44,${0.45 * Math.max(0, a)})`; x.fillRect(0, 0, W0, H0); x.translate(W0 / 2, H0 / 2 - 60); x.rotate(-0.12); const sy = easeOut((t - o.t0) / 0.25), h = 380 * sy;
        const cols: Record<string, [string, string]> = { take: ['#ff5a3c', '#c01f1f'], reach: ['#ffb300', '#e26a00'], bust: ['#59627c', '#272d42'], mono: ['#ffd23d', '#ff9d1c'] }; const [c1, c2] = cols[o.kind] ?? cols.take; const gb = x.createLinearGradient(0, -h / 2, 0, h / 2); gb.addColorStop(0, c1); gb.addColorStop(1, c2);
        x.fillStyle = '#fff'; x.fillRect(-W0, -h / 2 - 12, W0 * 2, h + 24); x.fillStyle = gb; x.fillRect(-W0, -h / 2, W0 * 2, h);
        x.save(); x.beginPath(); x.rect(-W0, -h / 2, W0 * 2, h); x.clip(); x.globalAlpha = 0.16; x.fillStyle = '#fff'; const off = (t * 520) % 130; for (let i = -12; i < 12; i++) x.fillRect(i * 130 - off, -h / 2, 8, h); x.globalAlpha = 1;
        const im = img[o.p + o.mood]; const px = -380 + (1 - easeOut((t - o.t0) / 0.4)) * -400; if (im?.width) x.drawImage(im, px, -h / 2 + 10, 360, 372); x.restore();
        const tx = 20 + (1 - easeOut((t - o.t0 - 0.1) / 0.35)) * 400; txt(x, o.title, tx, -60, 84, '#ffffff', 'rgba(0,0,0,.55)', 18, T, 'left', 290);
        wrap(x, o.sub, 270, 28).slice(0, 3).forEach((l, j) => txt(x, l, tx, 36 + j * 40, 28, '#ffffff', 'rgba(0,0,0,.45)', 8, B, 'left'));
        x.restore();
      }
      if (o.k === 'intro') { x.save(); x.globalAlpha = Math.max(0, a); const y = 430; rr(x, 50, y - 40, 620, 250, 34); x.fillStyle = 'rgba(255,253,248,.96)'; x.fill(); x.lineWidth = 8; x.strokeStyle = '#1d2b53'; x.stroke(); rr(x, 250, y - 70, 220, 64, 32); x.fillStyle = '#f2452f'; x.fill(); txt(x, '名場面', W0 / 2, y - 38, 38, '#ffffff'); let fs = 52, lines = wrap(x, o.s, 560, fs); while (fs > 30 && (lines.length > 3 || (lines.length > 1 && [...lines[lines.length - 1]].length < 4))) { fs -= 2; lines = wrap(x, o.s, 560, fs); } lines.slice(0, 3).forEach((l, j) => txt(x, l, W0 / 2, y + 85 + (j - (lines.length - 1) / 2) * fs * 1.3, fs, '#1d2b53', '', 0, B)); x.restore(); }
      if (o.k === 'outro') {
        x.save(); x.globalAlpha = Math.min(1, (t - o.t0) / 0.3); x.fillStyle = 'rgba(14,22,52,.72)'; x.fillRect(0, 0, W0, H0); const w = final.winner!;
        txt(x, final.reason === 'line' || final.reason === 'triple' ? (final.reason === 'line' ? 'ライン独占！' : 'トリプル独占！') : '優勝', W0 / 2, 200, 76, '#ffc93c', '#1d2b53', 16);
        const s = 1 + Math.sin(t * 5) * 0.03, im = img[w + 'happy']; if (im?.width) x.drawImage(im, W0 / 2 - 150 * s, 250, 300 * s, 310 * s); txt(x, names[w], W0 / 2, 600, 56, '#ffffff', '#1d2b53', 14, B, 'center', 600);
        final.ranking.forEach((p, j) => { const y = 690 + j * 82; rr(x, 90, y, 540, 66, 20); x.fillStyle = '#fffdf8'; x.fill(); x.fillStyle = OWNER[p]; x.fillRect(90, y, 14, 66); txt(x, `${j + 1}位`, 150, y + 34, 32, '#1d2b53', '', 0, T); txt(x, names[p], 200, y + 34, 30, '#1d2b53', '', 0, B, 'left', 250); txt(x, final.players[p].bankrupt ? '破産' : `${assets(final, p)}万`, 610, y + 34, 30, '#1d2b53', '', 0, B, 'right'); });
        txt(x, '友達と遊べる3Dすごろく', W0 / 2, H0 - 150, 34, '#ffffff', '#1d2b53', 8, B); txt(x, c.site, W0 / 2, H0 - 88, 26, '#cfe0ff', '', 0, B, 'center', 640); x.restore();
      }
    }
  };
  // 録画の準備
  const types = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t)) ?? ''; const vs = out.captureStream(30), as = audioStream();
  const rec = new MediaRecorder(new MediaStream([...vs.getVideoTracks(), ...(as ? as.getAudioTracks() : [])]), { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); }; const stopped = new Promise<void>(r => (rec.onstop = () => r()));
  const oldFrame = W.onFrame, t0 = clock.now; W.onFrame = () => { draw(); onTick(clock.now - t0); }; draw(); rec.start(250); music(true);
  try {
    // 1. 始まり
    turnFx(W, c.theme); add({ k: 'intro', d: 2.2, s: m.headline }); await wait(2.4); W.ease = 3.2; W.overview(); if (c.abort()) throw 0;
    // 2. その番を再生
    for (let k = m.start; k <= m.end; k++) for (const e of c.tape[k].events) {
      if (c.abort()) throw 0; const i = e.p as number, cos = (q: number) => looks[q]?.['cos:' + chars[q]];
      switch (e.e) {
        case 'turn': case 'rest': continue; case 'round': round = e.round; continue;
        case 'card': live = i; sfx.card(); W.sparkle(i, '#8fd0ff'); await cap(`${names[i]}が「${CARDS[e.card as CardId]?.name ?? 'カード'}」`, 1); break;
        case 'dice': live = i; diceFx(W, looks[i]?.dice); await W.roll(e.d1, e.d2, looks[i]?.dice); cap(`${e.total}${e.hit ? '！' : ''}`, 1, true); await wait(0.3); break;
        case 'move': W.hideDice(); await W.walk(i, e.path, () => stepFx(W, i, cos(i))); break;
        case 'fly': await W.fly(i, e.to); break;
        case 'salary': sfx.gain(); W.mood(i, 'happy', 1); await cap(`給料 +${e.amount}万`, 0.8); break;
        case 'gain': sfx.gain(); W.mood(i, 'happy'); await cap(`${e.why} +${e.amount}万`, 0.9); break;
        case 'lose': if (e.amount) { sfx.lose(); W.mood(i, 'sad'); await cap(`${names[i]} −${e.amount}万`, 0.7); } break;
        case 'draw': sfx.card(); W.sparkle(i); await cap('カードを手に入れた', 0.7); break;
        case 'event': sfx.card(); await cap(`${e.name}：${e.desc}`, 1.5); break;
        case 'build': await W.build(e.tile, i, e.from, e.level); W.mood(i, 'happy'); if (e.level === 4) await landFx(W, looks[i]?.land, e.tile, true); break;
        case 'group': sfx.done(); await cap('同じ色がそろった！ 通行料2倍', 1.1); break;
        case 'toll': W.mood(i, 'sad'); W.mood(e.to, 'happy'); cap(`通行料 ${e.amount}万`, 1.3, e.amount >= 60); if (e.amount >= 60) W.rumble(0.35); if (W.tiles[e.tile].level === 4) landFx(W, looks[e.to]?.land, e.tile, false); await W.coins(i, e.to); break;
        case 'shield': W.sparkle(i, '#4db8f0'); await cap('バリアで通行料なし！', 1); break;
        case 'sell': await W.collapse(e.tile); await cap(`${city(e.tile)}を売却`, 0.7); break;
        case 'takeover': sfx.cut(); await cut('take', i, '買収！', `${names[i]}が${names[e.from]}の${city(e.tile)}を${e.cost}万で奪った`, 'fierce'); W.mood(i, 'happy', 3); W.mood(e.from, 'sad', 3); await W.capture(e.tile, i); if (W.tiles[e.tile].level === 4) await landFx(W, looks[i]?.land, e.tile, true); break;
        case 'bankrupt': sfx.bust(); await cut('bust', i, '破産…', `${names[i]}はゲームオーバー`, 'sad', 2); await Promise.all(OWNABLE.filter(t => W.tiles[t].owner === i).map(t => W.collapse(t))); await W.leave(i); break;
        case 'reach': sfx.alarm(); W.mark(e.tiles, OWNER[i], 'reach'); W.overview(); await cut('reach', i, 'リーチ！', `${names[i]}は${e.tiles.slice(0, 2).map(city).join('か')}を取れば勝ち`, 'happy', 1.8); break;
        case 'festival': W.mark([e.tile], '#ff8ad0', 'fest'); W.confetti(local(e.tile, 0, 0, 0.6), 40); sfx.done(); await cap(`${city(e.tile)}でフェス！`, 1); break;
        case 'sky': await cap('次の番は気球で好きなマスへ', 0.9); break;
        case 'onsen': await cap('温泉でひと休み', 0.8); break;
        case 'nomoney': await cap('お金が足りない…', 0.8); break;
        case 'over': if (e.reason === 'line' || e.reason === 'triple') { W.confetti([0, 3, 0], 120); sfx.win(); await cut('mono', e.winner, e.reason === 'line' ? 'ライン独占' : 'トリプル独占', `${names[e.winner]}の勝ち！`, 'happy', 2.2); } break;
      }
    }
    await wait(0.6); if (c.abort()) throw 0;
    // 3. 結果
    const w = final.winner!; live = w; W.mood(w, 'happy', 99); W.overview(); sfx.win(); for (let k = 0; k < 2; k++) W.confetti([0, 3, 0], 70); winFx(W, c.theme); await add({ k: 'outro', d: 3.4 }); if (c.abort()) throw 0;
  } catch (e) { if (e !== 0) console.error(e); } finally { music(false); W.onFrame = oldFrame; }
  rec.stop(); await stopped; vs.getTracks().forEach(t => t.stop());
  if (c.abort() || !chunks.length) return null;
  return new Blob(chunks, { type: (mime || chunks[0].type || 'video/webm').split(';')[0] });
}
export const clipExt = (b: Blob) => (b.type.includes('mp4') ? 'mp4' : 'webm');
