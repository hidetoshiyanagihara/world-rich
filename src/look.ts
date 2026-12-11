import type { CharId } from './engine/data.ts';
export interface Look { cloth: string; trim: string; hair: string; skin: string; shine?: boolean }
export const CH: Record<CharId, Look> = {
  haru: { cloth: '#2f9e8f', trim: '#ffcb3a', hair: '#5a3826', skin: '#ffd9b8' }, riri: { cloth: '#e0568a', trim: '#5b2d8c', hair: '#2d2238', skin: '#ffe0c8' }, gen: { cloth: '#27509b', trim: '#f4f1e8', hair: '#3a3330', skin: '#eab98c' },
  sora: { cloth: '#ef8a2c', trim: '#2f86cf', hair: '#a8552e', skin: '#ffdcbc' }, koto: { cloth: '#7a4fb0', trim: '#f2c14e', hair: '#1f1b2b', skin: '#ffe4d0' }, mogu: { cloth: '#f3f6fa', trim: '#36a876', hair: '#cfc6e6', skin: '#e2ae84' },
};
export const COS: Record<string, Partial<Look>> = {
  c_haru1: { cloth: '#2b3a6b', trim: '#c6f24a' }, c_haru2: { cloth: '#8c1f2f', trim: '#e8b020', shine: true }, c_riri1: { cloth: '#3fb68b', trim: '#2e7a63' }, c_riri2: { cloth: '#2b3350', trim: '#d92c3a' }, c_gen1: { cloth: '#c9302c', trim: '#ffffff' }, c_gen2: { cloth: '#23232b', trim: '#e2b23a', shine: true },
  c_sora1: { cloth: '#6fae3a', trim: '#f4e04a' }, c_sora2: { cloth: '#2a2f6b', trim: '#b9a5ff' }, c_koto1: { cloth: '#3a6fc4', trim: '#f7a8c4' }, c_koto2: { cloth: '#f7f3ee', trim: '#d32f3a' }, c_mogu1: { cloth: '#f39a3a', trim: '#2f6fb0' }, c_mogu2: { cloth: '#2c3142', trim: '#5fe0bd' },
};
export type Equip = Record<string, string>;
export const lookOf = (ch: CharId, eq?: Equip): Look => ({ ...CH[ch], ...(COS[eq?.['cos:' + ch] ?? ''] ?? {}) });
export interface DiceStyle { c: string; m?: number; pip: string; one: string; glow?: boolean }
export const DICE: Record<string, DiceStyle> = { '': { c: '#fffdf6', pip: '#1d2b53', one: '#ee3f3a' }, d_red: { c: '#e8432f', pip: '#ffffff', one: '#ffe14d' }, d_blue: { c: '#58bff0', pip: '#ffffff', one: '#1d4fa0' }, d_mint: { c: '#8fe0c0', pip: '#1f5f4c', one: '#ff5f7a' }, d_choco: { c: '#6a3f28', pip: '#ffe3c2', one: '#ff9db5' }, d_ink: { c: '#23252e', pip: '#ffffff', one: '#ee3f3a' }, d_sakura: { c: '#ffc4d4', pip: '#8a2f50', one: '#ffffff' }, d_gold: { c: '#e9b13a', m: 2, pip: '#6b3d00', one: '#b01e1e' }, d_star: { c: '#2a2470', pip: '#fff3a0', one: '#ff9df0', glow: true } };
export interface LandStyle { wall: string; metal: string; st: number }
export const LAND: Record<string, LandStyle> = { l_brick: { wall: '#a8553c', metal: '#f0dcc0', st: 2 }, l_jade: { wall: '#1f7a5c', metal: '#cfeedd', st: 1 }, l_rose: { wall: '#b03a6a', metal: '#ffc2d4', st: 3 }, l_ice: { wall: '#8fdcf8', metal: '#f2fcff', st: 0 } };
type C = [number, number, number];
export interface Theme { top: C; hor: C; deep: C; sun: C; amb: C; night: number; tint: C; add: C; cloud: C; fall: '' | 'snow' | 'petal' }
const day: Theme = { top: [.16, .54, .92], hor: [.80, .93, .99], deep: [.20, .56, .86], sun: [1, .93, .78], amb: [1, 1, 1], night: 0, tint: [1, 1, 1], add: [0, 0, 0], cloud: [1, 1, 1], fall: '' };
export const THEME: Record<string, Theme> = { '': day,
  b_sunset: { ...day, top: [.36, .36, .70], hor: [1, .72, .50], deep: [.46, .36, .60], sun: [1.15, .72, .42], amb: [.95, .80, .86], tint: [1.04, .95, .88], cloud: [1.05, .82, .78] },
  b_sakura: { ...day, top: [.52, .78, .97], hor: [1, .90, .94], deep: [.93, .68, .80], tint: [1.06, .95, .98], add: [.03, 0, .02], cloud: [1.04, .95, .99], fall: 'petal' },
  b_snow: { ...day, top: [.48, .66, .84], hor: [.93, .96, .99], deep: [.60, .74, .86], sun: [.86, .90, 1], amb: [1, 1.04, 1.12], tint: [.82, .86, .92], add: [.13, .14, .17], fall: 'snow' },
  b_night: { ...day, top: [.03, .06, .22], hor: [.20, .26, .54], deep: [.06, .09, .30], sun: [.48, .55, .85], amb: [.50, .55, .82], night: 1, cloud: [.38, .42, .62] } };
/** 演出中だけ一時的に変わる空 */
export const TONE: Record<string, Theme> = { star: THEME.b_night,
  blizzard: { ...day, top: [.34, .46, .64], hor: [.88, .94, .99], deep: [.52, .64, .78], sun: [.70, .82, 1.06], amb: [.88, .97, 1.14], tint: [.78, .86, .96], add: [.11, .14, .19], fall: 'snow' },
  gold: { ...day, top: [.85, .60, .20], hor: [1, .93, .66], deep: [.84, .58, .24], sun: [1.2, 1, .62], amb: [1.06, .98, .80], cloud: [1.05, .95, .75] },
  rose: { ...day, top: [.80, .38, .56], hor: [1, .84, .89], deep: [.80, .46, .62], sun: [1.05, .85, .85], amb: [1.05, .92, .97], tint: [1.04, .94, .97], fall: 'petal' } };
export function blend(a: Theme, b: Theme, k: number): Theme { const o: any = { fall: k > .4 ? b.fall : a.fall, night: a.night + (b.night - a.night) * k }; for (const f of ['top', 'hor', 'deep', 'sun', 'amb', 'tint', 'add', 'cloud'] as const) o[f] = a[f].map((v, i) => v + (b[f][i] - v) * k); return o; }
