// 持ち物とサーバー通信。公開サイト版はサーバーが正、お試し版はこの端末の中だけで完結する。
import { pull, reward, equipOk, GIFT } from './engine/gacha.ts';
declare const __NET__: boolean;
export const NET = __NET__;
export interface Me { name: string; coins: number; pity: number; items: string[]; equip: Record<string, string>; rate?: number; rgames?: number }
export const load = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
export const store = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境でも遊べる */ } };
const blank = (): Me => ({ name: '', coins: GIFT, pity: 0, items: [], equip: {} });
export let my: Me = { ...blank(), ...(load('wr-me') ?? {}) };
export let token: string | null = load('wr-token');
const set = (m: Me) => { my = m; store('wr-me', m); return m; };
/** この端末の記録をすべて消す */
export function wipe() { for (const k of ['wr-me', 'wr-token', 'wr-room', 'wr-save-1', 'wr-opt']) store(k, null); try { for (const k of Object.keys(localStorage)) if (k.startsWith('wr-')) localStorage.removeItem(k); } catch { /* 使えない環境 */ } token = null; my = blank(); }
export const DEV = NET && location.hostname === 'localhost';
const BASE = DEV ? '/api' : 'https://lbiznsgwdwhdgwvdlcdj.supabase.co/functions/v1/game';
export const RT = DEV ? '' : 'wss://lbiznsgwdwhdgwvdlcdj.supabase.co/realtime/v1/websocket?vsn=1.0.0&apikey=';
export const KEY = 'sb_publishable_XH7cYK4NX1N69xUr77DfpQ_4QB-ZJU9'; // 公開してよい鍵（これだけでは何も読み書きできない）
export class NetError extends Error { constructor(m: string, public refused: boolean) { super(m); } }
export async function api(op: string, body: Record<string, unknown> = {}): Promise<any> {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); let r: Response, j: any;
  try { r = await fetch(BASE, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, ...(token ? { 'x-wr': token } : {}) }, body: JSON.stringify({ op, ...body }), signal: c.signal }); j = await r.json(); } catch { throw new NetError('つながりません。電波を確認してください', false); } finally { clearTimeout(t); }
  if (!r.ok) { if (/ログイン/.test(j.error ?? '') && token) { token = null; store('wr-token', null); } throw new NetError(j.error ?? 'エラーが起きました', r.status === 400); }
  return j;
}
/** 名前だけの登録。すでに登録済みなら何もしない */
export async function account(name = 'ゲスト') { if (token) return; const r = await api('hello', { name }); token = r.token; store('wr-token', token); set(r.me); }
export async function redeem(code: string) { const r = await api('redeem', { handover: code }); token = r.token; store('wr-token', token); set(r.me); }
export async function refresh() { if (NET && token) set(await api('me')); }
export async function rename(name: string) { if (!NET) { set({ ...my, name }); return; } if (!token) return account(name); set(await api('rename', { name })); }
export async function gacha(n: 1 | 10): Promise<{ id: string; dup: boolean; back: number }[]> {
  if (NET) { await account(); const r = await api('gacha', { n }); set(r.me); return r.got; }
  let m = my; const got = []; for (let i = 0; i < n; i++) { const r = pull(m, Math.random); m = r.state; got.push({ id: r.item.id, dup: r.dup, back: r.back }); } set(m); return got;
}
export async function equip(slot: string, id: string) { if (NET) { await account(); set(await api('equip', { slot, id })); return; } if (!equipOk(my.items, slot, id)) return; const e = { ...my.equip }; if (id) e[slot] = id; else delete e[slot]; set({ ...my, equip: e }); }
/** CPU戦の報酬。もらえた枚数を返す */
export async function cpuReward(rank: number) { const b = my.coins; if (NET) { try { await account(); set(await api('cpu', { rank })); } catch { return 0; } } else set({ ...my, coins: my.coins + reward(rank) }); return my.coins - b; }
