// ガチャ・コレクション・ランキングの画面
import { ITEMS, RATES, PITY, COST, KIND_NAME, FREE_STAMPS, itemRate } from './engine/gacha.ts';
import type { Item, Kind, Rare } from './engine/gacha.ts';
import { my, NET, token, gacha, equip, refresh, api } from './store.ts';
import { portrait, LV_ICON } from './portrait.ts';
import { DICE, LAND, THEME } from './look.ts';
import { sfx, unlock } from './audio.ts';
import { FX } from './fx.ts';
export interface Hooks { show(id: string): void; title(): void; toast(h: string, s?: number, c?: string): unknown; sheet(h: string): unknown; applyTheme(): void; confetti(): void; preview(id: string): void }
let H: Hooks; export const setHooks = (h: Hooks) => { H = h; };
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const on = (id: string, f: () => void) => { const b = $(id); if (b) b.onclick = () => { unlock(); sfx.tap(); f(); }; };
const page = (h: string) => { H.show('page'); $('page').innerHTML = h; $('page').scrollTop = 0; };
export const oops = (e: unknown) => H.toast(esc((e as Error).message), 2.2);
export const coin = '<svg class="coin" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#f5b301"/><circle cx="12" cy="12" r="7.5" fill="#ffdc5e"/><path d="M12 7v10M9 9.5h6M9 14.5h6" stroke="#b37700" stroke-width="2"/></svg>';
export const head = (t: string, back = 'pgb') => `<div class="ph"><button class="rb" id="${back}" aria-label="もどる"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${t}</h2><span class="cw">${coin}<b>${my.coins}</b></span></div>`;
const rgb = (c: number[]) => `rgb(${c.map(v => Math.round(v * 255)).join()})`;
export const stampText = (id: string) => FREE_STAMPS.find(s => s[0] === id)?.[1] ?? ITEMS.find(i => i.id === id)?.name ?? '';
export function pic(i: Item) {
  if (i.kind === 'cos') return portrait(i.char as any, 'happy', { ['cos:' + i.char]: i.id });
  if (i.kind === 'dice') { const d = DICE[i.id]; const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="8" fill="${d.pip}"/>`; return `<svg viewBox="0 0 120 120"><rect x="18" y="18" width="84" height="84" rx="20" fill="${d.c}" stroke="rgba(0,0,0,.18)" stroke-width="3"/><path d="M24 34q2 -10 14 -10h44" stroke="#fff" stroke-opacity=".5" stroke-width="6" fill="none" stroke-linecap="round"/>${dot(40, 40)}${dot(80, 40)}${dot(60, 60)}${dot(40, 80)}${dot(80, 80)}</svg>`; }
  if (i.kind === 'board') { const t = THEME[i.id]; return `<svg viewBox="0 0 120 120"><defs><linearGradient id="g${i.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rgb(t.top)}"/><stop offset=".55" stop-color="${rgb(t.hor)}"/><stop offset="1" stop-color="${rgb(t.deep)}"/></linearGradient></defs><rect x="8" y="8" width="104" height="104" rx="18" fill="url(#g${i.id})"/>${t.night ? '<g fill="#fff6c8"><circle cx="30" cy="28" r="2.5"/><circle cx="86" cy="24" r="2"/><circle cx="62" cy="36" r="2"/><circle cx="96" cy="46" r="2"/></g>' : ''}<path d="M28 66h64q4 0 2 6l-20 24q-14 10 -28 0l-20 -24q-2 -6 2 -6z" fill="#8a6244"/><path d="M26 62h68v10h-68z" fill="${i.id === 'b_snow' ? '#e9f3fa' : i.id === 'b_night' ? '#2f6b55' : '#6fc04b'}"/><path d="M46 62v-16h12v16M62 62v-26h14v26" fill="${t.night ? '#ffe08a' : '#fff'}"/></svg>`; }
  if (i.kind === 'land') { const l = LAND[i.id]; return `<svg viewBox="0 0 120 120"><path d="M34 60h52v48h-52z" fill="${l.wall}"/><path d="M42 34h36v26h-36z" fill="${l.wall}"/><path d="M60 4l9 30h-18z" fill="${l.metal}" stroke="rgba(0,0,0,.15)" stroke-width="2"/><path d="M28 104h64v8h-64zM30 56h60v7h-60zM38 31h44v6h-44z" fill="${l.metal}" stroke="rgba(0,0,0,.15)" stroke-width="2"/><path d="M42 70h9v9h-9zM56 70h9v9h-9zM70 70h9v9h-9zM42 86h9v9h-9zM56 86h9v18h-9zM70 86h9v9h-9zM50 43h8v8h-8zM63 43h8v8h-8z" fill="#ffe9a0"/></svg>`; }
  return `<div class="stp">${i.name}</div>`;
}
const card = (i: Item, extra = '', cls = '') => `<span class="it ${i.rare} ${cls}"><em>${i.rare}</em><span class="im">${pic(i)}</span><b>${i.name.replace('：', '<br>')}</b>${extra}</span>`;

export function gachaPage() {
  const draw = () => { const left = PITY - my.pity; page(`${head('ガチャ')}<div class="cap"><svg viewBox="0 0 220 250" aria-hidden="true"><ellipse cx="110" cy="240" rx="84" ry="9" fill="#000" opacity=".15"/><path d="M36 132h148l12 98q0 8 -8 8h-156q-8 0 -8 -8z" fill="#f2452f"/><path d="M36 132h148l2 16h-152z" fill="#b92a18"/><circle cx="110" cy="80" r="76" fill="#dff3ff"/><g stroke="#fff" stroke-width="3">${[[70, 118, '#ffc93c'], [104, 126, '#4db8f0'], [142, 120, '#ff7da0'], [86, 92, '#63cf6e'], [126, 92, '#b48cf2'], [160, 92, '#ffc93c'], [58, 86, '#ff7da0'], [108, 64, '#f2452f']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="19" fill="${c}"/><path d="M${+x - 19} ${y}h38" fill="none"/>`).join('')}</g><circle cx="110" cy="80" r="76" fill="none" stroke="#1d2b53" stroke-width="7"/><path d="M62 48q14 -26 44 -30" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round" opacity=".9"/><circle cx="110" cy="178" r="26" fill="#fffdf8" stroke="#1d2b53" stroke-width="6"/><path d="M92 178h36" stroke="#1d2b53" stroke-width="12" stroke-linecap="round"/><rect x="82" y="212" width="56" height="26" rx="8" fill="#1d2b53"/></svg></div><p class="pity">あと<b>${left}回</b>以内に最高レア（SSR）が必ず出ます</p><div class="row"><button class="go" id="g1" style="flex:1" ${my.coins < COST ? 'disabled' : ''}>1回<small>${coin}${COST}</small></button><button class="go" id="g10" style="flex:1" ${my.coins < COST * 10 ? 'disabled' : ''}>10回<small>${coin}${COST * 10}</small></button></div><p class="note">コインは試合をするともらえます（1位120・2位90・3位70・4位60）。お金はかかりません。強さは変わらず、見た目だけが変わります。</p><button class="gh" id="gr" style="width:100%">確率を見る</button>`);
    on('pgb', H.title); on('g1', () => go(1)); on('g10', () => go(10)); on('gr', rates); };
  let busy = false; const go = async (n: 1 | 10) => { if (busy) return; busy = true; document.querySelector('.cap')!.classList.add('shake'); sfx.dice(); try { const [got] = await Promise.all([gacha(n), new Promise(r => setTimeout(r, 750))]); await reveal(got); } catch (e) { oops(e); draw(); } busy = false; };
  const reveal = async (got: { id: string; dup: boolean; back: number }[]) => { const list = got.map(g => ({ ...g, i: ITEMS.find(x => x.id === g.id)! })), best = (['SSR', 'SR', 'R', 'N'] as Rare[]).find(r => list.some(x => x.i.rare === r))!; if (best === 'SSR') { sfx.win(); H.confetti(); } else if (best === 'SR') sfx.fanfare(); else sfx.gain();
    if (best === 'SSR' || best === 'SR') await jackpot(list.find(x => x.i.rare === best)!.i);
    page(`${head('ガチャの結果')}<div class="grid rv ${list.length === 1 ? 'one' : ''}">${list.map((x, k) => `<div style="animation-delay:${k * 90}ms">${card(x.i, x.dup ? `<small>持っています<br>${x.back}コイン返却</small>` : `<small class="nw">NEW${FX[x.i.id] ? '・専用演出つき' : ''}</small>`)}</div>`).join('')}</div><div class="row stick"><button class="gh" id="gk" style="flex:1">集めた景品</button><button class="go" id="gn" style="flex:1">もう一度</button></div>`); on('pgb', draw); on('gk', () => { tab = 'own'; collection(); }); on('gn', draw); };
  const rates = () => { const R: Record<Rare, string> = { SSR: '最高レア', SR: 'かなりレア', R: 'レア', N: 'ふつう' }; H.sheet(`<h3>確率</h3><table>${(['SSR', 'SR', 'R', 'N'] as Rare[]).map(r => `<tr><td>${r}（${R[r]}）</td><td>${Math.round(RATES[r] * 100)}%</td></tr>`).join('')}</table><p>SSRが出ないまま${PITY - 1}回引くと、次の${PITY}回目は必ずSSRです。10回引いても1回ずつと同じ確率です。持っている景品が出たときは、コインを一部お返しします。</p><h4>景品ごとの確率</h4><table>${[...ITEMS].sort((a, b) => itemRate(a.id) - itemRate(b.id)).map(i => `<tr><td style="white-space:normal">${i.name}（${KIND_NAME[i.kind]}${FX[i.id] ? '・演出つき' : ''}）</td><td>${i.rare}</td><td>${(itemRate(i.id) * 100).toFixed(2)}%</td></tr>`).join('')}</table><div class="col"><button class="go" data-x>閉じる</button></div>`); };
  draw(); if (NET && token) refresh().then(draw).catch(() => {});
}
/** SR・SSRが出たときの特別な見せ方。押すと飛ばせる */
function jackpot(i: Item) { return new Promise<void>(done => { const c = $('cut'); c.className = 'jp ' + i.rare; c.hidden = false; c.innerHTML = `<div class="rays"></div><div class="jc"><em>${i.rare}</em><span class="im">${pic(i)}</span><b>${i.name}</b>${FX[i.id] ? `<small>専用の演出つき<br>${FX[i.id]}</small>` : ''}</div><p>押すと次へ</p>`; let ok = false; const end = () => { if (ok) return; ok = true; c.onclick = null; c.hidden = true; c.innerHTML = ''; done(); }; setTimeout(() => { c.onclick = end; }, 700); setTimeout(end, i.rare === 'SSR' ? 6000 : 3500); }); }
let tab: Kind | 'own' = 'own';
const KIND_KEYS = Object.keys(KIND_NAME) as Kind[];
export function collection() {
  const has = (i: Item) => my.items.includes(i.id), mine = ITEMS.filter(has); const slot = (i: Item) => (i.kind === 'cos' ? 'cos:' + i.char : i.kind);
  // 「持っている」は全種類をまとめて表示。種類別でも、持っている物を先に並べる
  const list = tab === 'own' ? mine : [...ITEMS.filter(i => i.kind === tab)].sort((x, y) => +has(y) - +has(x));
  const cell = (i: Item) => { const own = has(i), eq = own && my.equip[slot(i)] === i.id, label = !own ? 'ガチャで当たる' : i.kind === 'stamp' ? '友達との対戦用' : eq ? '使用中' : '使う'; return `<div class="cell"><button data-id="${i.id}" ${own ? '' : 'disabled'}>${card(i, `<small class="${eq ? 'nw' : ''}"><span class="${own && !eq && i.kind !== 'stamp' ? 'nr' : ''}">${label}</span></small>`, own ? (eq ? 'eq' : '') : 'no')}</button>${FX[i.id] ? `<button class="fxb" data-fx="${i.id}">▶ 演出を見る</button>` : ''}</div>`; };
  const n = (k: Kind) => ITEMS.filter(i => i.kind === k && has(i)).length;
  page(`${head('集めた景品')}<div class="chips tabs"><button data-k="own" class="${tab === 'own' ? 'on' : ''}">持っている ${mine.length}/${ITEMS.length}</button>${KIND_KEYS.map(k => `<button data-k="${k}" class="${k === tab ? 'on' : ''}">${KIND_NAME[k]} ${n(k)}</button>`).join('')}</div>${list.length ? `<p class="note">景品を押すと使えます。もう一度押すと元にもどります。</p><div class="grid">${list.map(cell).join('')}</div>` : `<div class="empty">まだ景品がありません<br>ガチャを引くと、ここに並びます</div><button class="go" id="kg">ガチャを引く</button>`}`); on('kg', gachaPage);
  on('pgb', H.title); $('page').querySelectorAll<HTMLElement>('[data-k]').forEach(b => (b.onclick = () => { sfx.tap(); tab = b.dataset.k as Kind | 'own'; collection(); }));
  $('page').querySelectorAll<HTMLElement>('[data-fx]').forEach(b => (b.onclick = () => { unlock(); sfx.tap(); H.preview(b.dataset.fx!); }));
  $('page').querySelectorAll<HTMLElement>('[data-id]').forEach(b => (b.onclick = async () => { const i = ITEMS.find(x => x.id === b.dataset.id)!; if (i.kind === 'stamp') return; sfx.card(); const s = slot(i); try { await equip(s, my.equip[s] === i.id ? '' : i.id); H.applyTheme(); } catch (e) { oops(e); } const y = $('page').scrollTop; collection(); $('page').scrollTop = y; }));
}
let rk: 'week' | 'all' = 'week';
export async function ranking() {
  page(`${head('友達ランキング')}<p class="note">読み込み中…</p>`); on('pgb', H.title); let d: any = { week: [], all: [] }; try { if (token) d = await api('ranking'); } catch (e) { oops(e); }
  const draw = () => { const rows: any[] = d[rk]; page(`${head('友達ランキング')}<div class="seg" style="grid-template-columns:1fr 1fr;margin:0"><button data-r="week" class="${rk === 'week' ? 'on' : ''}">今週</button><button data-r="all" class="${rk === 'all' ? 'on' : ''}">これまで</button></div>${rows.length ? `<div class="rk">${rows.map((r, i) => `<div style="--c:${['#f5b301', '#9fb0c8', '#c98a56'][i] ?? '#dfe4f0'}" class="rr ${r.you ? 'me' : ''}"><i>${i + 1}</i><span>${esc(r.name)}${r.you ? '（あなた）' : ''}<small>${r.games}試合・平均${r.avg.toFixed(1)}位</small></span><span class="w"><b>${r.wins}</b>勝</span></div>`).join('')}</div>` : `<div class="empty">${rk === 'week' ? '今週はまだ友達と遊んでいません' : 'まだ友達と遊んでいません'}<br>友達を誘って1試合すると、ここに順位が出ます</div>`}<p class="note">一緒に遊んだ友達との対戦成績です。今週の分は月曜の0時に新しくなります。</p>`); on('pgb', H.title); $('page').querySelectorAll<HTMLElement>('[data-r]').forEach(b => (b.onclick = () => { sfx.tap(); rk = b.dataset.r as any; draw(); })); };
  if (!$('page').hidden) draw();
}
void LV_ICON;
