// レア景品（SR・SSR）の専用演出。見た目と音だけで、勝敗には関わらない。
import type { World } from './gfx/world.ts';
import { Geo, Node3, hex, mixc } from './gfx/gl.ts';
import type { V3 } from './gfx/gl.ts';
import { local } from './gfx/models.ts';
import { tween, wait, ease, clock } from './clock.ts';
import { sfx } from './audio.ts';
export const FX: Record<string, string> = {
  d_star: '振ると夜空になり、星が降りそそぐ', d_gold: '止まった瞬間、金貨が噴き出す',
  l_ice: '建つと吹雪が舞い、氷の結晶が突き出す', l_rose: '建つと花びらの竜巻が巻き起こる',
  b_night: '自分の番に流れ星。勝つと花火が上がる', b_sakura: '自分の番に桜吹雪が吹き抜ける', b_snow: '自分の番に粉雪が吹き抜ける',
  c_haru2: '歩くと金の光が残り、カットインも金色に', c_koto2: '歩くと紅白の花が舞い、カットインも華やかに',
};
const R = Math.random, rr = (a: number, b: number) => a + R() * (b - a);
const put = (w: World, p: V3, v: V3, size: number, c: V3, life: number, soft = false, g = 0, a = 1) => { if (w.r.parts.length < 560) w.r.parts.push({ p, v, size: STARS.has(c) ? size * 1.9 : size, c, life, t: 0, g, soft, a, spin: 5 + R() * 9, shape: STARS.has(c) ? 2 : 1 }); };
const STARS = new Set<V3>();
const C = (...h: string[]) => h.map(hex);
const pick = <T>(a: T[]) => a[Math.floor(R() * a.length)];
const STAR = C('#fff6c0', '#ffe27a', '#ffc0f2', '#c8e4ff'), GOLD = C('#ffd23f', '#ffe98a', '#f2a900'), ICE = C('#ffffff', '#d8f3ff', '#a9e2ff'), ROSE = C('#ff8fb5', '#ffc1d5', '#e0467f', '#ffe4ec'), FEST = C('#e8343f', '#ffffff', '#ff8a9a', '#ffd86b'), SAKURA = C('#ffc2d8', '#ffdfe9', '#ff9fc2');
for (const c of STAR) STARS.add(c);
function ring(w: World, p: V3, n: number, sp: number, cs: V3[], size = 0.09, up = 0.6, life = 0.9) { for (let i = 0; i < n; i++) { const a = i / n * 6.283, s = sp * rr(0.85, 1.15); put(w, [...p] as V3, [Math.cos(a) * s, up * rr(0.3, 1.2), Math.sin(a) * s], size * rr(0.7, 1.3), pick(cs), life * rr(0.8, 1.2), false, 0.5); } }
function ball(w: World, p: V3, n: number, sp: number, cs: V3[], size = 0.08, g = 2.2, life = 1.3) { for (let i = 0; i < n; i++) { const a = R() * 6.283, u = R() * 2 - 1, s = sp * rr(0.6, 1), q = Math.sqrt(1 - u * u); put(w, [...p] as V3, [Math.cos(a) * q * s, u * s, Math.sin(a) * q * s], size * rr(0.6, 1.2), pick(cs), life * rr(0.7, 1.1), false, g); } }
async function meteor(w: World, delay: number, far = false) { await wait(delay); const x = rr(-6, 6), z = rr(-6, 6), p0: V3 = far ? [x - 14, 11, z - 10] : [x + 5, 11, z - 5], p1: V3 = far ? [x - 4, 1, z - 14] : [x * 0.8, 0.5, z * 0.8], c = pick(STAR); let last = p0; await tween(far ? 0.85 : 0.6, k => { const p = p0.map((v, i) => v + (p1[i] - v) * k * k) as V3, n = Math.min(9, 1 + Math.ceil(Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) / 0.16)); for (let i = 1; i <= n; i++) { const m = i / n; put(w, [last[0] + (p[0] - last[0]) * m, last[1] + (p[1] - last[1]) * m, last[2] + (p[2] - last[2]) * m], [0, 0, 0], 0.13, [0.85, 0.92, 1], 0.42, true, 0, 0.9); } put(w, p, [0, 0, 0], 0.26, c, 0.16); last = p; }); if (!far) ball(w, p1, 7, 2.2, STAR, 0.07, 3, 0.6); }
/** 渦を巻きながら昇る粒 */
const vortex = (w: World, c: V3, sec: number, rad: number, h: number, cs: V3[], per = 5, size = 0.09) => tween(sec, k => { for (let i = 0; i < per; i++) { const a = clock.now * 7 + i / per * 6.283, y = R() * h, r = rad * (0.55 + y / h * 0.8); put(w, [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r], [-Math.sin(a) * 3.2, 1.2 + k, Math.cos(a) * 3.2], size * rr(0.7, 1.3), pick(cs), 0.6, false, 0); } });
/** 画面を横切る突風 */
const gust = (w: World, sec: number, cs: V3[], per: number, size: number, soft: boolean) => tween(sec, () => { for (let i = 0; i < per; i++) put(w, [rr(-11, 0), rr(0.5, 7), rr(-2, 9)], [rr(6, 10), rr(-1.8, 0.6), rr(-5, -2)], size * rr(0.6, 1.3), pick(cs), rr(0.8, 1.4), soft, 0, 0.95); });
function spikes(w: World, c: V3, cols: string[], n: number, tall: number) { const g = new Geo(); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rr(-0.15, 0.15), h = tall * rr(0.55, 1.1), d = rr(0.5, 0.72); g.rot([Math.cos(a) * d, -0.1, Math.sin(a) * d], [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45], () => g.cyl(0, 0, 0, rr(0.08, 0.14), h, { c: cols[i % cols.length], m: 2 }, 5, 0.004)); } const n3 = new Node3(w.r.mesh(g)); n3.p = c; n3.scale(0.01); w.r.root.attach(n3); return n3; }

export async function diceFx(w: World, id: string | undefined) {
  if (id === 'd_star') { sfx.star(); w.tone('star', 0.2, 1.5, 0.9); for (let i = 0; i < 14; i++) meteor(w, i * 0.085); await wait(1.02); w.rumble(0.3); ring(w, [1.2, 0.5, 1.2], 44, 4.6, STAR, 0.11, 1.4); ball(w, [1.2, 0.9, 1.2], 30, 4, STAR, 0.09); }
  else if (id === 'd_gold') { await wait(0.98); sfx.gold(); w.tone('gold', 0.12, 0.6, 0.6); w.rumble(0.2); ring(w, [1.2, 0.45, 1.2], 30, 3.4, GOLD, 0.1, 0.7); for (let i = 0; i < 46; i++) { const a = R() * 6.283, s = rr(0.3, 1.8); put(w, [1.2, 0.5, 1.2], [Math.cos(a) * s, rr(4, 8), Math.sin(a) * s], rr(0.1, 0.16), pick(GOLD), rr(1, 1.5), false, 10); } }
}
export const hasLandFx = (id?: string) => id === 'l_ice' || id === 'l_rose';
/** 大：建ったとき・奪ったとき ／ 小：相手が通行料を払うとき */
export async function landFx(w: World, id: string | undefined, tile: number, big: boolean) {
  if (!hasLandFx(id)) return; const c = local(tile, 0, -0.36, 0.4), ice = id === 'l_ice', cs = ice ? ICE : ROSE; (ice ? sfx.ice : sfx.petal)();
  const sp = spikes(w, [...c] as V3, ice ? ['#dff6ff', '#9fdcff', '#ffffff'] : ['#ff9dbd', '#e85d90', '#ffd0de'], big ? 13 : 7, big ? (ice ? 1.15 : 0.6) : 0.55); tween(0.35, k => sp.scale(Math.max(0.01, ease.back(k))));
  if (!big) { ring(w, c, 24, 2.6, cs, 0.08, 1.2); ball(w, [c[0], 2, c[2]], 22, 2.4, cs, 0.08, 1.5); await wait(0.8); }
  else {
    w.focus(tile, 13); w.tone(ice ? 'blizzard' : 'rose', 0.35, 1.9, 0.9); w.rumble(0.45); ring(w, c, 40, 4.2, cs, 0.1, 1); vortex(w, c, 2.1, 0.95, 3.2, cs, 6, 0.1); gust(w, 2.1, cs, ice ? 5 : 3, ice ? 0.09 : 0.11, ice); await wait(1.5); (ice ? sfx.ice : sfx.petal)(); w.rumble(0.35); ball(w, [c[0], 3.1, c[2]], 60, 4.4, cs, 0.1, 2.4, 1.5); await wait(1);
  }
  await tween(0.3, k => sp.scale(Math.max(0.01, 1 - k))); w.r.root.drop(sp); w.r.free(sp);
}
export function stepFx(w: World, seat: number, cos?: string) { if (cos !== 'c_haru2' && cos !== 'c_koto2') return; const p = w.pawns[seat].root.p, g = cos === 'c_haru2'; for (let i = 0; i < 7; i++) put(w, [p[0] + rr(-0.25, 0.25), p[1] + rr(0.1, 0.5), p[2] + rr(-0.25, 0.25)], [rr(-0.5, 0.5), rr(0.8, 2), rr(-0.5, 0.5)], rr(0.07, 0.11), pick(g ? GOLD : FEST), rr(0.7, 1.1), false, g ? 0 : 2.4); }
export const cutFx = (cos?: string) => (cos === 'c_haru2' ? ' fx-gold' : cos === 'c_koto2' ? ' fx-fest' : '');
export function turnFx(w: World, board?: string) { if (board === 'b_sakura') { sfx.whoosh(); gust(w, 1.3, SAKURA, 4, 0.11, false); } else if (board === 'b_snow') { sfx.whoosh(); gust(w, 1.3, ICE, 5, 0.09, true); } else if (board === 'b_night') { for (let i = 0; i < 4; i++) meteor(w, i * 0.22, true); } }
export async function winFx(w: World, board?: string) { if (board === 'b_night') for (let i = 0; i < 7; i++) { const p: V3 = [rr(-4, 3), rr(4.5, 7), rr(-5, 2)], c = pick(C('#ff5f6d', '#ffd23f', '#5fd0ff', '#b98cff', '#6ff0a0')); sfx.pop(); ball(w, p, 46, 4.2, [c, mixc(c, [1, 1, 1], 0.6)], 0.1, 2.6, 1.5); await wait(0.28); } else if (board === 'b_sakura') gust(w, 2, SAKURA, 6, 0.12, false); else if (board === 'b_snow') gust(w, 2, ICE, 6, 0.1, true); }
