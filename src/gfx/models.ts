import { Geo, hex, mixc } from './gl.ts';
import type { V3 } from './gl.ts';
import { TILES, SIDE, RULES, isCorner } from '../engine/data.ts';
import type { CharId } from '../engine/data.ts';
import { CH, DICE } from '../look.ts';
import type { Look, LandStyle } from '../look.ts';

export const GROUP = ['#a9744a', '#56b9e8', '#ef7fa6', '#f07f2e', '#3aae5c', '#149c9e', '#c2317c', '#27408f'];
export const OWNER = ['#ee3f3a', '#2478e6', '#f5a700', '#8a47d6'];
let sd = 7; export const rnd = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296); const rr = (a: number, b: number) => a + rnd() * (b - a);
const GRASS = '#7cc957', GOLD = '#e9b13a';
export const SPOT_C = '#e9a51f';

// ---- 盤の座標 ----
export const HALF = 5.45, MID = 4.65;
export function tilePos(i: number): V3 { const s = Math.floor(i / SIDE), k = i % SIDE, a = k === 0 ? 0 : 0.8 + 1.1 * (k - 0.5); return [[MID - a, 0, MID], [-MID, 0, MID - a], [-MID + a, 0, -MID], [MID, 0, -MID + a]][s] as V3; }
/** 土地の手前（+z側）が必ずカメラ側を向く */
export const tileRot = (i: number) => (isCorner(i) ? 0 : Math.floor(i / SIDE) % 2 === 0 ? 0 : Math.PI / 2);
export function local(i: number, x: number, z: number, y = 0): V3 { const p = tilePos(i), r = tileRot(i), c = Math.cos(r), s = Math.sin(r); return [p[0] + x * c + z * s, y, p[2] - x * s + z * c]; }

// ---- 島と景色 ----
function rock(g: Geo, R: number, depth: number, sq: number, seg: number) {
  const pr: [number, number][] = [[1, 0], [1.015, -0.16], [0.965, -0.5], [0.93, -0.22 * depth], [0.74, -0.42 * depth], [0.5, -0.66 * depth], [0.24, -0.87 * depth], [0.03, -depth]];
  const rows = pr.map(([f, y], l) => Array.from({ length: seg }, (_, i): V3 => { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const sup = (Math.abs(c) ** sq + Math.abs(s) ** sq) ** (-1 / sq); const j = l < 3 ? 1 : rr(0.9, 1.1); return [c * sup * R * f * j, y + (l > 2 ? rr(-0.1, 0.1) * depth * 0.4 : 0), s * sup * R * f * j]; }));
  const cols: V3[] = ['#86d35d', '#5fae45', '#a97c56', '#93694a', '#b08560', '#82593d', '#9a6f4e'].map(hex);
  for (let l = 0; l + 1 < rows.length; l++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; const c = mixc(cols[l], l > 1 ? hex('#6d4a33') : cols[l], l > 1 ? rnd() * 0.45 : 0); g.quad(rows[l][j], rows[l][i], rows[l + 1][i], rows[l + 1][j], { c }); }
  for (let i = 0; i < seg; i++) g.tri([0, 0, 0], rows[0][(i + 1) % seg], rows[0][i], { c: GRASS });
}
function tree(g: Geo, x: number, z: number, s: number, kind: number, y = 0) {
  g.at([x, y, z], rnd() * 6, s, () => {
    g.cyl(0, 0, 0, 0.07, 0.35, { c: '#8a5a38' }, 6, 0.05);
    if (kind === 0) { g.ball(0, 0.55, 0, 0.3, { c: '#4fae4a' }, 10); g.ball(0.14, 0.72, 0.06, 0.2, { c: '#6cc456' }, 8); g.ball(-0.14, 0.64, -0.08, 0.2, { c: '#5cb84f' }, 8); }
    else if (kind === 1) { g.cyl(0, 0.25, 0, 0.3, 0.4, { c: '#2f8f58' }, 8, 0.03); g.cyl(0, 0.5, 0, 0.22, 0.4, { c: '#3aa565' }, 8, 0.02); }
    else { g.ball(0, 0.55, 0, 0.32, { c: '#f3a6c0' }, 10); g.ball(0.15, 0.7, 0.1, 0.2, { c: '#fbc6d6' }, 8); }
  });
}
export function island(g: Geo) {
  rock(g, 6.65, 7.6, 5, 52);
  // 盤の台座（道の下）と中央広場
  g.slab(0, 0, 11.2, 11.2, 0.5, [[0, 0], [0.1, 0], [0.14, 0.04]], { c: '#d9c7a0' }, { c: '#e6d6b0' });
  g.slab(0, 0, 7.35, 7.35, 0.45, [[0.1, 0], [0.22, 0.03]], { c: '#4d9d3c' }, { c: '#6fc04b' });
  g.slab(0, 0, 6.95, 6.95, 0.4, [[0.22, 0], [0.232, 0.01]], { c: '#82cf5a' });
  g.cyl(0, 0.232, 0, 2.4, 0.03, { c: '#c9663f' }, 56); g.cyl(0, 0.262, 0, 2.26, 0.012, { c: '#f2d9a6' }, 56); g.cyl(0, 0.274, 0, 1.6, 0.01, { c: '#e9c27a' }, 56);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 1.2 : 2.15, w = i % 4 === 0 ? 0.2 : 0.12; g.rot([0, 0.29, 0], [0, a, 0], () => g.tri([-w, 0, 0.5], [w, 0, 0.5], [0, 0, r], { c: i % 2 ? '#d88a4c' : '#c9663f' })); }
  for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { tree(g, x * 2.75, z * 2.75, 0.85, 2, 0.23); g.slab(x * 2.75, z * 2.75, 0.6, 0.6, 0.2, [[0.23, 0], [0.31, 0.03]], { c: '#e8dcc2' }, { c: '#5aa63e' }); }
  // 島のふち
  for (let i = 0; i < 58; i++) { const a = rr(0, Math.PI * 2), c = Math.cos(a), s = Math.sin(a), sup = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2, r = rr(5.85, 6.45), x = c * sup * r, z = s * sup * r; const near = x + z > 2.5; if (Math.abs(x + 1.6) < 0.8 && z > 5) continue; if (Math.abs(z + 1.2) < 0.8 && x > 5) continue; if (near) { g.ball(x, 0.05, z, rr(0.1, 0.17), { c: ['#4fae4a', '#63bb4d', '#3f9b45'][i % 3] }, 7); if (i % 2) g.ball(x + 0.1, 0.16, z, 0.05, { c: ['#ffd84d', '#ff7d9c', '#ffffff'][i % 3] }, 5); } else tree(g, x, z, rr(0.6, 1), i % 5 === 0 ? 2 : i % 2); }
  // 滝の水源
  g.slab(-1.6, 6.15, 1.25, 0.8, 0.35, [[0, 0], [0.07, 0.05]], { c: '#b9a88c' }, { c: '#69c6f0' }); g.slab(6.15, -1.2, 0.8, 1.25, 0.35, [[0, 0], [0.07, 0.05]], { c: '#b9a88c' }, { c: '#69c6f0' });
  // 広場の地球儀
  g.slab(0, 0, 0.9, 0.9, 0.45, [[0.28, 0], [0.4, 0], [0.42, 0.04]], { c: '#f6efe0' }, { c: '#f6efe0' }, 6); g.cyl(0, 0.42, 0, 0.17, 0.2, { c: GOLD, m: 2 }, 14, 0.1);
}
export function globe(g: Geo) { g.ball(0, 0, 0, 0.42, { c: '#2f95dd', m: 2 }, 24); for (const [a, b, r] of [[0.3, 0.4, 0.2], [1.6, 0.1, 0.24], [2.6, -0.4, 0.17], [4.0, 0.5, 0.22], [5.1, -0.2, 0.18], [3.3, 0.0, 0.13]]) g.ball(Math.cos(a) * Math.cos(b) * 0.29, Math.sin(b) * 0.29, Math.sin(a) * Math.cos(b) * 0.29, r, { c: '#7ed063' }, 10); }
export function globeRing(g: Geo) { const p: [number, number][] = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2; p.push([0.56 + Math.cos(a) * 0.035, Math.sin(a) * 0.035]); } g.lathe(0, 0, 0, p, 36, { c: GOLD, m: 2 }); }
export function waterfalls(g: Geo) {
  const strip = (x: number, z: number, dx: number, dz: number, w: number, h: number, oy = 0) => { const n = 10; for (let i = 0; i < n; i++) { const f = (k: number): [number, number] => { const t = k / n; return [Math.min(0.5, t * 2.2) * 0.45 + 0.0, -(t ** 1.35) * h + 0.06 + oy]; }; const [o0, y0] = f(i), [o1, y1] = f(i + 1), ax = dz, az = -dx; const L = (o: number, y: number, s: number): V3 => [x + dx * o + ax * w * s, y, z + dz * o + az * w * s]; const q = (k: number) => ({ c: '#ffffff', m: 4, k }); g.quad(L(o1, y1, -1), L(o1, y1, 1), L(o0, y0, 1), L(o0, y0, -1), q(i / n), [0, (i + 1) * 0.3, 1, (i + 1) * 0.3, 1, i * 0.3, 0, i * 0.3]); } };
  strip(-1.6, 6.4, 0, 1, 0.42, 9); strip(6.4, -1.2, 1, 0, 0.42, 9); strip(-12.5, -12.0, 0.7, 0.7, 0.4, 6, -1.5);
}
export function scenery(g: Geo) {
  // 遠くの山
  for (let i = 0; i < 26; i++) { const a = -Math.PI * 0.75 + (i / 25 - 0.5) * 3.0 + rr(-0.05, 0.05), d = rr(56, 84), h = rr(8, 16), R = h * rr(0.6, 0.85); g.at([Math.cos(a) * d, -15, Math.sin(a) * d], rnd() * 6, 1, () => { const n = 12, jr = Array.from({ length: n }, () => rr(0.85, 1.15)); for (let k = 0; k < n; k++) { const j = (k + 1) % n, A = k / n * 6.283, B = (k + 1) / n * 6.283, at = (t: number, r: number, m: number): V3 => [Math.cos(t) * R * r * m, h * (1 - r), Math.sin(t) * R * r * m]; const c = mixc(hex('#5d8bb0'), hex('#4b9a7a'), rnd() * 0.7), z = 0.36; g.quad(at(B, 1, jr[j]), at(A, 1, jr[k]), at(A, z, jr[k]), at(B, z, jr[j]), { c }); g.tri(at(B, z, jr[j]), at(A, z, jr[k]), [0, h, 0], { c: '#f4faff' }); } }); }
  // 浮島
  const isl = (x: number, y: number, z: number, s: number, kind: number) => g.at([x, y, z], rnd() * 6, s, () => { rock(g, 2, 3, 2.4, 18); for (let i = 0; i < 6; i++) tree(g, rr(-1.2, 1.2), rr(-1.2, 1.2), rr(0.9, 1.5), i % 3); if (kind) { g.cyl(0, 0, 0, 0.42, 1.3, { c: '#fff5e2' }, 10, 0.3); g.cyl(0, 1.3, 0, 0.4, 0.4, { c: '#d9583f' }, 10, 0.02); } });
  isl(-14, -1.5, -13.5, 1.15, 1); isl(6, 2.6, -24, 1.2, 0); isl(-24, 3, -2, 1.1, 1); isl(-30, 4, -24, 1.6, 0); isl(14, 0, -22, 1, 1); isl(-9, -7, 6, 0.8, 0); isl(9, -8, 4, 0.7, 0); isl(3, -8, -14, 0.9, 1);
}
export function cloud(g: Geo) { const q = { c: '#ffffff', m: 3 } as any; q.c = [0.83, 0.865, 0.9]; for (let i = 0; i < 7; i++) g.ball(i * 0.55 - 1.6 + rr(-0.1, 0.1), rr(0, 0.25), rr(-0.4, 0.4), rr(0.4, 0.8) * (1 - Math.abs(i - 3) * 0.13), q, 12, 0.72); }

// ---- マス ----
export function plinth(g: Geo) {
  g.slab(0, 0, 1.04, 1.54, 0.1, [[0.12, 0], [0.34, 0], [0.38, 0.04]], { c: '#ffffff' }, { c: '#ffffff' });
  g.slab(0, -0.36, 0.9, 0.74, 0.08, [[0.375, 0], [0.4, 0.02]], { c: [0.86, 0.86, 0.86] }, { c: [0.93, 0.93, 0.93] });
}
export function plate(g: Geo, i: number) {
  const t = TILES[i], cx = (i % 8) / 8, cy = 1 - (Math.floor(i / 8) + 1) / 4, u = 1 / 8, v = 1 / 4, e = 0.004;
  if (t.kind === 'land') { g.box(0, 0.36, 0.115, 0.96, 0.05, 0.13, { c: GROUP[t.color] }); const y = 0.395, w = 0.48, z0 = 0.2, z1 = 0.73, h = v * 0.552; g.quad([-w, y, z1], [w, y, z1], [w, y, z0], [-w, y, z0], { c: '#ffffff', m: 5 }, [cx + e, cy + e, cx + u - e, cy + e, cx + u - e, cy + h, cx + e, cy + h]); return; }
  if (t.kind === 'spot') { g.box(0, 0.36, 0.115, 0.96, 0.05, 0.13, { c: SPOT_C }); const y = 0.395, w = 0.48, z0 = 0.2, z1 = 0.73, h = v * 0.552; g.quad([-w, y, z1], [w, y, z1], [w, y, z0], [-w, y, z0], { c: '#ffffff', m: 5 }, [cx + e, cy + e, cx + u - e, cy + e, cx + u - e, cy + h, cx + e, cy + h]); return; }
  const corner = isCorner(i), w = corner ? 0.7 : 0.48, y = 0.39;
  if (corner) g.slab(0, 0, 1.52, 1.52, 0.22, [[0.12, 0], [0.34, 0], [0.38, 0.04]], { c: { start: '#ff8a3d', sky: '#4aa8f0', fest: '#e8527f', onsen: '#3fb59b' }[t.kind as string]! }); else g.slab(0, 0, 1.04, 1.54, 0.1, [[0.12, 0], [0.34, 0], [0.38, 0.04]], { c: t.kind === 'game' ? '#1d9fd8' : '#6b58d6' });
  g.rot([0, 0, 0], [0, corner ? Math.PI / 4 : 0, 0], () => { const zz = corner ? 0 : 0.2, W = corner ? w * 0.82 : w; g.quad([-W, y, zz + W], [W, y, zz + W], [W, y, zz - W], [-W, y, zz - W], { c: '#ffffff', m: 7 }, [cx, cy, cx + u, cy, cx + u, cy + v, cx, cy + v]); });
}
export function props(g: Geo) {
  const C = (i: number, f: () => void) => g.at(tilePos(i), 0, 1, f);
  C(0, () => g.rot([0, 0.38, 0], [0, Math.PI / 4, 0], () => { for (const s of [-1, 1]) { g.cyl(s * 0.82, 0, -0.42, 0.06, 1.05, { c: '#ffffff' }, 10); g.ball(s * 0.82, 1.12, -0.42, 0.1, { c: GOLD, m: 2 }, 10); } g.box(0, 0.82, -0.42, 1.62, 0.26, 0.07, { c: '#ee4b3f' }); for (let i = 0; i < 8; i++) g.box(-0.7 + i * 0.2, 0.82, -0.38, 0.1, 0.07, 0.03, { c: i % 2 ? '#fff' + 'fff' : '#1d2b53' }); }));
  C(2 * SIDE, () => g.rot([0, 0.38, 0], [0, Math.PI / 4, 0], () => { for (const s of [-1, 1]) g.cyl(s * 0.72, 0, -0.5, 0.045, 1.0, { c: '#8a5a38' }, 8); for (let i = 0; i < 6; i++) { const x = -0.6 + i * 0.24, y = 0.9 - Math.sin((i + 0.5) / 6 * Math.PI) * 0.2; g.ball(x, y, -0.5, 0.1, { c: ['#ff5a4d', '#ffc83d', '#4db8f0'][i % 3], m: 3 }, 10, 1.15); } }));
  C(3 * SIDE, () => { g.cyl(0, 0.37, -0.32, 0.42, 0.06, { c: '#9b8d7a' }, 18); g.cyl(0, 0.43, -0.32, 0.34, 0.012, { c: '#9fe6ee', m: 3 }, 18); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; g.ball(Math.cos(a) * 0.4, 0.42, -0.32 + Math.sin(a) * 0.4, rr(0.08, 0.12), { c: ['#8d8174', '#a59a8b'][i % 2] }, 7, 0.8); } });
  C(SIDE, () => { g.cyl(-0.34, 0.37, -0.34, 0.36, 0.05, { c: '#ffffff' }, 24); g.cyl(-0.34, 0.42, -0.34, 0.27, 0.01, { c: '#2c7fd0' }, 24); });
}
export function balloon(g: Geo) { const p: [number, number][] = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; p.push([Math.max(0.001, Math.cos(a) * 0.55 * (a < 0 ? 1 - (-a / 1.57) ** 2 * 0.25 : 1)), Math.sin(a) * 0.62]); } for (let k = 0; k < 8; k++) { const save = g.v.length; g.lathe(0, 1.2, 0, p, 32, { c: k % 2 ? '#ff5f4d' : '#fff3d6' }); const v = g.v.splice(save); for (let i = 0; i < v.length; i += 39) { const ax = (v[i] + v[i + 13] + v[i + 26]) / 3, az = (v[i + 2] + v[i + 15] + v[i + 28]) / 3; let t = Math.atan2(az, ax); if (t < 0) t += Math.PI * 2; if (Math.floor(t / (Math.PI / 4)) === k) for (let j = 0; j < 39; j++) g.v.push(v[i + j]); } } g.box(0, 0.2, 0, 0.26, 0.2, 0.26, { c: '#a86f3c' }); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.cyl(x * 0.11, 0.38, z * 0.11, 0.01, 0.36, { c: '#6d4a2c' }, 4); }
export function crystal(g: Geo) { const q = (c: string) => ({ c, m: 2 }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = (i + 1) / 6 * 6.283, A: V3 = [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], B: V3 = [Math.cos(b) * 0.2, 0, Math.sin(b) * 0.2]; g.tri(B, A, [0, 0.3, 0], q(i % 2 ? '#b9a5ff' : '#8f78ff')); g.tri(A, B, [0, -0.3, 0], q(i % 2 ? '#7a62f0' : '#a48fff')); } }

// ---- 名所の建物（4種、いつも盤に立っている） ----
export function spotModel(g: Geo, k: number) {
  const W = { c: '#fff8ea' }, R = { c: '#e2504a' }, B = { c: '#3d8fe0' }, Y = { c: '#ffd23d', m: 3 };
  g.slab(0, 0, 0.86, 0.62, 0.05, [[0, 0], [0.05, 0.02]], { c: '#d8c49a' }, { c: '#e8d7ae' });
  if (k === 0) { // 風車
    g.cyl(0, 0.05, 0, 0.2, 0.62, W, 12, 0.13); g.cyl(0, 0.67, 0, 0.17, 0.14, R, 12, 0.01); g.box(0, 0.05, 0.17, 0.1, 0.16, 0.04, { c: '#8a5a38' });
    g.rot([0, 0.62, 0.2], [0, 0, 0.35], () => { for (let i = 0; i < 4; i++) g.rot([0, 0, 0], [0, 0, i * Math.PI / 2], () => g.box(0, 0.26, 0, 0.11, 0.48, 0.02, { c: i % 2 ? '#fff' : '#f3d7a2' })); g.ball(0, 0, 0.02, 0.05, Y, 8); });
  } else if (k === 1) { // 灯台
    for (let j = 0; j < 4; j++) g.cyl(0, 0.05 + j * 0.2, 0, 0.17 - j * 0.02, 0.2, j % 2 ? W : R, 14, 0.15 - j * 0.02);
    g.cyl(0, 0.85, 0, 0.13, 0.05, { c: '#555c6b' }, 14); g.cyl(0, 0.9, 0, 0.09, 0.14, Y, 14); g.cyl(0, 1.04, 0, 0.12, 0.08, R, 14, 0.01);
  } else if (k === 2) { // 虹の滝
    g.box(0, 0.05, -0.12, 0.6, 0.5, 0.18, { c: '#9a8c78' }); g.box(0, 0.05, -0.02, 0.24, 0.48, 0.04, { c: '#9fe3ff', m: 3 }); g.cyl(0, 0.05, 0.14, 0.26, 0.04, { c: '#7fd2f5', m: 3 }, 16);
    ['#ff5a4d', '#ffb02e', '#ffe14d', '#5cd15a', '#3d8fe0', '#8a5ad6'].forEach((c, j) => g.rot([0, 0.12, -0.1], [Math.PI / 2, 0, 0], () => { const r = 0.46 - j * 0.045; for (let a = 0; a < 12; a++) { const t0 = a / 12 * Math.PI, t1 = (a + 1) / 12 * Math.PI; const A: V3 = [Math.cos(t1) * r, 0, -Math.sin(t1) * r], B2: V3 = [Math.cos(t0) * r, 0, -Math.sin(t0) * r], C2: V3 = [Math.cos(t0) * (r - 0.045), 0, -Math.sin(t0) * (r - 0.045)], D: V3 = [Math.cos(t1) * (r - 0.045), 0, -Math.sin(t1) * (r - 0.045)]; g.quad(A, B2, C2, D, { c, m: 3 }); g.quad(D, C2, B2, A, { c, m: 3 }); } }));
  } else { // 星見の塔
    g.cyl(0, 0.05, 0, 0.22, 0.5, { c: '#6a5acd' }, 8, 0.16); g.cyl(0, 0.55, 0, 0.2, 0.06, W, 16); g.ball(0, 0.61, 0, 0.17, { c: '#b9d6ff', m: 2 }, 14, 1, 0);
    g.rot([0, 0.95, 0], [0, 0, 0], () => { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 1.5708, b = (i + 0.5) / 5 * 6.283 + 1.5708, c2 = (i + 1) / 5 * 6.283 + 1.5708; g.tri([0, 0, 0.03], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], [Math.cos(b) * 0.07, Math.sin(b) * 0.07, 0], Y); g.tri([0, 0, 0.03], [Math.cos(b) * 0.07, Math.sin(b) * 0.07, 0], [Math.cos(c2) * 0.17, Math.sin(c2) * 0.17, 0], Y); } });
  }
}
/** 名所の持ち主の旗 */
export function spotFlag(g: Geo) { g.cyl(0, 0, 0, 0.018, 0.62, { c: '#ffffff' }, 6); g.box(0.12, 0.44, 0, 0.22, 0.15, 0.02, { c: '#ffffff' }); g.ball(0, 0.63, 0, 0.035, { c: GOLD, m: 2 }, 8); }

// ---- 建物：下から順に積む部品の一覧 ----
export function buildingParts(level: number, group: number, skin?: LandStyle): ((g: Geo) => void)[] {
  const c = GROUP[group], st = level === 4 && skin ? skin.st : group % 4, GOLD = level === 4 && skin ? skin.metal : '#e9b13a';
  if (level === 0) return [g => { g.cyl(0, 0, 0, 0.03, 0.62, { c: '#ffffff' }, 8); g.ball(0, 0.64, 0, 0.05, { c: GOLD, m: 2 }, 8); }, g => { g.box(0.2, 0.36, 0, 0.38, 0.24, 0.03, { c: '#ffffff', m: 0 }); }];
  if (level === 1) {
    const wall = ['#fff1da', '#f7e3d3', '#eaf3f7', '#f6f0e0'][st];
    return [g => { g.box(0, 0, 0, 0.74, 0.06, 0.64, { c: '#cbbfa6' }); g.box(0, 0.06, 0, 0.66, 0.3, 0.54, { c: wall, m: 1, k: 1 + group, uv: [4, 1] }); g.box(0.0, 0.06, 0.28, 0.13, 0.2, 0.03, { c: '#8a5a38' }); g.box(0, 0.28, 0.31, 0.24, 0.025, 0.1, { c }); },
      g => { g.box(0, 0.36, 0, 0.66, 0.27, 0.54, { c: wall, m: 1, k: 2 + group, uv: [4, 1] }); g.box(0, 0.35, 0, 0.7, 0.03, 0.58, { c: '#ffffff' }); },
      g => { const y = 0.63, h = 0.28, w = 0.4, d = 0.34; g.quad([-w, y, d], [w, y, d], [w, y + h, 0], [-w, y + h, 0], { c }); g.quad([w, y, -d], [-w, y, -d], [-w, y + h, 0], [w, y + h, 0], { c }); g.tri([w, y, d], [w, y, -d], [w, y + h, 0], { c: wall }); g.tri([-w, y, -d], [-w, y, d], [-w, y + h, 0], { c: wall }); g.box(0.2, y + 0.08, -0.1, 0.09, 0.28, 0.09, { c: '#b0563f' }); }];
  }
  if (level === 2) {
    const wall = ['#e8edf2', '#f3ead9', '#d8e6ee', '#efe1dc'][st];
    return [g => { g.box(0, 0, 0, 0.78, 0.07, 0.68, { c: '#b9bec8' }); g.box(0, 0.07, 0, 0.72, 0.2, 0.62, { c: '#45536b', m: 1, k: 4 + group, uv: [5, 1] }); g.box(0, 0.25, 0.03, 0.76, 0.035, 0.7, { c }); },
      ...[0, 1, 2].map(n => (g: Geo) => { g.box(0, 0.285 + n * 0.3, 0, 0.62, 0.3, 0.54, { c: wall, m: 1, k: 5 + n + group, uv: [5, 2] }); g.box(0, 0.275 + n * 0.3, 0, 0.64, 0.02, 0.56, { c: '#ffffff' }); }),
      g => { g.box(0, 1.185, 0, 0.66, 0.05, 0.58, { c: '#8d97a8' }); g.box(-0.12, 1.235, -0.06, 0.24, 0.12, 0.22, { c: '#c4ccd6' }); g.cyl(0.18, 1.235, 0.08, 0.08, 0.16, { c }, 12); g.cyl(0.18, 1.395, 0.08, 0.09, 0.06, { c: '#ffffff' }, 12, 0.01); }];
  }
  if (level === 3) {
    const wall = ['#36597f', '#4a5f78', '#2f6a80', '#51587e'][st];
    const tier = (y: number, h: number, w: number, n: number) => (g: Geo) => { g.box(0, y, 0, w, h, w * 0.92, { c: wall, m: 1, k: n * 1.7 + group, uv: [Math.round(w * 10), Math.round(h * 9)] }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * w / 2, y, sz * w * 0.46, 0.04, h + 0.02, 0.04, { c: '#dfe6ee', m: 2 }); g.box(0, y + h - 0.01, 0, w + 0.05, 0.035, w * 0.92 + 0.05, { c, m: 0 }); };
    return [g => { g.box(0, 0, 0, 0.8, 0.07, 0.72, { c: '#9aa4b4' }); g.box(0, 0.07, 0, 0.74, 0.2, 0.66, { c: '#2b3650', m: 1, k: 3, uv: [6, 1] }); g.box(0, 0.27, 0, 0.78, 0.03, 0.7, { c: '#dfe6ee', m: 2 }); },
      tier(0.3, 0.5, 0.64, 1), tier(0.8, 0.45, 0.58, 2), tier(1.25, 0.42, 0.48, 3), tier(1.67, 0.34, 0.36, 4),
      g => { g.cyl(0, 2.02, 0, 0.1, 0.16, { c: '#dfe6ee', m: 2 }, 8, 0.05); g.cyl(0, 2.18, 0, 0.018, 0.42, { c: '#eef2f6' }, 6); g.ball(0, 2.62, 0, 0.05, { c: '#ff2d2d', m: 6, k: group * 0.13 }, 8); }];
  }
  const wall = skin?.wall ?? ['#1f4f86', '#27406f', '#1d5f7a', '#3a3f7c'][st];
  const tier = (y: number, h: number, w: number, n: number) => (g: Geo) => {
    if (st === 1 || st === 3) g.cyl(0, y, 0, w * 0.56, h, { c: wall, m: 1, k: n + group, uv: [16, Math.round(h * 9)] }, 16, w * 0.54, { c: GOLD, m: 2 }); else g.box(0, y, 0, w, h, w, { c: wall, m: 1, k: n + group, uv: [Math.round(w * 11), Math.round(h * 9)] });
    const k = 8; for (let i = 0; i < k; i++) { const a = (i + 0.5) / k * 6.283, R = st === 1 || st === 3 ? w * 0.57 : 0; if (R) g.box(Math.cos(a) * R, y, Math.sin(a) * R, 0.04, h, 0.04, { c: GOLD, m: 2 }); } if (!(st === 1 || st === 3)) for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * w / 2, y, sz * w / 2, 0.06, h + 0.03, 0.06, { c: GOLD, m: 2 });
    g.slab(0, 0, w + 0.14, w + 0.14, st % 2 ? 0.4 : 0.06, [[y + h - 0.03, 0.03], [y + h, 0], [y + h + 0.04, 0]], { c: GOLD, m: 2 });
  };
  const crown: ((g: Geo) => void)[] = [
    g => { g.cyl(0, 2.42, 0, 0.2, 0.75, { c: GOLD, m: 2 }, 8, 0.015); g.ball(0, 2.5, 0, 0.14, { c: '#fff0b0', m: 3 }, 10); },
    g => { g.ball(0, 2.42, 0, 0.26, { c: GOLD, m: 2 }, 16, 1.1, 0); g.cyl(0, 2.68, 0, 0.03, 0.4, { c: GOLD, m: 2 }, 6, 0.01); },
    g => { for (let i = 0; i < 4; i++) { g.cyl(0, 2.42 + i * 0.17, 0, 0.36 - i * 0.07, 0.1, { c }, 4, 0.2 - i * 0.045); g.cyl(0, 2.5 + i * 0.17, 0, 0.16 - i * 0.03, 0.1, { c: '#fff3d6' }, 8); } g.cyl(0, 3.08, 0, 0.03, 0.3, { c: GOLD, m: 2 }, 6, 0.005); },
    g => { const p: [number, number][] = []; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + i / 8 * Math.PI * 2; p.push([0.33 + Math.cos(a) * 0.04, Math.sin(a) * 0.04]); } g.lathe(0, 2.6, 0, p, 28, { c: GOLD, m: 2 }); g.ball(0, 2.66, 0, 0.2, { c: '#ffe9a0', m: 3 }, 14); g.cyl(0, 2.85, 0, 0.025, 0.3, { c: GOLD, m: 2 }, 6, 0.005); }];
  return [g => { g.slab(0, 0, 0.86, 0.8, 0.08, [[0, 0], [0.08, 0], [0.1, 0.02]], { c: GOLD, m: 2 }, { c: '#f4ead0' }); g.box(0, 0.1, 0, 0.76, 0.22, 0.7, { c: '#22304f', m: 1, k: 7, uv: [7, 1] }); g.box(0, 0.32, 0, 0.8, 0.04, 0.74, { c: GOLD, m: 2 }); for (const s of [-1, 1]) g.cyl(s * 0.2, 0.08, 0.38, 0.035, 0.26, { c: GOLD, m: 2 }, 8); },
    tier(0.36, 0.62, 0.64, 1), tier(0.98, 0.55, 0.56, 2), tier(1.53, 0.5, 0.46, 3), tier(2.03, 0.36, 0.34, 4), crown[st],
    g => { g.ball(0, st === 0 ? 3.2 : st === 1 ? 3.1 : st === 2 ? 3.4 : 3.18, 0, 0.05, { c: '#ff2d2d', m: 6, k: group * 0.13 }, 8); for (const s of [-1, 1]) g.ball(s * 0.3, 1.02, 0.3, 0.03, { c: '#ffffff', m: 6, k: 0.5 }, 6); }];
}
export const topOf = (level: number) => [0.7, 0.95, 1.45, 2.65, 3.3][level];
export function crane(g: Geo) { const q = { c: '#ffb521' }; g.box(0, 0, 0, 0.2, 0.06, 0.2, { c: '#59606e' }); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.box(x * 0.05, 0, z * 0.05, 0.022, 2.6, 0.022, q); for (let i = 0; i < 13; i++) g.box(0, 0.1 + i * 0.2, 0, 0.12, 0.018, 0.12, q); g.box(0, 2.52, 0, 0.16, 0.14, 0.16, { c: '#e2504a' }); }
export function craneArm(g: Geo) { const q = { c: '#ffb521' }; g.box(0.32, 0, 0, 1.15, 0.025, 0.07, q); g.box(0.32, 0.09, 0, 1.15, 0.02, 0.02, q); for (let i = 0; i < 7; i++) g.box(-0.2 + i * 0.18, 0, 0, 0.018, 0.1, 0.03, q); g.box(-0.22, -0.1, 0, 0.14, 0.13, 0.12, { c: '#59606e' }); g.box(0.68, -0.5, 0, 0.01, 0.5, 0.01, { c: '#333' + '333' }); g.box(0.68, -0.58, 0, 0.1, 0.08, 0.1, { c: '#d9dee6' }); }

// ---- キャラクター ----
export function pawnBody(g: Geo, ch: CharId, k: Look) {
  const tm = k.shine ? 2 : 0;
  g.lathe(0, 0.06, 0, [[0.15, 0], [0.19, 0.03], [0.18, 0.12], [0.13, 0.3], [0.1, 0.37]], 18, { c: k.cloth });
  // 足と腕は別の部品（歩く・喜怒哀楽で動かす）。襟と腰まわりで服らしく
  g.lathe(0, 0.335, 0, [[0.135, 0], [0.12, 0.035], [0.085, 0.05]], 18, { c: k.trim });
  if (ch === 'riri' || ch === 'koto') g.lathe(0, 0.05, 0, [[0.215, 0], [0.205, 0.03], [0.16, 0.12], [0.14, 0.14]], 20, { c: ch === 'riri' ? k.trim : k.cloth });
  else g.lathe(0, 0.15, 0, [[0.182, 0], [0.182, 0.03], [0.175, 0.035]], 18, { c: ch === 'gen' ? '#e8b23d' : '#5b4636' });
  if (ch === 'haru') { g.box(0, 0.2, 0.15, 0.2, 0.035, 0.05, { c: k.trim }); g.cyl(0.21, 0.1, 0.1, 0.028, 0.24, { c: '#fdfdfd' }, 8); }
  if (ch === 'riri') { g.box(0, 0.22, 0.17, 0.12, 0.09, 0.06, { c: '#333844' }); g.cyl(0, 0.24, 0.19, 0.035, 0.03, { c: '#9fd4ff', m: 2 }, 10); }
  if (ch === 'sora') { g.lathe(0, 0.37, 0, [[0.09, -0.02], [0.15, 0], [0.15, 0.05], [0.09, 0.07]], 16, { c: k.trim }); g.rot([-0.08, 0.36, -0.12], [0.5, 0, 0.3], () => g.box(0, -0.2, 0, 0.09, 0.22, 0.03, { c: k.trim })); g.box(0, 0.12, 0.16, 0.16, 0.03, 0.04, { c: '#6b4426' }); }
  if (ch === 'koto') { g.lathe(0, 0.2, 0, [[0.165, 0], [0.155, 0.1]], 16, { c: k.trim, m: tm }); g.box(0, 0.2, -0.17, 0.16, 0.12, 0.07, { c: k.trim }); for (const s of [-1, 1]) g.ball(s * 0.19, 0.2, 0.04, 0.085, { c: k.cloth }, 8, 1.5); }
  if (ch === 'mogu') { g.box(0, 0.08, 0.165, 0.05, 0.26, 0.04, { c: k.trim }); g.box(0.1, 0.2, 0.14, 0.07, 0.07, 0.04, { c: '#ffffff' }); g.cyl(0.11, 0.24, 0.16, 0.012, 0.08, { c: '#e2504a' }, 6); for (const y of [0.13, 0.22, 0.3]) g.ball(0, y, 0.19, 0.016, { c: '#f5a700', m: 2 }, 6); }
  if (ch === 'gen') { g.box(0, 0.1, 0.15, 0.05, 0.24, 0.05, { c: k.trim, m: tm }); g.lathe(0, 0.17, 0, [[0.175, 0], [0.165, 0.04]], 16, { c: '#e8b23d' }); }
}
/** 腕：肩を原点にして下へ垂らす。s=1 が右腕 */
export function pawnArm(g: Geo, s: number, k: Look) { g.ball(s * 0.02, -0.06, 0, 0.06, { c: k.cloth }, 8, 1.5); g.ball(s * 0.03, -0.14, 0.03, 0.045, { c: k.skin }, 8); }
export const ARM_AT = (s: number): V3 => [s * 0.17, 0.3, 0.0];
/** 足：腰を原点に。歩くと前後にふる */
export function pawnLeg(g: Geo, k: Look) { g.cyl(0, -0.06, 0, 0.035, 0.06, { c: k.skin }, 8); g.ball(0, -0.065, 0.03, 0.068, { c: '#3a2c28' }, 10, 0.72); g.ball(0, -0.04, 0.05, 0.03, { c: '#fff' }, 6, 0.5); }
export const LEG_AT = (s: number): V3 => [s * 0.072, 0.11, 0];
export function pawnHead(g: Geo, ch: CharId, k: Look) {
  const H = { c: k.hair }, tm = k.shine ? 2 : 0;
  g.ball(0, 0, 0, 0.23, { c: k.skin }, 20, 0.95);
  // 前髪（帽子の人は少なめ）
  if (ch !== 'haru' && ch !== 'gen') for (const [x, y, r] of [[-0.13, 0.155, 0.075], [-0.05, 0.185, 0.08], [0.045, 0.188, 0.08], [0.13, 0.16, 0.072]] as const) g.ball(x, y, 0.145, r, { c: k.hair }, 10, 0.8);
  // 顔の絵を貼る面
  const row = FACE_ROWS.indexOf(ch), n = 8, R = 0.234; const P = (u: number, v: number): V3 => { const a = (u - 0.5) * 2.0, b = (v - 0.52) * 1.75; return [Math.sin(a) * Math.cos(b) * R, Math.sin(b) * R * 0.95, Math.cos(a) * Math.cos(b) * R]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i / n, b = (i + 1) / n, c = j / n, d = (j + 1) / n, U = (x: number) => x / 4, V = (y: number) => 1 - (row + 1 - y) / 6; g.quad(P(a, c), P(b, c), P(b, d), P(a, d), { c: '#ffffff', m: 7 }, [U(a), V(c), U(b), V(c), U(b), V(d), U(a), V(d)]); }
  if (ch === 'haru') { g.rot([0, 0.02, -0.03], [-0.15, 0, 0], () => g.ball(0, 0, 0, 0.243, H, 16, 0.95, 0.1)); g.rot([0, 0.06, -0.01], [-0.12, 0, 0], () => { g.ball(0, 0.02, 0, 0.25, { c: k.trim, m: tm }, 18, 0.9, 0.12); g.cyl(0, 0.03, 0.05, 0.28, 0.025, { c: k.trim, m: tm }, 18); g.box(0, 0.1, 0, 0.05, 0.15, 0.42, { c: '#ffe28a' }); }); }
  if (ch === 'riri') { g.rot([0, 0.0, -0.045], [-0.25, 0, 0], () => g.ball(0, 0.015, 0, 0.25, H, 18, 1.0, -0.1)); for (const s of [-1, 1]) g.ball(s * 0.19, -0.06, -0.02, 0.1, H, 10, 1.5); g.rot([0.05, 0.17, -0.02], [-0.1, 0, -0.25], () => { g.ball(0, 0.03, 0, 0.24, { c: k.trim }, 18, 0.45); g.cyl(0, 0.12, 0, 0.018, 0.06, { c: k.trim }, 6); }); }
  if (ch === 'sora') { for (const s of [-1, 1]) { g.ball(s * 0.2, -0.04, 0.03, 0.075, H, 8, 1.2); g.ball(s * 0.225, -0.02, -0.02, 0.075, { c: '#6b4426' }, 8, 1.5); } g.rot([0, 0.03, -0.03], [-0.18, 0, 0], () => g.ball(0, 0, 0, 0.246, { c: '#7d5230' }, 18, 0.98, 0.18)); for (const s of [-1, 1]) g.rot([s * 0.085, 0.14, 0.195], [1.15, 0, 0], () => { g.cyl(0, 0, 0, 0.07, 0.04, { c: '#d9a441', m: 2 }, 14); g.cyl(0, 0.035, 0, 0.052, 0.012, { c: '#8fd8ff', m: 2 }, 14); }); }
  if (ch === 'koto') { g.rot([0, 0.0, -0.04], [-0.28, 0, 0], () => g.ball(0, 0.015, 0, 0.249, H, 18, 1.0, -0.15)); for (const s of [-1, 1]) g.ball(s * 0.2, -0.03, 0.05, 0.06, H, 8, 1.7); g.ball(0, 0.26, -0.08, 0.12, H, 12); g.rot([0.02, 0.27, -0.05], [0, 0, 1.0], () => g.cyl(0, -0.2, 0, 0.014, 0.4, { c: '#e9b13a', m: 2 }, 6)); g.ball(0.17, 0.2, 0.1, 0.055, { c: k.trim }, 8); g.ball(0.21, 0.16, 0.09, 0.035, { c: '#ff8fb0' }, 6); }
  if (ch === 'mogu') { for (const s of [-1, 1]) { g.ball(s * 0.21, 0.02, -0.04, 0.11, H, 8); g.ball(s * 0.2, 0.13, -0.06, 0.1, H, 8); g.ball(s * 0.16, -0.1, -0.1, 0.1, H, 8); } g.rot([0, 0.02, -0.06], [-0.35, 0, 0], () => g.ball(0, 0, 0, 0.24, H, 14, 0.95, 0.15)); for (const [x, y, r] of [[0, 0.24, 0.1], [-0.09, 0.22, 0.09], [0.1, 0.23, 0.08]] as const) g.ball(x, y, -0.02, r, H, 8); g.cyl(0.03, 0.3, -0.02, 0.012, 0.1, { c: '#8a94a6' }, 6); g.ball(0.03, 0.42, -0.02, 0.035, { c: '#ffe14d', m: 3 }, 8); }
  if (ch === 'gen') { g.rot([0, 0.02, -0.03], [-0.2, 0, 0], () => g.ball(0, 0, 0, 0.242, H, 16, 0.92, 0.22)); const p: [number, number][] = []; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + i / 8 * 6.283; p.push([0.235 + Math.cos(a) * 0.03, Math.sin(a) * 0.03]); } g.rot([0, 0.075, 0], [-0.1, 0, 0], () => g.lathe(0, 0, 0, p, 22, { c: k.trim })); g.rot([0.12, 0.13, 0.19], [0, 0, -0.6], () => g.ball(0, 0, 0, 0.05, { c: k.trim }, 8, 1.5)); for (const s of [-1, 1]) g.ball(s * 0.23, -0.02, 0, 0.05, { c: k.skin }, 8); }
}
export const FACE_ROWS: CharId[] = ['haru', 'riri', 'gen', 'sora', 'koto', 'mogu'];
export function pawnBase(g: Geo) { g.lathe(0, 0, 0, [[0.2, 0], [0.24, 0.015], [0.24, 0.05], [0.2, 0.065], [0.001, 0.065]], 22, { c: '#ffffff' }, false); }
export function die(g: Geo, style = '') {
  const D = DICE[style] ?? DICE[''], q = { c: D.c, m: D.m ?? 0 }; g.slab(0, 0, 1, 1, 0.16, [[-0.5, 0.09], [-0.41, 0], [0.41, 0], [0.5, 0.09]], q, q, 3); g.rot([0, 0, 0], [Math.PI, 0, 0], () => g.slab(0, 0, 0.82, 0.82, 0.1, [[0.499, 0], [0.5, 0]], q, q, 3));
  const L: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] };
  const F: Record<number, V3> = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 2: [Math.PI / 2, 0, 0], 5: [-Math.PI / 2, 0, 0], 3: [0, 0, -Math.PI / 2], 4: [0, 0, Math.PI / 2] };
  for (const n in F) g.rot([0, 0, 0], F[n], () => { for (const [x, z] of L[n]) g.cyl(x * 0.24, 0.5, z * 0.24, +n === 1 ? 0.15 : 0.1, 0.012, { c: +n === 1 ? D.one : D.pip, m: D.glow ? 3 : 0 }, 14); });
}
/** 出目nを上に向ける回転 */
export const dieUp: Record<number, V3> = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2] };

// ---- 画像（マスの文字、顔） ----
export function labelAtlas(): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const x = cv.getContext('2d')!; const F = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Noto Sans CJK JP",sans-serif';
  TILES.forEach((t, i) => {
    x.save(); x.translate((i % 8) * 256, Math.floor(i / 8) * 256); x.beginPath(); x.rect(0, 0, 256, 256); x.clip(); x.textAlign = 'center'; x.textBaseline = 'middle';
    if (t.kind === 'land') {
      x.fillStyle = '#ffffff'; x.fillRect(0, 114, 256, 142); x.fillStyle = '#1d2b53'; let fs = 60; do { x.font = `800 ${fs}px ${F}`; fs -= 2; } while (x.measureText(t.name).width > 238); x.fillText(t.name, 128, 166); x.fillStyle = '#6a7596'; x.font = `800 38px ${F}`; x.fillText(`${t.price}万`, 128, 222);
    } else if (t.kind === 'spot') {
      x.fillStyle = '#fff7e0'; x.fillRect(0, 114, 256, 142); x.fillStyle = '#7a4a00'; let fs = 56; do { x.font = `800 ${fs}px ${F}`; fs -= 2; } while (x.measureText(t.name).width > 238); x.fillText(t.name, 128, 164); x.fillStyle = '#c27a00'; x.font = `800 34px ${F}`; x.fillText(`★名所 ${t.price}万`, 128, 222);
    } else if (t.kind === 'game') {
      // 雲とカミナリの絵
      x.fillStyle = '#ffffff'; x.strokeStyle = '#0d6fa3'; x.lineWidth = 8; x.beginPath(); x.moveTo(60, 170); x.bezierCurveTo(20, 170, 20, 118, 58, 116); x.bezierCurveTo(62, 74, 116, 66, 132, 96); x.bezierCurveTo(160, 78, 200, 96, 196, 124); x.bezierCurveTo(232, 126, 232, 170, 196, 170); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#ffd21f'; x.strokeStyle = '#a86e00'; x.lineWidth = 6; x.lineJoin = 'round'; x.beginPath(); x.moveTo(140, 118); x.lineTo(104, 168); x.lineTo(130, 168); x.lineTo(114, 214); x.lineTo(164, 152); x.lineTo(136, 152); x.lineTo(152, 118); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#fff'; x.font = `800 30px ${F}`; x.lineWidth = 8; x.strokeStyle = '#0d6fa3'; x.strokeText('ミニゲーム', 128, 238); x.fillText('ミニゲーム', 128, 238);
    } else if (t.kind === 'event') { x.fillStyle = '#8b79ee'; x.beginPath(); x.arc(128, 150, 92, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = `800 130px ${F}`; x.fillText('？', 128, 158); }
    else {
      x.fillStyle = 'rgba(255,255,255,1)'; x.font = `800 ${t.kind === 'start' ? 74 : 46}px ${F}`; x.lineJoin = 'round';
      const draw = (s: string, y: number, c: string) => { x.lineWidth = 14; x.strokeStyle = c; x.strokeText(s, 128, y); x.fillStyle = '#fff'; x.fillText(s, 128, y); };
      if (t.kind === 'start') { draw('START', 110, '#b34a0d'); x.font = `800 36px ${F}`; draw(`給料 ${RULES.salary}万`, 182, '#b34a0d'); }
      if (t.kind === 'sky') { draw('スカイ', 152, '#12579c'); draw('ポート', 204, '#12579c'); }
      if (t.kind === 'fest') { draw('フェス', 110, '#a01f4c'); draw('広場', 166, '#a01f4c'); }
      if (t.kind === 'onsen') { draw('雲の', 150, '#116a58'); draw('温泉', 206, '#116a58'); }
    } x.restore();
  }); return cv;
}
export type Mood = 'normal' | 'blink' | 'happy' | 'sad';
export const MOODS: Mood[] = ['normal', 'blink', 'happy', 'sad'];
export function faceAtlas(): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1536; const x = cv.getContext('2d')!;
  FACE_ROWS.forEach((ch, r) => MOODS.forEach((m, c) => {
    x.save(); x.translate(c * 256, r * 256); x.lineCap = 'round'; const E = 62, ey = 128, ink = '#2a1c1c';
    for (const s of [-1, 1]) {
      const cx = 128 + s * E; x.strokeStyle = x.fillStyle = ink; x.lineWidth = 11;
      if (m === 'blink') { x.beginPath(); x.moveTo(cx - 20, ey + 6); x.lineTo(cx + 20, ey + 6); x.stroke(); }
      else if (m === 'happy') { x.beginPath(); x.arc(cx, ey + 12, 22, Math.PI * 1.12, Math.PI * 1.88); x.stroke(); }
      else { x.beginPath(); x.ellipse(cx, ey, ch === 'gen' ? 15 : 18, ch === 'gen' ? 20 : 27, 0, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(cx + 6, ey - 10, 8, 0, 7); x.fill(); if (ch === 'riri' || ch === 'koto') { x.lineWidth = 8; x.beginPath(); x.moveTo(cx + s * 14, ey - 20); x.lineTo(cx + s * 30, ey - 30); x.stroke(); } if (m === 'sad') { x.fillStyle = '#7fd0ff'; x.beginPath(); x.ellipse(cx + s * 12, ey + 42, 8, 13, 0, 0, 7); x.fill(); } }
      x.strokeStyle = CH[ch].hair; x.lineWidth = ch === 'gen' ? 16 : 9; x.beginPath(); const t = m === 'sad' ? 14 : m === 'happy' ? 4 : ch === 'gen' ? 2 : 7; x.moveTo(cx - s * 20, ey - 48 - t); x.lineTo(cx + s * 20, ey - 48 + t * 0.6); x.stroke();
      x.fillStyle = '#ff9a9a'; x.globalAlpha = 1; if (ch === 'mogu') { x.strokeStyle = '#4a4458'; x.lineWidth = 10; x.beginPath(); x.arc(cx, ey, 42, 0, 7); x.stroke(); x.beginPath(); x.moveTo(128 + s * 14, ey - 4); x.lineTo(128 + s * 22, ey - 4); x.stroke(); } if (ch !== 'gen' && ch !== 'mogu') { x.beginPath(); x.ellipse(cx + s * 18, ey + 46, 17, 10, 0, 0, 7); x.fill(); }
    }
    x.strokeStyle = '#9c3b2e'; x.fillStyle = '#b23c33'; x.lineWidth = 9; const my = 186; x.beginPath(); if (m === 'happy') { x.arc(128, my - 8, 26, 0, Math.PI); x.closePath(); x.fill(); } else if (m === 'sad') { x.arc(128, my + 18, 20, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); } else { x.arc(128, my - 14, 20, Math.PI * 0.15, Math.PI * 0.85); x.stroke(); }
    if (ch === 'gen') { x.strokeStyle = CH.gen.hair; x.lineWidth = 12; x.beginPath(); x.moveTo(98, 170); x.quadraticCurveTo(128, 154, 158, 170); x.stroke(); }
    x.restore();
  })); return cv;
}
