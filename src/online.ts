// 友達との対戦：待合室とサーバーとの同期
import { api, my, token, account, rename, redeem, RT, KEY, load, store, NetError } from './store.ts';
import { head, oops } from './extra.ts';
import type { Hooks } from './extra.ts';
import type { Action, Ev, State } from './engine/engine.ts';
import { CHARS } from './engine/data.ts';
import type { CharId } from './engine/data.ts';
import { portrait } from './portrait.ts';
import { sfx, unlock } from './audio.ts';
export interface Seat { name: string; char: CharId; equip: Record<string, string>; cpu: boolean; host: boolean; on: boolean }
export interface Entry { seq: number; by: number; a: Action | null; auto: boolean; events: Ev[]; state: State }
export interface View { ranked?: boolean; rates?: number[] | null; delta?: number[] | null; code: string; status: 'lobby' | 'play' | 'over'; size: number; host: boolean; you: number; game: string; seq: number; left: number; stamps: { n: number; seat: number; id: string }[]; seats: (Seat | null)[]; state: State | null; entries: Entry[] }
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const on = (id: string, f: () => void) => { const b = $(id); if (b) b.onclick = () => { unlock(); sfx.tap(); f(); }; };

/** 部屋との接続。通知が来たら取りに行き、来なくても数秒ごとに確かめる */
export class Conn {
  v!: View; q: Entry[] = []; last = 0; due = 0; closed = false; onStamp: (seat: number, id: string) => void = () => {}; onView: () => void = () => {}; private ears: (() => void)[] = []; private ws: WebSocket | null = null; private t: any; private beat: any; private busy = false; private again = false; private sn = -1; private bad = 0; private heard = false; private gap = 2000;
  constructor(public code: string) {}
  async open(v: View) { this.take(v, true); this.loop(); this.listen(); document.addEventListener('visibilitychange', this.wake); }
  private wake = () => { if (!document.hidden && !this.closed) { this.poll(); if (!this.ws) this.listen(); } };
  close() { this.closed = true; clearTimeout(this.t); clearInterval(this.beat); this.ws?.close(); this.ws = null; document.removeEventListener('visibilitychange', this.wake); this.ring(); }
  private ring() { const e = this.ears; this.ears = []; e.forEach(f => f()); }
  changed() { return new Promise<void>(r => this.ears.push(r)); }
  take(v: View, first = false) {
    const ng = !this.v || v.game !== this.v.game; if (ng) { this.q = []; this.last = 0; } else if (v.seq < this.v.seq) return; this.v = v; this.due = performance.now() + v.left;
    for (const e of v.entries) if (e.seq > this.last) { this.q.push(e); this.last = e.seq; } const top = v.stamps.at(-1)?.n ?? 0; if (first || this.sn < 0) this.sn = top; for (const s of v.stamps) if (s.n > this.sn) this.onStamp(s.seat, s.id); this.sn = Math.max(this.sn, top); this.onView(); this.ring();
  }
  async poll() { if (this.closed) return; if (this.busy) { this.again = true; return; } this.busy = true; try { do { this.again = false; const before = this.key(); this.take(await api('sync', { code: this.code, since: this.last })); this.bad = 0; this.gap = this.key() !== before ? 2000 : Math.min(4000, this.gap + 500); } while (this.again && !this.closed); } catch (e) { this.bad++; if (this.bad === 2) oops(e); if (e instanceof NetError && e.refused) { this.close(); } } this.busy = false; }
  private key() { const v = this.v; return v ? `${v.seq}|${v.status}|${v.stamps.at(-1)?.n ?? 0}|${v.seats.map(s => (s ? s.char + s.on : '-')).join()}` : ''; }
  /** 問い合わせの間隔：変化がないほど間をあける。自分が考えている間や、通知が届く間はさらに減らす。画面を閉じている間は止める */
  private wait() { const v = this.v, mine = v?.status === 'play' && v.state?.turn === v.you && this.q.length === 0; if (this.heard && this.ws?.readyState === 1) return 12000; if (mine) return 7000; if (v?.status === 'lobby') return Math.max(this.gap, 3000); return this.gap; }
  private loop() { this.t = setTimeout(async () => { if (!document.hidden) await this.poll(); if (!this.closed) this.loop(); }, this.wait()); }
  private listen() { if (!RT || this.closed) return; try { const ws = this.ws = new WebSocket(RT + KEY); let ref = 1; const topic = 'realtime:wr-' + this.code; ws.onopen = () => { ws.send(JSON.stringify({ topic, event: 'phx_join', payload: { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, postgres_changes: [], private: false } }, ref: String(ref), join_ref: '1' })); clearInterval(this.beat); this.beat = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) })); }, 25000); }; ws.onmessage = m => { try { if (JSON.parse(m.data).event === 'broadcast') { this.heard = true; this.poll(); } } catch { /* 読めない通知は無視 */ } }; ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.heard = false; if (!this.closed) setTimeout(() => !document.hidden && !this.ws && this.listen(), 4000); } }; } catch { this.ws = null; } }
  async send(op: string, body: Record<string, unknown> = {}) { this.take(await api(op, { code: this.code, since: this.last, ...body })); }
}
export interface OnlineHooks extends Hooks { play(c: Conn): void; char: () => CharId; setChar(c: CharId): void }
let H: OnlineHooks; export const setOnline = (h: OnlineHooks) => { H = h; };
export let conn: Conn | null = null;
const leave = () => { conn?.close(); conn = null; };
export const lastRoom = () => load('wr-room') as string | null;
const url = (code: string) => `${location.origin}${location.pathname}?room=${code}`;
const charRow = (sel: CharId) => `<div class="chips crow">${(Object.keys(CHARS) as CharId[]).map(c => `<button data-c="${c}" class="${c === sel ? 'on' : ''}">${portrait(c, c === sel ? 'happy' : 'normal', my.equip)}<b>${CHARS[c].name}</b><span>${CHARS[c].skill}</span></button>`).join('')}</div>`;
const nameBox = () => `<label class="fld">あなたの名前<input id="nm" maxlength="10" autocomplete="nickname" placeholder="10文字まで" value="${esc(my.name === 'ゲスト' ? '' : my.name)}"></label>`;
async function saveName() { const n = ($('nm') as HTMLInputElement | null)?.value.trim(); if (n === undefined) return; if (!n) throw new Error('名前を入れてください'); if (!token) await account(n); else if (n !== my.name) await rename(n); }

/** 友達と対戦の入口 */
export function lounge(join = '') {
  leave(); H.show('page'); const draw = () => { $('page').innerHTML = `${head(join ? '招待されました' : '友達と対戦')}${nameBox()}<div><h3>キャラを選ぶ</h3>${charRow(H.char())}</div>${join ? `<div class="code"><small>合言葉</small><b>${esc(join)}</b></div><button class="go" id="oj" style="width:100%;min-height:64px;font-size:21px">この部屋に入る</button>` : `<button class="go" id="oc" style="width:100%;min-height:64px;font-size:21px">部屋を作って友達を誘う</button><label class="fld">合言葉で入る<span class="row"><input id="cd" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="6文字"><button class="gh" id="oj">入る</button></span></label>`}<div class="links"><button id="hv">データの引き継ぎ</button></div>`;
    on('pgb', () => { clearUrl(); H.title(); }); on('hv', handover); $('page').querySelectorAll<HTMLElement>('[data-c]').forEach(b => (b.onclick = () => { sfx.tap(); const keep = ($('nm') as HTMLInputElement).value, kc = ($('cd') as HTMLInputElement | null)?.value, x = document.querySelector('.crow')!.scrollLeft; H.setChar(b.dataset.c as CharId); draw(); ($('nm') as HTMLInputElement).value = keep; if (kc) ($('cd') as HTMLInputElement).value = kc; document.querySelector('.crow')!.scrollLeft = x; }));
    let busy = false; const run = async (f: () => Promise<View>, b: string) => { if (busy) return; busy = true; const el = $(b) as HTMLButtonElement; el.disabled = true; try { await saveName(); await enter(await f()); } catch (e) { oops(e); el.disabled = false; } busy = false; };
    on('oc', () => run(() => api('create', { char: H.char(), size: 4 }), 'oc')); on('oj', () => run(() => api('join', { code: join || ($('cd') as HTMLInputElement).value, char: H.char() }), 'oj')); }; draw();
}
/** ランクマッチ：レートが近い人と1対1。待つほど相手の幅が広がる */
let seeking = 0;
export function rankMatch() {
  leave(); H.show('page'); const my0 = my.rate ?? 1000;
  const draw = () => { $('page').innerHTML = `${head('ランクマッチ')}<div class="rate"><small>あなたのレート</small><b>${my.rate ?? 1000}</b><span>${my.rgames ? `${my.rgames}試合` : 'はじめは1000から'}</span></div>${token ? '' : nameBox()}<div><h3>キャラを選ぶ</h3>${charRow(H.char())}</div><button class="go" id="rs" style="width:100%;min-height:64px;font-size:21px">対戦相手をさがす</button><p class="note">レートの近い人と1対1で対戦します。勝つとレートが上がり、負けると下がります。<br>強い相手に勝つほど大きく上がります。景品はレートに関係ありません。</p>`;
    on('pgb', () => { H.title(); }); $('page').querySelectorAll<HTMLElement>('[data-c]').forEach(b => (b.onclick = () => { sfx.tap(); const keep = ($('nm') as HTMLInputElement | null)?.value; H.setChar(b.dataset.c as CharId); draw(); if (keep !== undefined) ($('nm') as HTMLInputElement).value = keep; }));
    on('rs', async () => { const el = $('rs') as HTMLButtonElement; el.disabled = true; try { await saveName(); search(); } catch (e) { oops(e); el.disabled = false; } }); };
  const search = async () => {
    const id = ++seeking, t0 = Date.now(); unlock();
    const show = (n: number) => { $('page').innerHTML = `${head('ランクマッチ')}<div class="seek"><div class="sp"></div><b>対戦相手をさがしています</b><span id="sk">${Math.round((Date.now() - t0) / 1000)}秒</span><small>${n > 1 ? `${n}人が待っています` : 'レートの近い人を待っています'}</small></div><button class="gh" id="rx" style="width:100%">やめる</button><p class="note">待つほど、レートの離れた人とも組むようになります。</p>`; on('rx', cancel); on('pgb', cancel); };
    const cancel = () => { seeking++; api('rank_cancel').catch(() => {}); draw(); };
    show(1);
    while (id === seeking) {
      let r: any; try { r = await api('rank', { char: H.char() }); } catch (e) { oops(e); if (id === seeking) { seeking++; draw(); } return; }
      if (id !== seeking) return;
      if (r.code) { seeking++; sfx.done(); H.toast('相手が見つかりました！', 1.4); for (let k = 0; k < 6; k++) { if (await resume(r.code)) return; await new Promise(f => setTimeout(f, 1000)); } H.toast('部屋に入れませんでした。もう一度さがしてください', 2); draw(); return; }
      show(r.n ?? 1); await new Promise(f => setTimeout(f, 2500));
    }
  };
  void my0; draw();
}
const clearUrl = () => { try { if (location.search) history.replaceState(null, '', location.pathname); } catch { /* 使えない環境 */ } };
async function enter(v: View) { leave(); clearUrl(); const c = conn = new Conn(v.code); store('wr-room', v.code); await c.open(v); if (v.status === 'lobby') lobby(); else H.play(c); }
/** 途中の試合にもどる */
export async function resume(code: string) { try { const v: View = await api('sync', { code, since: 0 }); if (v.status === 'over') { store('wr-room', null); return false; } await enter(v); return true; } catch (e) { if (e instanceof NetError && e.refused) store('wr-room', null); else oops(e); return false; } }
export function quitRoom(tell = true) { const c = conn; if (c && tell) api('leave', { code: c.code }).catch(() => {}); if (tell) store('wr-room', null); leave(); }

export function lobby() {
  const c = conn!; H.show('page'); let scroll = 0;
  const draw = () => {
    if (conn !== c || c.closed) { if (conn === c) { leave(); H.title(); } return; } if (c.v.status === 'play') { c.onView = () => {}; H.play(c); return; } const v = c.v, seats = v.seats.filter(Boolean) as Seat[], me = v.seats[v.you]!, host = seats.find(s => s.host);
    scroll = document.querySelector('.crow')?.scrollLeft ?? scroll; const text = `WORLD RICHで対戦しよう！\n合言葉：${c.code}\n${url(c.code)}&openExternalBrowser=1`;
    $('page').innerHTML = `${head('待合室')}<div class="code"><small>合言葉</small><b>${c.code}</b></div><div class="row"><a class="go line" href="https://line.me/R/msg/text/?${encodeURIComponent(text)}" target="_blank" rel="noopener">LINEで送る</a><button class="gh" id="cp">リンクをコピー</button></div><div class="seats">${Array.from({ length: v.size }, (_, i) => { const s = seats[i]; return s ? `<div class="${s === me ? 'me' : ''}"><span>${portrait(s.char, 'happy', s.equip)}</span><b>${esc(s.name)}</b><small>${s.host ? '部屋を作った人' : s.on ? '準備OK' : '離席中'}</small></div>` : `<div class="cpu"><span>？</span><b>空き</b><small>CPUが入ります</small></div>`; }).join('')}</div>${charRow(me.char)}${v.host ? `<div><h3>参加する人数（空きはCPU）</h3><div class="seg" style="margin:0">${[2, 3, 4].map(n => `<button data-n="${n}" class="${n === v.size ? 'on' : ''}" ${n < seats.length ? 'disabled' : ''}>${n}人</button>`).join('')}</div></div>` : ''}<div class="row" style="margin-top:auto">${`<button class="gh" id="lv">抜ける</button>`}${v.host ? `<button class="go" id="st" style="flex:1">${seats.length < v.size ? `${seats.length}人とCPUで始める` : '試合を始める'}</button>` : `<div class="waitn">${esc(host?.name ?? '')}さんが始めるのを待っています</div>`}</div>`;
    document.querySelector('.crow')!.scrollLeft = scroll; const out = () => { quitRoom(); H.title(); }; on('pgb', out); on('lv', out); on('cp', async () => { try { await navigator.clipboard.writeText(text); H.toast('リンクをコピーしました', 1.5); } catch { H.sheet(`<h3>招待リンク</h3><p style="user-select:text;-webkit-user-select:text;word-break:break-all">${esc(url(c.code))}</p><div class="col"><button class="gh" data-x>閉じる</button></div>`); } });
    on('st', async () => { ($('st') as HTMLButtonElement).disabled = true; try { await c.send('start'); } catch (e) { oops(e); draw(); } }); const set = (b: object) => c.send('setup', b as any).catch(oops);
    $('page').querySelectorAll<HTMLElement>('[data-c]').forEach(b => (b.onclick = () => { sfx.tap(); H.setChar(b.dataset.c as CharId); set({ char: b.dataset.c }); })); $('page').querySelectorAll<HTMLElement>('[data-n]').forEach(b => (b.onclick = () => { sfx.tap(); set({ size: +b.dataset.n! }); }));
  };
  let key = ''; c.onView = () => { const v = c.v, k = JSON.stringify([v.status, v.size, v.host, v.you, v.seats]); if (k !== key) { if (key && v.seats.filter(Boolean).length > JSON.parse(key)[4].filter(Boolean).length) { sfx.turn(); } key = k; draw(); } else if (c.closed) draw(); }; c.onView();
}
function handover() {
  H.sheet(`<h3>データの引き継ぎ</h3><p>機種変更やSafariのデータ削除に備えて、コードを控えておけます。コインも景品も順位もそのまま移せます。</p><div class="col"><button class="go" id="hm">引き継ぎコードを出す</button><label class="fld">コードを入力して引き継ぐ<input id="hc" maxlength="14" autocapitalize="characters" autocomplete="off" placeholder="12文字"></label><button class="gh" id="hr">引き継ぐ</button><button class="gh" data-x>閉じる</button></div>`);
  on('hm', async () => { try { await saveName(); const { code } = await api('handover'); $('hm').outerHTML = `<div class="code"><small>1回だけ使えます。人には見せないでください</small><b style="font-size:27px;user-select:text;-webkit-user-select:text">${code.replace(/(.{4})(?=.)/g, '$1-')}</b></div>`; } catch (e) { oops(e); } });
  on('hr', async () => { try { await redeem(($('hc') as HTMLInputElement).value); $('sheet').hidden = true; H.applyTheme(); H.toast('引き継ぎました', 1.8); lounge(); } catch (e) { oops(e); } });
}
