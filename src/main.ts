import { World } from './gfx/world.ts';
import { OWNER, GROUP, SPOT_C, local } from './gfx/models.ts';
import { TILES, RULES, CHARS, CARDS, EVENTS, LEVELS, LANDS, OWNABLE, N } from './engine/data.ts';
import type { Band, CardId, CharId } from './engine/data.ts';
import { createGame, apply, tollOf, valueOf, takeoverCost, assets, reachOf, buildOptions, stepCost, hitChance, monopoly, baseToll, hasGroup, spotCount } from './engine/engine.ts';
import type { Action, Ev, State } from './engine/engine.ts';
import { cpuAction } from './engine/ai.ts';
import { clock, wait, tween, ease } from './clock.ts';
import { sfx, unlock, music, sound, toggle, buzz } from './audio.ts';
import { portrait, LV_ICON, CARD_ICON } from './portrait.ts';
import { my, NET, load, store, cpuReward, refresh, token } from './store.ts';
import { setHooks, gachaPage, collection, ranking, coin, stampText } from './extra.ts';
import { setOnline, lounge, lobby, resume, quitRoom, lastRoom, conn, rankMatch } from './online.ts';
import { TERMS, PRIVACY, CONTACT_HTML, deleteAll } from './legal.ts';
import type { Conn } from './online.ts';
import { reward, ITEMS, FREE_STAMPS } from './engine/gacha.ts';
import type { Equip } from './look.ts';
import { pickMoment, film, canFilm, clipExt } from './clip.ts';
import type { Tape } from './clip.ts';
import { diceFx, landFx, stepFx, cutFx, turnFx, winFx } from './fx.ts';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SAVE = 'wr-save-1', OPT = 'wr-opt';

let online: Conn | null = null, looks: Equip[] = [], tape: Tape[] = [], filming = false, afterFilm: (() => void) | null = null, refit = () => {}; const face = (i: number, m: any = 'normal') => portrait(S.players[i].char, m, looks[i]);
let W: World, S: State, me = 0, cash: number[] = [], run = 0, auto = false, shownReach: number[][] = [];
let opt: { char: CharId; n: number; sound: boolean; speed: number; tips: string[] } = { char: 'haru', n: 3, sound: true, speed: 1, tips: [], ...(load(OPT) ?? {}) }; if (!Array.isArray(opt.tips)) opt.tips = [];
if (!CHARS[opt.char]) opt.char = 'haru'; if (![1, 2, 3].includes(opt.n)) opt.n = 3; if (![1, 2].includes(opt.speed)) opt.speed = 1; sound.on = opt.sound !== false;
const cosOf = (i: number) => looks[i]?.['cos:' + S.players[i].char];
const name = (i: number) => S.players[i].name, isMe = (i: number) => i === me, city = (i: number) => TILES[i].name;

// ---- 画面の部品 ----
function toast(html: string, sec = 1.2, cls = '') { const d = document.createElement('div'); d.className = 't ' + cls; d.innerHTML = html; $('toast').append(d); while ($('toast').children.length > 3) $('toast').firstChild!.remove(); wait(sec).then(() => d.remove()); return wait(Math.min(sec, 0.9)); }
function float(i: number, n: number) { if (!n) return; const p = W.pawns[i]?.root.p; if (!p) return; const s = W.r.project([p[0], p[1] + 1.3, p[2]]), d = document.createElement('div'); d.className = 'fl ' + (n > 0 ? 'up' : 'dn'); d.textContent = (n > 0 ? '+' : '−') + Math.abs(n) + '万'; d.style.left = Math.max(46, Math.min(innerWidth - 46, s[0])) + 'px'; d.style.top = s[1] + 'px'; $('floats').append(d); setTimeout(() => d.remove(), 1300); }
let shown: number[] = [];
const cardOf = (i: number) => $('ps').querySelector<HTMLElement>(`[data-p="${i}"]`);
/** お金の表示を数字が回るように変え、カードを弾ませる */
function money(i: number, n: number) { cash[i] += n; float(i, n); const a = shown[i] ?? cash[i] - n, b = cash[i]; hud(); tween(0.7, k => { shown[i] = Math.round(a + (b - a) * ease.out(k)); const m = cardOf(i)?.querySelector('.m'); if (m && !S.players[i].bankrupt) m.textContent = shown[i] + '万'; }); const c = cardOf(i); if (c) { c.classList.remove('bump', 'hurt'); void c.offsetWidth; c.classList.add(n > 0 ? 'bump' : 'hurt'); } }
const screenOf = (i: number): [number, number] => { const p = W.pawns[i]?.root.p; if (!p) return [innerWidth / 2, innerHeight / 2]; const s = W.r.project([p[0], p[1] + 0.8, p[2]]); return [s[0], s[1]]; };
const centerOf = (el: Element | null): [number, number] | null => { if (!el) return null; const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
/** 画面上でコインを飛ばす（着いたらカードが弾む） */
function coinFly(from: [number, number], to: number, n = 6) { const t = centerOf(cardOf(to)); if (!t) return; for (let k = 0; k < n; k++) { const c = document.createElement('i'); c.className = 'cf'; c.style.left = from[0] + 'px'; c.style.top = from[1] + 'px'; $('floats').append(c); const dx = t[0] - from[0], dy = t[1] - from[1], sx = (Math.random() - 0.5) * 70, sy = -40 - Math.random() * 50; c.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: `translate(calc(-50% + ${sx}px),calc(-50% + ${sy}px)) scale(1.1)`, opacity: 1, offset: 0.3 }, { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.7)`, opacity: 1 }], { duration: 650 / clock.speed, delay: k * 55 / clock.speed, easing: 'cubic-bezier(.45,0,.7,1)', fill: 'forwards' }).onfinish = () => c.remove(); } }
/** 金額のハンコ（大きいほど揺れる） */
function stamp(text: string, kind: 'pay' | 'get' | 'take', big = false) { const d = document.createElement('div'); d.className = 'stamp ' + kind + (big ? ' big' : ''); d.textContent = text; $('floats').append(d); sfx.slam(big); buzz(big ? [40, 40, 80] : 35); d.animate([{ transform: 'translate(-50%,-50%) rotate(-8deg) scale(2.6)', opacity: 0 }, { transform: 'translate(-50%,-50%) rotate(-8deg) scale(.92)', opacity: 1, offset: 0.16 }, { transform: 'translate(-50%,-50%) rotate(-8deg) scale(1)', opacity: 1, offset: 0.24 }, { transform: 'translate(-50%,-50%) rotate(-8deg) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-60%) rotate(-8deg) scale(1)', opacity: 0 }], { duration: 1300 / clock.speed, easing: 'ease-out' }).onfinish = () => d.remove(); }
/** 止まる先が勝負どころか（高い通行料・リーチ阻止・独占の完成） */
function tension(i: number, end: number) { const pre = tape.at(-1)?.before ?? S, l = pre.lands[end]; if (!l || l.owner === i) return 0; if (l.owner !== null && tollOf(pre, end, i) >= Math.max(25, pre.players[i].cash * 0.25)) return 2; if (pre.players.some((_, q) => q !== i && pre.reach[q]?.includes(end))) return 2; if (pre.round >= RULES.winFromRound && monopoly(pre, i, end)) return 2; return 0; }
let rotHinted = false; const landscape = () => innerWidth > innerHeight;
function hud() {
  if (!S) return; $('round').innerHTML = `${S.round}<small>/ ${RULES.maxRounds} ラウンド</small>`; const n = S.players.length;
  // 横画面では四隅に置く（自分は左下から時計回り）。順位は資産の多い順
  const CORNER = (n === 2 ? ['bl', 'tr'] : n === 3 ? ['bl', 'tl', 'tr'] : ['bl', 'tl', 'tr', 'br']).map(c => 'q-' + c), val = (i: number) => (S.players[i].bankrupt ? -1 : assets(S, i) - S.players[i].cash + cash[i]), rank = (i: number) => 1 + S.players.filter((_, j) => val(j) > val(i)).length;
  $('ps').className = 'n' + n; $('ps').innerHTML = S.players.map((p, i) => `<button class="p ${CORNER[(i - me + n) % n]} ${i === S.turn && S.phase !== 'over' ? 'on' : ''} ${p.bankrupt ? 'out' : ''}" style="--c:${OWNER[i]}" data-p="${i}"><i class="rk r${rank(i)}">${rank(i)}<small>位</small></i><span class="f">${face(i, p.bankrupt ? 'sad' : 'normal')}</span><div class="n">${esc(p.name)}</div><div class="m">${p.bankrupt ? '破産' : (shown[i] ?? cash[i]) + '万'}</div><div class="a">資産${p.bankrupt ? 0 : assets(S, i) - p.cash + cash[i]}</div>${shownReach[i]?.length ? '<span class="r">リーチ</span>' : ''}</button>`).join('');
  $('ps').querySelectorAll<HTMLElement>('.p').forEach(b => (b.onclick = () => playerSheet(+b.dataset.p!)));
  { const left = RULES.maxRounds - S.round + 1, alive = S.players.map((_, j) => j).filter(j => !S.players[j].bankrupt), top = alive.sort((a, b) => val(b) - val(a))[0], pl = $('plaque');
    pl.className = left <= 3 && S.phase !== 'over' ? 'last' : ''; pl.innerHTML = `<div class="pr">${left <= 3 && S.phase !== 'over' ? `ラスト<b>${left}</b>ラウンド` : `ラウンド <b>${S.round}</b><small>/${RULES.maxRounds}</small>`}</div>${top !== undefined ? `<div class="pt" style="--c:${OWNER[top]}"><i class="cr"></i>${esc(isMe(top) ? 'あなた' : name(top))}<b>${val(top)}万</b></div>` : ''}`; }
  if (!landscape() && !rotHinted && S.phase !== 'over' && !$('hud').hidden) { rotHinted = true; toast('スマホを横にすると、盤が大きく見えます', 2.6); }
  $('reach').innerHTML = shownReach.map((r, i) => (r.length ? `<div style="background:${OWNER[i]}">${esc(isMe(i) ? 'あなた' : name(i))}がリーチ：${r.slice(0, 2).map(city).join('・')}${r.length > 2 ? ` ほか${r.length - 2}` : ''}</div>` : '')).join('');
}
const pillEls: HTMLElement[] = [];
function drawPills() {
  const pl = $('plaque'); if (!S || $('hud').hidden || !$('result').hidden) { pl.hidden = true; for (const k in pillEls) pillEls[k].hidden = true; return; }
  { const s = W.r.project([-2.3, 0.4, -2.3]); pl.hidden = s[2] < 1 || W.cur.dist < 12.5 || s[1] < W.topH + 40 || s[1] > W.r.H - 30; const sc = Math.max(0.85, Math.min(1.45, 24 / s[2])); pl.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px) translate(-50%,-50%) scale(${sc.toFixed(2)})`; }
  for (const i of OWNABLE) { let el = pillEls[i]; if (!el) { el = pillEls[i] = document.createElement('div'); el.className = 'pill'; $('pills').append(el); } const tv = W.tiles[i]; if (tv.owner === null) { el.hidden = true; continue; } const s = W.r.project(local(i, 0, 0.98, 0.42)); el.hidden = s[2] < 1; const l = S.lands[i], same = l.owner === tv.owner; const sp = TILES[i].kind === 'spot', mult = !same ? 1 : (sp ? 2 ** (spotCount(S, tv.owner) - 1) : hasGroup(S, tv.owner, i) ? 2 : 1) * (S.festival === i ? 2 : 1), lm = same && !sp && l.level === 4, key = same ? `${tollOf(S, i, null)}|${mult}|${lm}|${sp}` : ''; if (el.dataset.k !== key) { el.dataset.k = key; el.classList.toggle('sp', sp); el.innerHTML = same ? `${lm ? '<i class="cr"></i>' : sp ? '<i class="st">★</i>' : ''}<b>${tollOf(S, i, null)}</b><small>万</small>${mult > 1 ? `<em>×${mult}</em>` : ''}` : ''; } const bg = OWNER[tv.owner]; if (el.dataset.c !== bg) { el.dataset.c = bg; el.style.setProperty('--c', bg); } const sc = Math.max(0.78, Math.min(1.45, 17 / s[2])); el.style.transform = `translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px) translate(-50%,-50%) scale(${sc.toFixed(2)})`; }
}
function panel(html: string, slim = false, mid = false) { const p = $('panel'); p.hidden = !html; p.className = (slim ? 'slim' : '') + (mid ? ' mid' : ''); p.innerHTML = html; const side = landscape() && !!html && !mid && !slim; p.classList.toggle('side', side); W.panelW = side ? p.offsetWidth + 12 : 0; W.panelH = (mid || side) && landscape() ? 0 : html ? Math.max(120, p.offsetHeight) : 120; return p; }
function sheet(html: string) { const s = $('sheet'); s.hidden = false; s.innerHTML = `<div>${html}</div>`; s.onclick = e => { if (e.target === s || (e.target as HTMLElement).closest('[data-x]')) { s.hidden = true; sfx.tap(); } }; return s; }
async function cutin(kind: string, p: number, title: string, sub: string, mood: any, sec = 1.9) { const c = $('cut'); c.className = kind + (kind === 'bust' ? '' : cutFx(cosOf(p))); c.hidden = false; c.style.animationDuration = '.15s'; c.innerHTML = `<div class="bn">${face(p, mood)}<div class="tx"><b>${title}</b><span>${sub}</span></div></div>`; await wait(sec); c.hidden = true; c.innerHTML = ''; }
const go = (label: string, id = 'ok', dis = false) => `<button class="go" id="${id}" style="flex:1" ${dis ? 'disabled' : ''}>${label}</button>`;
const gh = (label: string, id = 'no') => `<button class="gh" id="${id}">${label}</button>`;
const on = (id: string, f: () => void) => { const b = $(id); if (b) b.onclick = () => { unlock(); sfx.tap(); f(); }; };

// ---- 人の操作を待つ ----
let pickTile: ((i: number) => void) | null = null;
function ask(): Promise<Action> { return new Promise(res => { const done = (a: Action) => { pickTile = null; W.mark([], '', 'pick'); panel(''); res(a); }; ({ roll: askRoll, build: askBuild, toll: askToll, takeover: askTake, festival: askFest, mini: askMini } as any)[S.phase](done); }); }
const cards = (usable: (c: CardId) => boolean) => { const p = S.players[me]; return p.cards.length ? `<div class="hand">${p.cards.map((c, i) => `<button class="cd" data-card="${c}" data-i="${i}" ${usable(c) && !S.cardUsed ? '' : 'disabled'}>${CARD_ICON[c]}<span>${CARDS[c].name}</span></button>`).join('')}</div>` : ''; };
let band: Band = 'mid', gaugeOn: ((v: number) => void) | null = null;
// ---- はじめての人への案内：場面ごとに一度だけ吹き出しを出す（メニューからもう一度見られる） ----
const TIPS: Record<string, [string, string]> = {
  start: ['ようこそ！', 'サイコロで盤をまわり、世界の都市を買って建物を建てよう。<b>15ラウンド後にいちばんお金持ち</b>か、<b>独占</b>で勝ち！'],
  roll: ['サイコロの振り方', '①<b>小・中・大</b>で出したい目を選ぶ<br>②針が<b>赤いところ</b>で「振る」を押すと、狙いが当たりやすい'],
  build: ['土地を買う', '空き地はその場で買えます。<b>建物を高くするほど通行料が大きく</b>なります。同じ色を2つそろえると通行料2倍！'],
  spot: ['★名所', '安くて<b>買収されない</b>マス。2つ目から通行料が<b>2倍→4倍→8倍</b>に増えます'],
  toll: ['通行料', '人の土地に止まると通行料を払います。払ったあとお金が足りれば、その土地を<b>買収</b>できることも'],
  take: ['買収', '相手の土地を<b>建物ごと</b>奪えます。独占を止めたいときや、色をそろえたいときに！'],
  reach: ['リーチ！', 'あと1つで<b>独占勝ち</b>になる人がいます。光っているマスを先に買えば止められます'],
  card: ['スキルカード', '手札のカードは、サイコロを振る前などに使えます。1ターンに1枚まで'],
};
let tipEl: HTMLElement | null = null;
function tip(key: string, wait = false): Promise<void> {
  if (online || auto || opt.tips.includes(key) || !TIPS[key]) return Promise.resolve(); opt.tips.push(key); store(OPT, opt);
  const [t, b] = TIPS[key]; tipEl?.remove(); const el = tipEl = document.createElement('div'); el.className = 'tip'; el.innerHTML = `<b>${t}</b><p>${b}</p><button class="gh">わかった</button>`; document.body.append(el); sfx.card();
  return new Promise(res => { let ok = false; const end = () => { if (ok) return; ok = true; el.classList.add('out'); setTimeout(() => el.remove(), 250); if (tipEl === el) tipEl = null; res(); }; el.querySelector('button')!.onclick = () => { sfx.tap(); end(); }; if (!wait) res(); setTimeoutGame(end, wait ? 12 : 9); });
}
function setTimeoutGame(f: () => void, sec: number) { wait(sec).then(f); }
function askRoll(done: (a: Action) => void) {
  W.overview(); const p = S.players[me];
  if (p.fly && S.forced === null) return askFly(done);
  const forced = S.forced, buff = [p.boost ? '通行料1.5倍 発動中' : '', p.guard ? '買収ガード中' : ''].filter(Boolean).join('・');
  const b = (k: Band, l: string, r: string) => `<button data-b="${k}" class="${band === k ? 'on' : ''}"><b>${l}</b><span>${r}</span></button>`;
  const el = panel(`${buff ? `<div class="hint">${buff}</div>` : ''}${cards(c => c === 'navi' || c === 'boost' || c === 'guard')}${forced !== null ? `<div class="h">ナビで <b>${forced}</b> が出ます</div><div class="row">${go('サイコロを振る', 'roll')}</div>` : `<div class="seg">${b('small', '小', '2〜5')}${b('mid', '中', '6〜8')}${b('big', '大', '9〜12')}</div><div class="row"><div class="gw"><div class="g"><i></i></div><p id="gp"></p></div><button class="go roll" id="roll">振る</button></div>`}`, false, true); W.overview();
  let acc = 0, stopped = false; const gp = () => { const x = document.getElementById('gp'); if (x) x.textContent = `赤で止めると ${Math.round(hitChance(band, 1, S.players[me].char) * 100)}% で狙いどおり`; }; gp();
  el.querySelectorAll<HTMLElement>('[data-b]').forEach(x => (x.onclick = () => { if (stopped) return; unlock(); sfx.tap(); band = x.dataset.b as Band; el.querySelectorAll('[data-b]').forEach(y => y.classList.toggle('on', y === x)); gp(); }));
  const needle = el.querySelector<HTMLElement>('.g i'); gaugeOn = needle ? t => { const x = Math.abs(((t * 0.95) % 2) - 1); needle.style.left = x * 100 + '%'; acc = 1 - Math.abs(x - 0.5) * 2; } : null;
  el.querySelectorAll<HTMLElement>('[data-card]').forEach(x => (x.onclick = () => { if (stopped) return; gaugeOn = null; useCard(x.dataset.card as CardId, done, () => askRoll(done)); }));
  on('roll', async () => { if (stopped) return; stopped = true; gaugeOn = null; if (forced === null) { const g = document.getElementById('gp'); if (g) g.textContent = `狙いどおりになる確率 ${Math.round(hitChance(band, acc, S.players[me].char) * 100)}%`; sfx.knock(); ($('roll') as HTMLButtonElement).disabled = true; await wait(0.45); } done({ t: 'roll', band, acc }); });
  tip(S.players[me].cards.length && !S.cardUsed ? (opt.tips.includes('roll') ? 'card' : 'roll') : 'roll');
}
function useCard(c: CardId, done: (a: Action) => void, back: () => void) {
  sfx.card(); const navi = c === 'navi'; const el = panel(`<div class="h">${CARDS[c].name}<small>カードは1ターンに1枚</small></div><p style="margin:0 0 10px">${CARDS[c].desc}</p>${navi ? `<div class="hint" id="nt">進みたい数を選んでください</div><div class="nums">${Array.from({ length: 11 }, (_, i) => `<button data-n="${i + 2}">${i + 2}</button>`).join('')}</div><div class="row" style="margin-top:12px">${gh('やめる')}</div>` : `<div class="row">${gh('やめる')}${go('使う')}</div>`}`); W.overview();
  on('no', back); if (!navi) on('ok', () => done({ t: 'card', card: c })); let sel = 0;
  el.querySelectorAll<HTMLElement>('[data-n]').forEach(x => (x.onclick = () => { const n = +x.dataset.n!; sfx.tap(); const t = (S.players[me].pos + n) % N; if (sel === n) return done({ t: 'card', card: 'navi', value: n }); sel = n; W.mark([t], '#ffe14d', 'pick'); el.querySelectorAll<HTMLElement>('[data-n]').forEach(y => (y.style.background = y === x ? '#ffc93c' : '')); $('nt').textContent = `${n}マス先は「${city(t)}」。もう一度押すと決定`; }));
}
function askFly(done: (a: Action) => void) {
  const pos = S.players[me].pos; let sel = -1; const list = Array.from({ length: N - 1 }, (_, k) => (pos + 1 + k) % N);
  const own = (i: number) => { const l = S.lands[i]; return !l ? '' : l.owner === null ? `${TILES[i].kind === 'spot' ? '名所' : '空き地'} ${(TILES[i] as any).price}万` : l.owner === me ? `あなたの${TILES[i].kind === 'spot' ? '名所' : '土地'}` : `${esc(name(l.owner))} 通行料${tollOf(S, i, me)}万`; };
  const el = panel(`<div class="h">気球で好きなマスへ<small>盤を押しても選べます</small></div><div class="chips">${list.map(i => `<button data-t="${i}" style="--c:${S.lands[i]?.owner != null ? OWNER[S.lands[i].owner!] : '#cdd5e6'}">${city(i)}<span>${own(i) || 'マス'}</span></button>`).join('')}</div><div class="row">${gh('サイコロを振る')}${go('行き先を選ぶ', 'ok', true)}</div>`); W.overview();
  pickTile = i => { if (i === pos) return; sel = i; sfx.tap(); W.mark([i], '#ffe14d', 'pick'); el.querySelectorAll<HTMLElement>('[data-t]').forEach(x => { const o = +x.dataset.t! === i; x.classList.toggle('on', o); if (o) x.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }); const b = $('ok') as HTMLButtonElement; b.disabled = false; b.textContent = `${city(i)}へ飛ぶ`; };
  el.querySelectorAll<HTMLElement>('[data-t]').forEach(x => (x.onclick = () => pickTile!(+x.dataset.t!))); on('ok', () => sel >= 0 && done({ t: 'fly', to: sel })); on('no', () => { S.players[me].fly = false; pickTile = null; W.mark([], '', 'pick'); askRoll(done); });
}
const goal = (tile: number) => { if (TILES[tile].kind === 'spot') { const n = spotCount(S, me) + 1; return `<div class="hint">★名所は買収されません。${n >= 2 ? `これで${n}つ目、通行料が×${2 ** (n - 1)}に！` : '2つ目から通行料が2倍、4倍、8倍に増えます'}</div>`; } const m = monopoly(S, me, tile); if (m && S.round >= RULES.winFromRound) return `<div class="hint red">${m === 'line' ? 'ライン独占' : 'トリプル独占'}！ 取れば勝ちです</div>`; const ow = S.players.map((_, i) => i).find(i => i !== me && S.reach[i].includes(tile)); if (ow !== undefined) return `<div class="hint red">${esc(name(ow))}のリーチを止められます</div>`; if (S.lands[tile].owner !== me && LANDS.filter(i => (TILES[i] as any).color === (TILES[tile] as any).color).every(i => i === tile || S.lands[i].owner === me)) return `<div class="hint">取ると同じ色がそろい、通行料が2倍</div>`; return ''; };
function askBuild(done: (a: Action) => void) {
  const tile = S.players[me].pos, l = S.lands[tile], fresh = l.owner === null, spot = TILES[tile].kind === 'spot', all = spot ? [0] : fresh ? [0, 1, 2, 3] : [1, 2, 3, 4].filter(x => x > l.level), hasD = S.players[me].cards.includes('discount') && !S.cardUsed; let disc = false, sel = -1;
  const draw = () => { const ok = buildOptions(S, disc); if (!ok.includes(sel)) sel = ok.length ? ok[ok.length - 1] : -1; const T = (lv: number) => baseToll({ ...S, lands: { ...S.lands, [tile]: { owner: me, level: lv } } }, tile);
    const el = panel(`<div class="h"><span><i style="display:inline-block;width:13px;height:13px;border-radius:4px;background:${spot ? SPOT_C : GROUP[(TILES[tile] as any).color]};margin-right:6px"></i>${city(tile)}${fresh ? 'を買う' : 'を増築'}</span><small>持っているお金 ${S.players[me].cash}万</small></div>${goal(tile)}${hasD ? `<div class="hand"><button class="cd ${disc ? 'on' : ''}" id="dc">${CARD_ICON.discount}<span>工事セール ${disc ? '使用中' : '（建設費30%引き）'}</span></button></div>` : ''}<div class="lv" style="--pc:${OWNER[me]}">${all.map(v => `<button data-l="${v}" class="${v === sel ? 'on' : ''}" ${ok.includes(v) ? '' : 'disabled'}>${LV_ICON[v]}${spot ? '名所' : LEVELS[v]}<b>${stepCost(S, me, tile, v, disc)}万</b><span>通行料${T(v)}</span></button>`).join('')}</div><div class="row">${gh('見送る')}${go(sel >= 0 ? (sel === 0 ? (spot ? '名所を買う' : '土地を買う') : LEVELS[sel] + 'を建てる') : 'お金が足りません', 'ok', sel < 0)}</div>`);
    el.querySelectorAll<HTMLElement>('[data-l]').forEach(x => (x.onclick = () => { sel = +x.dataset.l!; sfx.tap(); draw(); })); on('ok', () => sel >= 0 && done({ t: 'build', level: sel, discount: disc })); on('no', () => done({ t: 'build', level: -1 })); if (hasD) on('dc', () => { disc = !disc; draw(); }); $('panel').style.animation = 'none'; };
  draw(); W.focus(tile, 13.5);
  tip(spot ? 'spot' : 'build');
}
function askToll(done: (a: Action) => void) { const t = S.players[me].pos; panel(`<div class="h">${city(t)}<small>持っているお金 ${S.players[me].cash}万</small></div><div class="hint">通行料 <b>${tollOf(S, t, me)}万</b>。バリアを使うと払わずにすみます（買収はできません）</div><div class="row">${gh('払う')}${go('バリアを使う')}</div>`); W.focus(t); on('no', () => done({ t: 'toll', shield: false })); on('ok', () => done({ t: 'toll', shield: true })); }
function askTake(done: (a: Action) => void) { tip('take'); const t = S.players[me].pos, c = takeoverCost(S, t), l = S.lands[t]; panel(`<div class="h">${city(t)}を買収しますか？<small>${LEVELS[l.level]}</small></div>${goal(t)}<div class="lv" style="text-align:center"><div><span>買収の代金</span><b>${c}万</b></div><div><span>払ったあと</span><b>${S.players[me].cash - c}万</b></div><div><span>もらえる通行料</span><b>${baseToll({ ...S, lands: { ...S.lands, [t]: { owner: me, level: l.level } } }, t)}万</b></div></div><div class="row">${gh('やめておく')}${go('買収する')}</div>`); W.focus(t, 13.5); on('no', () => done({ t: 'takeover', yes: false })); on('ok', () => done({ t: 'takeover', yes: true })); }
// ---- ミニゲーム「カミナリよけ」：3つの雲のうち1つにカミナリ。当たらなければ賞金が上がる ----
const CLOUD = (k: 'idle' | 'coin' | 'bolt') => `<svg viewBox="0 0 120 90"><path d="M28 74q-22 0 -22 -18q0 -17 19 -19q2 -22 25 -24q16 -1 25 13q20 -6 30 11q14 2 14 18q0 19 -21 19z" fill="${k === 'bolt' ? '#5b6378' : '#ffffff'}" stroke="${k === 'bolt' ? '#2f3547' : '#9fb4d6'}" stroke-width="5"/>${k === 'bolt' ? '<path d="M66 40l-20 28h14l-8 22l26 -32h-15l9 -18z" fill="#ffe14d" stroke="#b07a00" stroke-width="3" stroke-linejoin="round"/>' : k === 'coin' ? '<circle cx="60" cy="50" r="17" fill="#f5b301" stroke="#b37700" stroke-width="3"/><circle cx="60" cy="50" r="10" fill="#ffdc5e"/>' : '<text x="60" y="58" text-anchor="middle" font-size="26" font-weight="900" fill="#9fb4d6">?</text>'}</svg>`;
let miniWho = -1;
function miniOpen(p: number, step: number) {
  miniWho = p; const el = $('mini'); el.hidden = false; const pr = RULES.miniPrize;
  el.innerHTML = `<div class="mb"><div class="mh">${face(p)}<div><b>カミナリよけ</b><span>${isMe(p) ? '雲を1つ選んでください' : esc(name(p)) + 'が挑戦中'}</span></div></div><div class="ml">${pr.map((v, k) => `<i class="${k < step ? 'got' : k === step ? 'now' : ''}">${k + 1}回目<b>${v}万</b></i>`).join('')}</div><div class="mc">${[0, 1, 2].map(k => `<button data-k="${k}">${CLOUD('idle')}</button>`).join('')}</div><p class="ms" id="ms">3つのうち1つにカミナリ。当たらなければ賞金アップ</p><div class="row" id="mr"></div></div>`;
}
function miniClose() { $('mini').hidden = true; $('mini').innerHTML = ''; miniWho = -1; }
function askMini(done: (a: Action) => void) {
  const st = S.mini?.step ?? 0; miniOpen(me, st); const pr = RULES.miniPrize; let busy = false;
  $('mr').innerHTML = st > 0 ? `${gh(`やめて受け取る（${pr[st - 1]}万）`, 'mq')}` : gh('やらない', 'mq');
  on('mq', () => { if (busy) return; busy = true; done({ t: 'mini', stop: true }); });
  $('mini').querySelectorAll<HTMLElement>('[data-k]').forEach(b => (b.onclick = () => { if (busy) return; busy = true; sfx.tap(); b.classList.add('pick'); done({ t: 'mini', pick: +b.dataset.k! }); }));
}
async function miniPick(e: Ev) {
  if (miniWho !== e.p) miniOpen(e.p, e.ok ? e.step - 1 : e.step);
  const bs = $('mini').querySelectorAll<HTMLElement>('[data-k]'); bs.forEach(b => (b.onclick = null)); $('mr').innerHTML = '';
  bs[e.pick].classList.add('pick'); sfx.pop(); await wait(0.55);
  bs[e.thunder].innerHTML = CLOUD('bolt'); bs[e.thunder].classList.add('bolt');
  if (e.ok) { bs[e.pick].innerHTML = CLOUD('coin'); sfx.star(); if (e.step >= RULES.miniPrize.length) W.act(e.p, 'cheer'); else W.mood(e.p, 'happy', 1.2); $('ms').innerHTML = `<b>セーフ！</b> 賞金 ${e.pot}万`; $('mini').querySelectorAll('.ml i').forEach((x, k) => { x.className = k < e.step ? 'got' : k === e.step ? 'now' : ''; }); }
  else { sfx.slam(true); W.rumble(0.3); buzz([40, 30, 80]); $('mini').classList.add('zap'); $('ms').innerHTML = '<b>ドカーン！</b> カミナリに当たって賞金なし'; W.act(e.p, 'shock'); }
  await wait(e.ok ? 1.0 : 1.5); $('mini').classList.remove('zap'); if (!e.ok || e.step >= RULES.miniPrize.length) miniClose();
}
function askFest(done: (a: Action) => void) { const mine = OWNABLE.filter(i => S.lands[i].owner === me).sort((a, b) => baseToll(S, b) - baseToll(S, a)); let sel = mine[0]; const el = panel(`<div class="h">フェスを開く土地を選ぶ<small>通行料が2倍</small></div><div class="chips">${mine.map(i => `<button data-t="${i}" style="--c:${TILES[i].kind === 'spot' ? SPOT_C : GROUP[(TILES[i] as any).color]}">${city(i)}<span>今 ${baseToll(S, i)}万</span></button>`).join('')}</div><div class="row">${go('決定')}</div>`); W.overview(); pickTile = i => { if (!mine.includes(i)) return; sel = i; W.mark([i], '#ffe14d', 'pick'); el.querySelectorAll<HTMLElement>('[data-t]').forEach(x => x.classList.toggle('on', +x.dataset.t! === i)); ($('ok') as HTMLElement).textContent = `${city(i)}で開く`; }; pickTile(sel); el.querySelectorAll<HTMLElement>('[data-t]').forEach(x => (x.onclick = () => { sfx.tap(); pickTile!(+x.dataset.t!); })); on('ok', () => done({ t: 'festival', tile: sel })); }

// ---- 出来事を演出に変える ----
const who = (i: number) => (isMe(i) ? 'あなた' : esc(name(i)));
async function play(e: Ev) {
  const i = e.p as number;
  switch (e.e) {
    case 'turn': miniClose(); hud(); W.overview(); if (isMe(i) && !auto) { sfx.turn(); turnFx(W, my.equip.board); await toast('あなたの番', 0.9, 'big'); } break;
    case 'round': hud(); if (e.round === RULES.winFromRound) await toast('ここから独占勝利が有効！', 1.5); else if (e.round === RULES.maxRounds - 2) await toast('残り3ラウンド！', 1.5, 'big'); else if (e.round === RULES.maxRounds) await toast('最終ラウンド！', 1.5, 'big'); break;
    case 'dice': diceFx(W, looks[i]?.dice); await W.roll(e.d1, e.d2, looks[i]?.dice); toast(`${e.total}`, 1.1, 'dn'); if (e.hit) toast('狙いどおり！', 1.1, 'big'); await wait(0.3); break;
    case 'move': W.hideDice(); await W.walk(i, e.path, () => stepFx(W, i, cosOf(i)), tension(i, e.path[e.path.length - 1])); break;
    case 'fly': await W.fly(i, e.to); break;
    case 'salary': coinFly(screenOf(i), i, 5); money(i, e.amount); sfx.gain(); W.mood(i, 'happy', 1.2); await toast(`給料 +${e.amount}万`, 0.9); break;
    case 'gain': coinFly(screenOf(i), i, 5); money(i, e.amount); sfx.gain(); if (e.amount >= 30) W.act(i, 'cheer'); else W.mood(i, 'happy'); await toast(`${esc(e.why)} +${e.amount}万`, 1.1); break;
    case 'lose': if (e.amount) { money(i, -e.amount); sfx.lose(); W.mood(i, 'sad'); toast(`${who(i)} −${e.amount}万`, 1); await wait(0.5); } break;
    case 'draw': sfx.card(); W.sparkle(i); await toast(isMe(i) ? `<div class="c">${CARD_ICON[e.card]}<span>「${CARDS[e.card as CardId].name}」を手に入れた<br><small>${CARDS[e.card as CardId].desc}</small></span></div>` : `${who(i)}がカードを手に入れた`, isMe(i) ? 2 : 1); break;
    case 'card': sfx.card(); W.sparkle(i, '#8fd0ff'); await toast(`<div class="c">${CARD_ICON[e.card]}<span>${who(i)}が「${CARDS[e.card as CardId].name}」を使った</span></div>`, 1.3); break;
    case 'mini': W.focus(S.players[i]?.pos ?? 0); sfx.card(); miniOpen(i, 0); await wait(0.5); break;
    case 'minipick': await miniPick(e); break;
    case 'ministop': miniClose(); if (!e.amount) await toast(`${who(i)}はカミナリよけをやめました`, 1); break;
    case 'event': sfx.card(); await toast(`<b>${e.name}</b>${e.desc}`, 1.9, 'ev'); await wait(0.6); break;
    case 'build': money(i, -e.cost); await W.build(e.tile, i, e.from, e.level); if (e.level >= 3) W.act(i, 'cheer'); else W.mood(i, 'happy'); if (e.level === 4) await landFx(W, looks[i]?.land, e.tile, true); break;
    case 'group': sfx.done(); W.act(i, 'cheer'); await toast(`${who(i)}が同じ色をそろえた！ 通行料2倍`, 1.4); break;
    case 'toll': { const big = e.due >= 60 || e.amount >= cash[i] * 0.5; if (big || e.amount >= 30) { W.act(i, 'shock'); W.act(e.to, 'cheer'); } else { W.mood(i, 'sad'); W.mood(e.to, 'happy'); } stamp(`通行料 ${e.amount}万`, 'pay', big); if (e.amount < e.due) toast(`請求 ${e.due}万`, 1.2); W.rumble(Math.min(0.6, 0.12 + e.amount / 140)); const from = centerOf(cardOf(i)) ?? screenOf(i); money(i, -e.amount); wait(0.25).then(() => coinFly(from, e.to, Math.min(12, 4 + Math.round(e.amount / 15)))); wait(0.8).then(() => money(e.to, e.amount)); } if (W.tiles[e.tile].level === 4) landFx(W, looks[e.to]?.land, e.tile, false); await W.coins(i, e.to); if (isMe(i)) await tip('toll', true); break;
    case 'shield': W.sparkle(i, '#4db8f0'); await toast('バリアで通行料なし！', 1.1); break;
    case 'sell': money(i, e.amount); await W.collapse(e.tile); await toast(`${who(i)}が${city(e.tile)}を売却 +${e.amount}万`, 1); break;
    case 'takeover': sfx.cut(); await cutin('take', i, '買収！', `${who(i)}が${who(e.from)}の<br>${city(e.tile)}を<br>${e.cost}万で奪った`, 'fierce'); stamp(`${e.cost}万で買収`, 'take', true); { const from = centerOf(cardOf(i)) ?? screenOf(i); money(i, -e.cost); coinFly(from, e.from, 10); wait(0.7).then(() => money(e.from, e.cost)); } W.act(i, 'cheer'); W.act(e.from, 'shock'); await W.capture(e.tile, i); if (W.tiles[e.tile].level === 4) await landFx(W, looks[i]?.land, e.tile, true); break;
    case 'bankrupt': sfx.bust(); W.act(i, 'shock'); await cutin('bust', i, '破産…', `${who(i)}は<br>ゲームオーバー`, 'sad', 2.1); await Promise.all(OWNABLE.filter(t => W.tiles[t].owner === i).map(t => W.collapse(t))); await W.leave(i); if (isMe(i) && S.phase !== 'over' && !online) { auto = true; speed(); } break;
    case 'reach': sfx.alarm(); shownReach[i] = e.tiles; hud(); marks(); W.overview(); await cutin('reach', i, 'リーチ！', `${who(i)}は${e.tiles.slice(0, 2).map(city).join('か')}を<br>取れば${S.round < 3 ? '3ラウンド目に' : ''}勝ち`, isMe(i) ? 'happy' : 'fierce', 2); await tip('reach', true); break;
    case 'festival': W.mark([e.tile], '#ff8ad0', 'fest'); W.confetti(local(e.tile, 0, 0, 0.6), 40); sfx.done(); W.focus(e.tile); await toast(`${city(e.tile)}でフェス！ 通行料2倍`, 1.5); break;
    case 'sky': await toast('次の番は、気球で好きなマスへ飛べる！', 1.5); break;
    case 'onsen': await toast('温泉でひと休み。次の番はお休み', 1.4); break;
    case 'rest': await toast(`${who(i)}は温泉でお休み中`, 1.1); break;
    case 'nomoney': await toast('お金が足りず、買えません', 1.1); break;
    case 'over': music(false); sfx.win(); W.overview(); W.act(e.winner, 'cheer'); W.mood(e.winner, 'happy', 99); if (isMe(e.winner)) winFx(W, my.equip.board); if (e.reason === 'line' || e.reason === 'triple') { W.confetti([0, 3, 0], 120); await cutin('mono', e.winner, e.reason === 'line' ? 'ライン独占' : 'トリプル独占', `${who(e.winner)}の勝ち！`, 'happy', 3.2); } else { for (let k = 0; k < 3; k++) { W.confetti([0, 2.5, 0], 60); await wait(0.4); } await wait(0.5); } break;
  }
}
function marks() { const t = new Set<number>(); let c = '#ffffff'; S.players.forEach((_, i) => shownReach[i]?.forEach(x => { t.add(x); c = OWNER[i]; })); W.mark([...t], t.size ? c : '', 'reach'); const tense = t.size > 0; if (sound.tense !== tense) sound.tense = tense; }
function sync() { cash = S.players.map(p => p.cash); shown = [...cash]; shownReach = S.reach.map(r => [...r]); for (const i of OWNABLE) { const l = S.lands[i], tv = W.tiles[i]; if (tv.owner !== l.owner || (l.owner !== null && tv.level !== l.level)) W.setTile(i, l.owner, l.level); } S.players.forEach((p, i) => { if (!p.bankrupt && W.pawns[i].pos !== p.pos) W.syncPawn(i, p.pos); if (p.bankrupt && !W.pawns[i].out) { W.pawns[i].out = true; W.pawns[i].root.show = false; } }); if (S.festival === null || S.phase === 'over') W.mark([], '', 'fest'); else W.mark([S.festival], '#ff8ad0', 'fest'); marks(); hud(); }
const speed = () => { clock.speed = (opt.speed === 2 ? 1.8 : 1) * (auto ? 2.2 : 1); $('bSpeed').textContent = '×' + opt.speed; };

async function loop() {
  const id = ++run; unlock(); music(true); speed(); sync();
  while (S.phase !== 'over') {
    let a: Action; const t = S.turn; store(SAVE, { S, me });
    if (t === me && !auto) a = await ask();
    else { W.mood(t, W.pawns[t].mood, 0.5); panel(`<div class="wait">${face(t)}<span>${esc(name(t))}の番</span>${auto ? '<button class="gh" id="skip" style="min-height:44px;box-shadow:none">結果まで飛ばす</button>' : ''}</div>`, true); if (auto) on('skip', () => { let s = S; while (s.phase !== 'over') s = apply(s, cpuAction(s)).state; S = s; clock.speed = 30; }); await wait(S.phase === 'roll' ? 0.55 : 0.4); if (id !== run) return; if ((S.phase as string) === 'over') break; a = cpuAction(S); if (a.t === 'roll') await toast(`${esc(name(t))}は「${{ small: '小', mid: '中', big: '大' }[a.band]}」狙い`, 0.8); }
    if (id !== run) return; if ((S.phase as string) === 'over') break;
    const r = apply(S, a); tape.push({ before: S, events: r.events }); if (tape.length > 400) tape.shift(); S = r.state;
    // 演出中は、まだ起きていない順番やリーチを先に見せない
    for (const e of r.events) { await play(e); if (id !== run) return; } sync();
  }
  store(SAVE, null); if (id === run) { speed(); sync(); panel(''); result(); }
}
// ---- 友達との対戦 ----
async function playOnline(c: Conn) {
  const id = ++run; unlock(); music(true); auto = false; store(SAVE, null); online = c; c.onView = () => {}; const game = c.v.game; me = c.v.you;
  // 途中から入ったとき・たまりすぎたときは、最新の盤面まで飛ばす
  let first = c.q.length && c.v.entries[0]?.by === -1 && c.q.length <= 8 ? c.q.shift()! : null; if (!first) { first = c.q[c.q.length - 1] ?? null; c.q = []; } S = first ? first.state : c.v.state!;
  tape = []; const seats = c.v.seats; looks = seats.map(s => s?.equip ?? {}); cash = S.players.map(p => p.cash); show(''); W.reset(S.players.map(p => p.char), looks); W.setTheme(my.equip.board); W.orbit = false; W.overview(); speed(); sync(); if (S.round === 1 && S.turn === 0 && S.phase === 'roll' && S.players.every(p => p.pos === 0)) { await orderDraw(); equipNote(); } else if (S.round === 1) toast(`あなたは${me + 1}番目`, 1.6);
  c.onStamp = (seat, sid) => stampShow(seat, sid);
  const gone = () => id !== run || c.closed || c.v.game !== game;
  while (!gone()) {
    if (c.q.length > 9) { const e = c.q[c.q.length - 1]; c.q = []; S = e.state; sync(); continue; }
    const e = c.q.shift();
    if (e) { panel(''); clock.speed = (opt.speed === 2 ? 1.8 : 1) * (c.q.length > 3 ? 1.7 : 1); if (e.auto && !c.v.seats[e.by]?.cpu && e.by >= 0) toast(isMe(e.by) ? '時間切れのため、自動で進めました' : `${who(e.by)}は離席中（自動で進行）`, 1.4); if (e.a?.t === 'roll' && !isMe(e.by)) toast(`${who(e.by)}は「${{ small: '小', mid: '中', big: '大' }[e.a.band]}」狙い`, 0.8); if (e.by >= 0) tape.push({ before: S, events: e.events }); S = e.state; for (const x of e.events) { await play(x); if (id !== run) return; } sync(); continue; }
    if (S.phase === 'over') break;
    if (isMe(S.turn)) { W.overview(); const a = await Promise.race([ask(), c.changed().then(async function again(): Promise<null> { while (!c.q.length && !gone()) await c.changed(); return null; })]); if (id !== run) return; gaugeOn = null; pickTile = null; W.mark([], '', 'pick'); panel(''); if (a && !c.q.length) { try { await c.send('act', { seq: S_seq(c), action: a }); } catch (x) { toast(esc((x as Error).message), 1.8); await wait(0.5); } } }
    else { const t = S.turn; panel(`<div class="wait">${face(t)}<span>${esc(name(t))}の番</span></div>`, true); await c.changed(); }
  }
  if (id !== run) return; if (c.v.game !== game && !c.closed) return playOnline(c); if (S.phase === 'over') { store('wr-room', null); sync(); panel(''); result(); } else { toast('部屋との接続が切れました', 2); title(); }
}
const S_seq = (c: Conn) => c.v.seq;
function onlineResult() { const c = online!; const draw = () => { if (online !== c) return; if (filming) { afterFilm = draw; return; } if (c.v.status === 'play') { c.onView = () => {}; playOnline(c); return; } if (c.v.status === 'lobby') { run++; online = null; lobby(); return; } const b = $('rb'); if (!b) return; const host = c.v.seats.find(s => s?.host); const rd = c.v.ranked && c.v.delta && c.v.rates ? c.v.delta[c.v.you] : null; if (rd !== null && !$('rdl')) { b.insertAdjacentHTML('beforebegin', `<div class="rdl ${rd > 0 ? 'up' : 'down'}" id="rdl">レート ${c.v.rates![c.v.you]} → <b>${c.v.rates![c.v.you] + rd}</b>（${rd > 0 ? '+' : ''}${rd}）</div>`); refresh().catch(() => {}); } b.innerHTML = `${c.v.ranked && rd !== null ? '' : c.v.host ? go('同じメンバーでもう一度', 'ra') : `<div class="waitn" style="color:#fff">${esc(host?.name ?? '')}さんが「もう一度」を押すと始まります</div>`}${gh('タイトルへ', 'rt')}`; on('rt', title); on('ra', async () => { ($('ra') as HTMLButtonElement).disabled = true; try { await c.send('start'); } catch (e) { toast(esc((e as Error).message), 2); draw(); } }); }; let k = ''; c.onView = () => { const n = c.v.status + c.v.host + c.v.game; if (n !== k) { k = n; draw(); } }; draw(); }
function stampShow(seat: number, id: string) { const b = $('ps').children[seat] as HTMLElement | undefined; if (!b) return; const r = b.getBoundingClientRect(), d = document.createElement('div'); d.className = 'bub'; d.textContent = stampText(id); d.style.left = Math.max(6, Math.min(innerWidth - 150, r.left)) + 'px'; d.style.top = r.bottom + 8 + 'px'; $('floats').append(d); sfx.card(); if (!isMe(seat)) W.mood(seat, 'happy', 1.5); setTimeout(() => d.remove(), 2600); }
function stampSheet() { const list = [...FREE_STAMPS.map(s => s[0] as string), ...ITEMS.filter(i => i.kind === 'stamp' && my.items.includes(i.id)).map(i => i.id)]; sheet(`<h3>スタンプ</h3><div class="lv" style="grid-auto-flow:row;grid-template-columns:1fr 1fr">${list.map(i => `<button data-s="${i}" style="font-size:16px;min-height:54px">${stampText(i)}</button>`).join('')}</div>`); $('sheet').querySelectorAll<HTMLElement>('[data-s]').forEach(b => (b.onclick = () => { $('sheet').hidden = true; online?.send('stamp', { id: b.dataset.s }).catch(e => toast(esc(e.message), 1.6)); })); }
// ---- 画面の切り替え ----
const show = (id: string) => { for (const k of ['title', 'setup', 'result', 'page']) $(k).hidden = k !== id; $('hud').hidden = !!id && id !== 'result'; if (id && id !== 'result') panel(''); $('toast').innerHTML = ''; $('cut').hidden = true; $('sheet').hidden = true; };
function title() {
  run++; if (online) { online = null; quitRoom(S?.phase === 'over'); } auto = false; looks = []; clock.speed = 1; music(false); sound.tense = false; W.reset(['haru', 'riri', 'gen']); show('title'); W.title(); const demo: [number, number, number][] = [[1, 0, 2], [2, 0, 1], [4, 1, 4], [7, 2, 3], [10, 1, 2], [13, 2, 4], [16, 0, 3], [19, 1, 1], [20, 1, 3], [23, 2, 4]]; demo.forEach(([t, o, l]) => W.setTile(t, o, l)); W.syncPawn(0, 0); W.syncPawn(1, 22); W.syncPawn(2, 5);
  W.setTheme(my.equip.board);
  const sv = load(SAVE), ok = sv?.S?.players?.length > 1 && sv.S.phase !== 'over', rm = NET && token ? lastRoom() : null; let again = rm ? `<button class="go" id="tr">友達との試合にもどる</button>` : ok ? `<button class="go" id="tc">つづきから（${Number(sv.S.round)}ラウンド目）</button>` : '';
  const tile = (id: string, t: string, ic: string) => `<button class="tl" id="${id}"><svg viewBox="0 0 40 40">${ic}</svg>${t}</button>`;
  $('title').querySelector('.tb')!.innerHTML = `${again}${NET ? `<button class="${again ? 'gh' : 'go'}" id="to">友達と対戦</button>` : `<a class="go golink" href="https://world-rich.vercel.app/" target="_blank" rel="noopener">友達と対戦<small>公開版のページが開きます</small></a>`}${NET ? `<button class="gh" id="tm">ランクマッチ<small>${my.rgames ? `レート ${my.rate}` : 'レートの近い人と1対1'}</small></button>` : ''}<button class="${again || NET ? 'gh' : 'go'}" id="tp">CPUと遊ぶ</button><div class="tls">${tile('tg', 'ガチャ', '<circle cx="20" cy="15" r="12" fill="#dff3ff" stroke="#1d2b53" stroke-width="3"/><circle cx="15" cy="18" r="5" fill="#ffc93c"/><circle cx="25" cy="18" r="5" fill="#ff7da0"/><path d="M8 26h24l3 12h-30z" fill="#f2452f"/><circle cx="20" cy="32" r="3.5" fill="#fff"/>')}${tile('tk', '景品', '<path d="M14 6l-11 7 5 8 4-3v17h16v-17l4 3 5-8-11-7q-6 6-12 0z" fill="#4db8f0"/><path d="M14 6q6 6 12 0" stroke="#1d6fb0" stroke-width="3" fill="none"/>')}${NET ? tile('tn', '順位', '<path d="M11 5h18v12q0 9-9 9t-9-9z" fill="#f5b301"/><path d="M11 9h-6q0 9 8 10M29 9h6q0 9-8 10" fill="none" stroke="#f5b301" stroke-width="3"/><path d="M18 25h4v6h-4zM12 31h16v5h-16z" fill="#c98a00"/>') : ''}${tile('th', '遊び方', '<circle cx="20" cy="20" r="16" fill="#63c27a"/><path d="M15 16q0-6 5.500-6t5.500 5q0 4-5.500 6v3" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="20.500" cy="30" r="2.600" fill="#fff"/>')}</div><div class="legal"><button id="lt">利用規約</button><button id="lp">プライバシー</button><button id="lc">お問い合わせ</button><button id="ld">データ削除</button></div>`;
  $('tcoin').innerHTML = `${coin}<b>${my.coins}</b>`; on('tp', setup); on('th', help); on('tg', gachaPage); on('tk', collection); on('tn', ranking); on('to', () => lounge()); on('tm', rankMatch); on('lt', () => legal(TERMS)); on('lp', () => legal(PRIVACY)); on('lc', () => legal(CONTACT_HTML)); on('ld', askDelete); on('tr', async () => { if (!(await resume(rm!))) { toast('その試合はもう終わっています', 1.6); title(); } }); if (ok) on('tc', () => { try { begin(sv.S, sv.me); } catch { store(SAVE, null); title(); } });
}
function legal(html: string) { sfx.tap(); sheet(`${html}<div class="col"><button class="gh" data-x>閉じる</button></div>`); }
function askDelete() { sfx.tap(); sheet(`<h3>データを削除する</h3><p>${NET ? '名前・コイン・景品・レート・引き継ぎコードを消し、この端末のログインを終えます。<b>元に戻すことはできません。</b>' : 'この端末に保存した、コイン・景品・試合の途中経過・設定を消します。<b>元に戻すことはできません。</b>'}</p><div class="col"><button class="go" id="dz" style="background:#c0392b;box-shadow:0 5px 0 #7d2219">削除する</button><button class="gh" data-x>やめる</button></div>`); on('dz', async () => { ($('dz') as HTMLButtonElement).disabled = true; try { await deleteAll(); opt.tips = []; $('sheet').hidden = true; toast('データを削除しました', 1.8); title(); } catch (e: any) { toast(esc(e?.message ?? '削除できませんでした'), 2); ($('dz') as HTMLButtonElement).disabled = false; } }); }
function setup() {
  show('setup'); const draw = () => { $('setup').innerHTML = `<h2>キャラを選ぶ</h2><div class="ch">${(Object.keys(CHARS) as CharId[]).map(c => `<button data-c="${c}" class="${c === opt.char ? 'on' : ''}">${portrait(c, c === opt.char ? 'happy' : 'normal', my.equip)}<div><b>${CHARS[c].name}</b><small>${CHARS[c].job}</small><em>${CHARS[c].skill}</em></div></button>`).join('')}</div><h2 style="margin-top:6px">対戦相手の数</h2><div class="seg" style="margin:0">${[1, 2, 3].map(n => `<button data-n="${n}" class="${n === opt.n ? 'on' : ''}"><b>${n}人</b></button>`).join('')}</div><div class="row" style="margin-top:auto">${gh('もどる', 'sb')}${go('スタート', 'sg')}</div>`; $('setup').querySelectorAll<HTMLElement>('[data-c]').forEach(x => (x.onclick = () => { unlock(); sfx.tap(); opt.char = x.dataset.c as CharId; draw(); })); $('setup').querySelectorAll<HTMLElement>('[data-n]').forEach(x => (x.onclick = () => { sfx.tap(); opt.n = +x.dataset.n!; draw(); })); on('sb', title); on('sg', start); }; draw();
}
function start() {
  store(OPT, opt); const others = (Object.keys(CHARS) as CharId[]).filter(c => c !== opt.char); const n = opt.n + 1; for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; } const cpu = others.slice(0, opt.n); me = Math.floor(Math.random() * n);
  const ps = cpu.map(c => ({ name: CHARS[c].name, char: c, cpu: true })); ps.splice(me, 0, { name: 'あなた', char: opt.char, cpu: false }); begin(createGame({ players: ps, seed: (Math.random() * 2 ** 31) | 0 }), me);
}
/** 試合の最初：伏せたカードを1枚えらんで順番を発表する（順番そのものは試合を作るときに公平に決まっている） */
function orderDraw(): Promise<void> {
  const n = S.players.length, el = $('order'); el.hidden = false; sfx.card();
  el.innerHTML = `<div class="ob"><h3>カードを1枚えらんで<br>順番を決めよう</h3><div class="oc">${S.players.map((_, k) => `<button data-k="${k}" style="animation-delay:${k * 0.08}s"><div class="in"><div class="bk"><b>W</b><i>R</i></div><div class="fr"></div></div></button>`).join('')}</div><p id="op">${auto ? '' : 'どれでも好きなカードをタップ'}</p></div>`;
  return new Promise(res => {
    let done = false; const cards = [...el.querySelectorAll<HTMLElement>('[data-k]')];
    const pick = async (k: number) => {
      if (done) return; done = true; sfx.tap(); const rest = S.players.map((_, i) => i).filter(i => i !== me).sort(() => Math.random() - 0.5); const who = cards.map((_, j) => (j === k ? me : rest.shift()!));
      const show = (j: number) => { const p = who[j]; cards[j].querySelector('.fr')!.innerHTML = `${face(p, 'happy')}<b>${p + 1}</b><small>番目</small><span style="background:${OWNER[p]}">${esc(isMe(p) ? 'あなた' : name(p))}</span>`; cards[j].classList.add('open'); if (isMe(p)) cards[j].classList.add('mine'); };
      show(k); sfx.pop(); await wait(0.7); for (let j = 0; j < n; j++) if (j !== k) { show(j); sfx.step(j); await wait(0.25); }
      $('op').innerHTML = `<b>あなたは${me + 1}番目！</b>`; sfx.done(); await wait(1.4); el.hidden = true; el.innerHTML = ''; res();
    };
    cards.forEach((c, k) => (c.onclick = () => pick(k)));
    wait(auto ? 0.6 : 8).then(() => pick(Math.floor(Math.random() * n)));
  });
}
/** 試合の最初に、使っている景品を知らせる */
function equipNote() { const ch = S.players[me].char, e = my.equip, ids = [e['cos:' + ch], e.dice, e.land, e.board].filter(Boolean) as string[], names = ids.map(id => ITEMS.find(x => x.id === id)?.name).filter(Boolean); if (names.length) toast(`使っている景品：${names.map(n => esc(n!)).join('・')}`, 2.2); }
function begin(s: State, m: number) { tape = []; S = s; me = m; auto = s.players[m].bankrupt; cash = s.players.map(p => p.cash); looks = s.players.map((_, i) => (i === m ? my.equip : {})); online = null; show(''); W.reset(s.players.map(p => p.char), looks); W.setTheme(my.equip.board); W.orbit = false; W.overview(); s.players.forEach((p, i) => { W.pawns[i].pos = p.pos; }); s.players.forEach((p, i) => W.syncPawn(i, p.pos)); if (s.round === 1 && s.turn === 0 && s.phase === 'roll' && s.players.every(p => p.pos === 0)) { const r = run; orderDraw().then(() => tip('start', true)).then(() => { if (r === run) { equipNote(); loop(); } }); } else loop(); }
/** 景品の画面から、演出だけを試しに見る */
async function preview(id: string) {
  const it = ITEMS.find(x => x.id === id)!, ch = (it.char ?? opt.char) as CharId, t = ++run; online = null; auto = false; clock.speed = 1; me = 0; S = createGame({ players: [{ name: 'あなた', char: ch, cpu: false }, { name: 'ゲン', char: ch === 'gen' ? 'riri' : 'gen', cpu: true }], seed: 1 }); looks = [{ ...my.equip, [it.kind === 'cos' ? 'cos:' + ch : it.kind]: id }, {}]; cash = [0, 0]; show('demo'); panel(''); W.panelH = 120; W.orbit = false; W.userYaw = 0; W.userZoom = 1; W.setTheme(it.kind === 'board' ? id : my.equip.board); W.reset(S.players.map(p => p.char), looks); ([[7, 0, 2], [8, 1, 3], [13, 0, 3], [16, 1, 1], [20, 0, 2], [23, 1, 3]] as const).forEach(([i, o, l]) => W.setTile(i, o, l)); W.syncPawn(0, it.kind === 'land' ? 4 : 0); W.syncPawn(1, 17); W.overview(); W.cur = { ...W.want, target: [...W.want.target] as any };
  const live = () => t === run; await wait(0.5); if (!live()) return;
  if (it.kind === 'dice') { diceFx(W, id); await W.roll(6, 5, id); await wait(1.2); } else if (it.kind === 'land') { await W.build(4, 0, -1, 4); if (live()) await landFx(W, id, 4, true); await wait(0.6); } else if (it.kind === 'board') { turnFx(W, id); await wait(1.8); if (live()) { winFx(W, id); await wait(2.6); } } else { await W.walk(0, [1, 2, 3, 4, 5], () => stepFx(W, 0, id)); W.mood(0, 'happy', 3); sfx.cut(); await cutin('take', 0, '買収！', CHARS[ch].name + 'が<br>東京を奪った', 'fierce', 1.8); await wait(0.3); }
  if (live()) { title(); collection(); }
}
// ---- 名場面の動画 ----
const vname = (i: number) => (isMe(i) && my.name && my.name !== 'ゲスト' ? my.name : name(i));
const moment = () => (S && S.phase === 'over' && tape.length ? pickMoment(tape, S, S.players.map((_, i) => vname(i)), me) : null);
const clipCard = () => { const m = canFilm() ? moment() : null; return m ? `<div class="hlc"><small>この試合の名場面</small><b>${esc(m.headline)}</b><button class="go" id="mv">動画にする（約15秒）</button></div>` : ''; };
let dlP: Promise<any> | null = null; const downloads = () => (dlP ??= (async () => { try { return (await (window as any).claude?.use?.('downloads')) ?? null; } catch { return null; } })());
async function makeClip() {
  const m = moment(); if (!m || filming) return; unlock(); filming = true; let stop = false; const out = document.createElement('canvas'), box = $('clip'); box.hidden = false;
  box.innerHTML = `<div class="cbx"><div class="cv"></div><p id="cs">動画を作っています…</p><button class="gh" id="cx">やめる</button></div>`; box.querySelector('.cv')!.append(out); on('cx', () => { stop = true; });
  const keep = { yaw: W.userYaw, zoom: W.userZoom }; W.r.fov = 0.8; W.r.resize(405, 720, 720 / 405); let blob: Blob | null = null;
  try { blob = await film({ W, tape, final: S, moment: m, names: S.players.map((_, i) => vname(i)), looks, theme: my.equip.board, me, site: NET ? location.host + location.pathname.replace(/\/$/, '') : 'claude.ai/artifact/7Kzds9LFjdzLyEMghxYn6D', abort: () => stop }, out, sec => { const p = document.getElementById('cs'); if (p) p.textContent = `動画を作っています… ${Math.floor(sec)}秒`; }); }
  catch (e) { console.error(e); toast('この端末では動画を作れませんでした', 2); }
  // 盤面を試合の最後の状態にもどす
  W.userYaw = keep.yaw; W.userZoom = keep.zoom; filming = false; refit(); W.reset(S.players.map(p => p.char), looks); W.setTheme(my.equip.board); cash = S.players.map(p => p.cash); sync(); W.overview();
  const f = afterFilm; afterFilm = null; f?.();
  if (!blob) { box.hidden = true; box.innerHTML = ''; return; }
  const url = URL.createObjectURL(blob), mb = (blob.size / 1048576).toFixed(1);
  box.innerHTML = `<div class="cbx"><video src="${url}" playsinline autoplay loop controls></video><p>${esc(m.headline)}（${mb}MB）</p><div class="row" style="width:100%"><button class="gh" id="cc">閉じる</button><button class="go" id="cg" style="flex:1">保存・送る</button></div></div>`;
  on('cc', () => { URL.revokeObjectURL(url); box.hidden = true; box.innerHTML = ''; }); on('cg', () => saveClip(blob!));
}
async function saveClip(blob: Blob) {
  const fn = `WORLD RICH 名場面.${clipExt(blob)}`, file = new File([blob], fn, { type: blob.type });
  if (NET && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text: 'WORLD RICHの名場面！' }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  const dl = NET ? null : await downloads();
  if (dl) { try { await dl.save({ filename: fn, data: blob }); return; } catch (e) { const c = (e as any)?.code; if (c === 'declined') return; if (c === 'host_unavailable') { toast('このアプリでは保存できません。ブラウザで開いてください', 2.5); return; } } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fn; document.body.append(a); a.click(); a.remove(); toast('動画を保存しました', 1.6);
}
function result() {
  show('result'); const why = { line: '1辺の土地を全部そろえた（ライン独占）', triple: '3つの色をそろえた（トリプル独占）', last: '相手が全員破産した', time: '15ラウンド終了。資産の多さで決着' }[S.reason!]; const win = S.winner === me;
  $('result').innerHTML = `<h2>${win ? 'あなたの勝ち！' : `${S.ranking.indexOf(me) + 1}位`}</h2><p>${esc(win ? '' : name(S.winner!) + 'の勝ち。')}${why}</p><div class="rk">${S.ranking.map((p, k) => `<div style="--c:${OWNER[p]}"><i>${k + 1}</i>${face(p, k === 0 ? 'happy' : S.players[p].bankrupt ? 'sad' : 'normal')}<span>${esc(name(p))}</span><span style="text-align:right">${S.players[p].bankrupt ? '破産' : assets(S, p) + '万'}<small>${OWNABLE.filter(i => S.lands[i].owner === p).length}つの土地</small></span></div>`).join('')}</div>${clipCard()}<div class="earn" id="earn"></div><div class="tb" id="rb">${online ? '' : go('もう一度', 'ra') + gh('タイトルへ', 'rt')}</div>`; on('ra', start); on('rt', title); on('mv', makeClip); auto = false; const rank = S.ranking.indexOf(me) + 1, show1 = (n: number) => { if (n > 0 && $('earn')) $('earn').innerHTML = `${coin}<b>+${n}</b>（合計 ${my.coins}）`; }; if (online) { refresh().then(() => show1(reward(rank))).catch(() => {}); onlineResult(); } else cpuReward(rank).then(show1);
}
function help() {
  sheet(`<h3>遊び方</h3><h4>勝ち方は4つ</h4><ul><li>相手を全員破産させる</li><li>ライン独占：1辺の土地4つを全部持つ</li><li>トリプル独占：同じ色を3組そろえる</li><li>15ラウンド終わったとき、資産が一番多い</li></ul><p>独占の勝ちは3ラウンド目から有効です。</p><h4>サイコロ</h4><p>小・中・大から狙いを選び、針が赤いところで「振る」を押します。赤の中央なら、小と大は${Math.round(hitChance('big', 1) * 100)}%、中は${Math.round(hitChance('mid', 1) * 100)}%で狙いどおり。端で止めると小と大は${Math.round(hitChance('big', 0) * 100)}%、中は${Math.round(hitChance('mid', 0) * 100)}%です。</p><h4>土地</h4><ul><li>空き地は、スカイタワーまで一気に建てられます</li><li>自分の土地にもう一度止まるとランドマークまで増築</li><li>同じ色を2つ持つと通行料2倍</li><li>相手の土地では、通行料を払ったあと評価額の${Math.round(RULES.takeover * 100)}%（ランドマークは${Math.round(RULES.takeoverLandmark * 100)}%）で買収できます</li></ul><h4>★名所（各辺の真ん中）</h4><ul><li>${(TILES.find(t => t.kind === 'spot') as any).price}万で買える、いちばん安いマス。建物は建ちません</li><li>買収されません</li><li>通行料${RULES.spotToll}万。名所を2つ持つと2倍、3つで4倍、4つで8倍</li><li>独占の数には入りません</li></ul><h4>ミニゲーム「カミナリよけ」</h4><p>3つの雲のうち1つにカミナリ。外れを選ぶたびに賞金が${RULES.miniPrize.join('万→')}万と上がります。途中でやめれば受け取れますが、カミナリに当たると賞金なしです。どの雲がカミナリかは、選んだあとにサーバーが決めます。</p><h4>四隅のマス</h4><ul><li>START：通ると給料${RULES.salary}万。止まるとカード1枚</li><li>スカイポート：次の番に好きなマスへ飛べる</li><li>フェス広場：自分の土地1つの通行料が2倍</li><li>雲の温泉：お金とカードをもらい、1回休み</li></ul><h4>イベントの確率</h4><table>${EVENTS.map(e => `<tr><td style="white-space:normal">${e.name}：${e.desc}</td><td>12.5%</td></tr>`).join('')}</table><h4>スキルカード（どれも20%）</h4><ul>${Object.values(CARDS).map(c => `<li>${c.name}：${c.desc}</li>`).join('')}</ul><p>手札は2枚まで、使えるのは1ターン1枚です。</p><div class="col"><button class="go" data-x>閉じる</button></div>`);
}
function tileSheet(i: number) {
  const t = TILES[i]; if (t.kind === 'spot') { const l = S.lands[i]; sheet(`<h3><span style="color:${SPOT_C}">★</span>${t.name}</h3><p>${l.owner === null ? `持ち主なし（${t.price}万で買えます）` : `持ち主：${who(l.owner)}　通行料 ${tollOf(S, i, me)}万`}</p><table><tr><th>持っている名所</th><th>通行料</th></tr>${[1, 2, 3, 4].map(n => `<tr class="${l.owner !== null && spotCount(S, l.owner) === n ? 'now' : ''}"><td>${n}つ</td><td>${RULES.spotToll * 2 ** (n - 1)}万</td></tr>`).join('')}</table><p style="color:var(--sub)">買収されません。建物は建ちません。</p><div class="col"><button class="gh" data-x>閉じる</button></div>`); return; } if (t.kind !== 'land') { const d = { start: `通ると給料${RULES.salary}万。ちょうど止まるとカードを1枚もらえます。`, sky: '次の番に、気球で好きなマスへ飛べます。', fest: '自分の土地を1つ選び、通行料を2倍にします。', onsen: 'お金とカードをもらい、次の番はお休みです。', event: '8種類のイベントから1つが起こります。', game: `ミニゲーム「カミナリよけ」。3つの雲のうち1つにカミナリがあります。当たらなければ賞金が${RULES.miniPrize.join('万→')}万と上がり、途中でやめて受け取れます。当たると賞金なし。` }[t.kind as 'start']; sheet(`<h3>${t.name}</h3><p>${d}</p><div class="col"><button class="gh" data-x>閉じる</button></div>`); return; }
  const l = S.lands[i], lv = l.owner === null ? -1 : l.level; sheet(`<h3><i style="display:inline-block;width:16px;height:16px;border-radius:5px;background:${GROUP[t.color]};margin-right:7px"></i>${t.name}</h3><p>${l.owner === null ? '持ち主なし' : `持ち主：${who(l.owner)}　評価額 ${valueOf(S, i)}万　買収 ${takeoverCost(S, i, me)}万`}</p><table><tr><th>段階</th><th>合計費用</th><th>通行料</th></tr>${LEVELS.map((n, k) => `<tr class="${k === lv ? 'now' : ''}"><td>${n}</td><td>${valueOf(S, i, k)}万</td><td>${Math.round(t.price * RULES.toll[k])}万</td></tr>`).join('')}</table><p style="color:var(--sub)">同じ色の相手：${LANDS.filter(x => x !== i && (TILES[x] as any).color === t.color).map(city).join('')}</p><div class="col"><button class="gh" data-x>閉じる</button></div>`);
}
function playerSheet(i: number) { const p = S.players[i], mine = OWNABLE.filter(t => S.lands[t].owner === i), r = reachOf(S, i); sheet(`<h3 style="color:${OWNER[i]}">${esc(p.name)}（${CHARS[p.char].job}）</h3><p>能力：${CHARS[p.char].skill}</p><p>現金 ${p.cash}万　資産 ${assets(S, i)}万　手札 ${p.cards.length}枚</p>${r.length ? `<p style="color:var(--red)">リーチ：${r.map(city).join('・')}</p>` : ''}${mine.length ? `<table>${mine.map(t => `<tr><td>${city(t)}</td><td>${TILES[t].kind === 'spot' ? '★名所' : LEVELS[S.lands[t].level]}</td><td>通行料${tollOf(S, t, null)}万</td></tr>`).join('')}</table>` : '<p>土地はまだありません</p>'}<div class="col"><button class="gh" data-x>閉じる</button></div>`); }
function menu() { sheet(`<h3>メニュー</h3><div class="col"><button class="gh" id="mt">はじめての案内をもう一度出す</button><button class="gh" id="ms">音：${sound.on ? 'オン' : 'オフ'}</button><button class="gh" id="mh">遊び方</button><button class="gh" id="mq">タイトルにもどる</button><button class="go" data-x>ゲームを続ける</button></div><p style="margin-top:12px;color:var(--sub)">${online ? '途中でもどると、その間はCPUが代わりに動かします。タイトルから試合に復帰できます。' : '途中でもどっても、この端末に記録が残ります。'}</p>`); on('ms', () => { unlock(); opt.sound = toggle(); store(OPT, opt); $('ms').textContent = `音：${sound.on ? 'オン' : 'オフ'}`; }); on('mh', help); on('mt', () => { opt.tips = []; store(OPT, opt); toast('次の場面から案内が出ます', 1.4); $('sheet').hidden = true; }); on('mq', title); }

// ---- 起動 ----
function boot() {
  const cv = $('cv') as HTMLCanvasElement; try { W = new World(cv); } catch { document.body.innerHTML = '<p style="padding:40px 24px">この端末のブラウザでは3D画面を表示できません。SafariかChromeの最新版でお試しください。</p>'; return; }
  let dpr = Math.min(2, devicePixelRatio || 1); const fit = () => { if (filming) return; document.body.classList.toggle('L', landscape()); W.topH = landscape() ? 46 : 92; W.r.fov = landscape() ? 0.6 : 0.8; W.r.resize(innerWidth, innerHeight, dpr); hud(); if (!$('title').hidden) W.title(); else W.overview(); }; refit = fit; addEventListener('resize', fit); fit(); if (!NET) setTimeout(downloads, 0);
  // 重い端末では解像度を自動で下げる
  let fc = 0, ft = performance.now(); const t0 = performance.now(); W.onFrame = () => { drawPills(); gaugeOn?.(clock.now); const tm = $('timer'), sec = online && S?.turn === me && S.phase !== 'over' && !$('panel').hidden ? Math.ceil((online.due - performance.now()) / 1000) : 99; tm.hidden = sec > 20; if (sec <= 20) tm.textContent = `残り${Math.max(0, sec)}秒`; $('bStamp').hidden = !online; if (++fc === 90) { const n = performance.now(), fps = 90000 / (n - ft); fc = 0; ft = n; if (fps < 38 && fps > 4 && dpr > 1 && !document.hidden && n - t0 > 4000) { dpr = Math.max(1, dpr - 0.35); W.r.resize(innerWidth, innerHeight, dpr); } } };
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  // 指の操作：1本で回す、2本で拡大、軽く押すとマスの情報
  const pt = new Map<number, [number, number]>(); let moved = 0, pd = 0; cv.addEventListener('pointerdown', e => { unlock(); pt.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pd = 0; });
  addEventListener('pointermove', e => { const o = pt.get(e.pointerId); if (!o || $('hud').hidden) return; const dx = e.clientX - o[0]; moved += Math.abs(dx) + Math.abs(e.clientY - o[1]); pt.set(e.pointerId, [e.clientX, e.clientY]); void pd; });
  const up = (e: PointerEvent) => { if (!pt.delete(e.pointerId)) return; if (moved < 10 && !$('hud').hidden && $('result').hidden && pt.size === 0) { const i = W.pick(e.clientX, e.clientY); if (i >= 0) { if (pickTile) pickTile(i); else { sfx.tap(); tileSheet(i); } } } }; addEventListener('pointerup', up); addEventListener('pointercancel', e => pt.delete(e.pointerId));
  $('bStamp').onclick = () => { sfx.tap(); stampSheet(); }; $('bMenu').onclick = () => { sfx.tap(); menu(); }; $('bView').onclick = () => { sfx.tap(); W.userYaw = 0; W.userZoom = 1; W.overview(); }; $('bSpeed').onclick = () => { sfx.tap(); opt.speed = opt.speed === 1 ? 2 : 1; store(OPT, opt); speed(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); }); for (const ev of ['gesturestart', 'dblclick']) document.addEventListener(ev, e => e.preventDefault());
  const hooks = { show, title, toast, sheet, applyTheme: () => W.setTheme(my.equip.board), setChar: (c: string) => { if (CHARS[c as CharId]) { opt.char = c as CharId; store(OPT, opt); } }, preview, confetti: () => { for (let k = 0; k < 3; k++) W.confetti([0, 3, 0], 60); } }; setHooks(hooks); setOnline({ ...hooks, play: playOnline, char: () => opt.char, setChar: c => { opt.char = c; store(OPT, opt); } });
  title(); W.start(); if (NET) { const q = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 6); if (q?.length === 6) (async () => { if (!(token && lastRoom() === q && (await resume(q)))) lounge(q); })(); else if (token) refresh().then(() => { if (!$('title').hidden) title(); }).catch(() => {}); if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); }
 (window as any).__wr = { W, get S() { return S; }, set S(v) { S = v; }, get me() { return me; }, get online() { return online; }, get conn() { return conn; }, get face() { return face; }, get tape() { return tape; }, apply, cpu: cpuAction, result, get filming() { return filming; }, clock, begin, createGame, play, sync };
}
boot();
