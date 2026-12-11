import { Renderer, Node3, hex, mixc } from './gl.ts';
import type { V3 } from './gl.ts';
import * as M from './models.ts';
import { TILES, N, SIDE, SPOTS, isCorner } from '../engine/data.ts';
import type { CharId } from '../engine/data.ts';
import { clock, step, tween, wait, ease, clearTweens } from '../clock.ts';
import { sfx, buzz } from '../audio.ts';
import { lookOf, LAND, THEME, TONE, blend } from '../look.ts';
import type { Equip, Theme } from '../look.ts';

interface Pawn { root: Node3; inner: Node3; arms: Node3[]; legs: Node3[]; walk: number; act: string; actT: number; head: Node3; body: Node3; ch: CharId; pos: number; mood: M.Mood; until: number; blink: number; hop: number; out: boolean; seat: number; phase: number }
interface TileView { root: Node3; base: Node3; lot: Node3; ring: Node3 | null; owner: number | null; level: number; glow: Node3 | null; bump: number }
export interface View { target: V3; dist: number; pitch: number; yaw: number }
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class World {
  r: Renderer; tiles: TileView[] = []; pawns: Pawn[] = []; private cache = new Map<string, any[]>(); private balloon: Node3; private globe: Node3; private ring: Node3; private crystals: Node3[] = []; private clouds: Node3[] = []; private dice: Node3[] = []; private glowMesh: any; private glows: { n: Node3; until: number }[] = []; private craneM: Node3; private craneA: Node3; private flagMesh: any;
  cur: View = { target: [0, 0, 0], dist: 30, pitch: 0.6, yaw: Math.PI / 4 }; want: View = { ...this.cur }; userYaw = 0; userZoom = 1; ease = 3.2; manual = false; private last = 0; private shake = 0; onFrame: () => void = () => {}; orbit = false; panelH = 230; topH = 92; panelW = 0; ps = 1.75;
  private isle: Node3; private scene: Node3; looks: Equip[] = []; private diceCache = new Map<string, any>(); private atlas: WebGLTexture; private faces: WebGLTexture;
  constructor(cv: HTMLCanvasElement) {
    const r = this.r = new Renderer(cv), root = r.root;
    this.atlas = r.texture(M.labelAtlas()); this.faces = r.texture(M.faceAtlas());
    this.isle = r.node(M.island); root.attach(this.isle); const sc = this.scene = r.node(M.scenery); sc.shadow = false; root.attach(sc);
    const wf = r.node(M.waterfalls); wf.alpha = 0.95; root.attach(wf);
    this.globe = r.node(M.globe); this.globe.p = [0, 1.02, 0]; this.ring = r.node(M.globeRing); this.ring.r = [0.4, 0, 0.3]; const gl = new Node3(); gl.p = [0, 0, 0]; this.ring.p = [0, 1.02, 0]; gl.attach(this.globe, this.ring); root.attach(gl);
    root.attach(r.node(M.props)); this.balloon = r.node(M.balloon); root.attach(this.balloon);
    for (let i = 0; i < 9; i++) { const c = r.node(M.cloud); c.shadow = false; c.p = [M.rnd() * 40 - 24, i < 5 ? -6 - M.rnd() * 5 : 1 + M.rnd() * 4, i < 5 ? M.rnd() * 30 - 18 : -16 - M.rnd() * 14]; c.scale(i < 5 ? 1.3 : 1.8); c.r[1] = M.rnd() * 6; this.clouds.push(c); root.attach(c); }
    const plinth = r.node(M.plinth).mesh;
    // 持ち主の色の縁取り（遠くからでも誰の土地か分かる）
    const ringM = r.node(g => { const y = 0.4, q = { c: '#ffffff', m: 3 }; const strip = (x0: number, z0: number, x1: number, z1: number) => g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], q); const X = 0.56, Z = 0.81, w = 0.085; strip(-X, -Z, X, -Z + w); strip(-X, Z - w, X, Z); strip(-X, -Z + w, -X + w, Z - w); strip(X - w, -Z + w, X, Z - w); }).mesh;
    TILES.forEach((t, i) => {
      const n = new Node3(); n.p = M.tilePos(i); n.r = [0, M.tileRot(i), 0]; root.attach(n); const top = r.node(g => M.plate(g, i)); top.tex = this.atlas; n.attach(top); const own = t.kind === 'land' || t.kind === 'spot'; const base = new Node3(plinth); base.tint = hex('#f4efe2'); if (own) n.attach(base); const lot = new Node3(); lot.p = [0, 0.39, -0.36]; n.attach(lot); if (t.kind === 'spot') { const sm = r.node(g => M.spotModel(g, SPOTS.indexOf(i))); sm.p = [0, 0.39, -0.3]; n.attach(sm); } let ring: Node3 | null = null; if (own) { ring = new Node3(ringM); ring.show = false; ring.shadow = false; n.attach(ring); }
      this.tiles.push({ root: n, base, lot, ring, owner: null, level: -1, glow: null, bump: 0 });
      if (t.kind === 'event') { const c = r.node(M.crystal); c.p = [0, 0.9, -0.4]; n.attach(c); this.crystals.push(c); }
      if (t.kind === 'game') { const c = r.node(M.cloud); c.p = [0, 1.0, -0.4]; c.scale(0.24); c.shadow = false; n.attach(c); this.crystals.push(c); }
    });
    this.glowMesh = r.node(g => g.slab(0, 0, 1.12, 1.62, 0.12, [[0, 0], [0.002, 0]], { c: '#ffffff', m: 3 })).mesh;
    for (let i = 0; i < 2; i++) { const d = r.node(M.die); d.scale(0.7); d.show = false; this.dice.push(d); root.attach(d); }
    this.craneM = r.node(M.crane); this.craneA = r.node(M.craneArm); this.craneA.p = [0, 2.6, 0]; this.craneM.attach(this.craneA); this.craneM.show = false; root.attach(this.craneM);
    (document as any).fonts?.load?.('800 40px "M PLUS Rounded 1c"', TILES.map(t => t.name).join('') + '0123456789万START？').then(() => r.texture(M.labelAtlas(), this.atlas)).catch(() => {});
  }
  start() { const f = (t: number) => { if (!this.manual) { const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016); this.last = t; this.frame(dt); } requestAnimationFrame(f); }; requestAnimationFrame(f); }
  frame(dt: number, draw = true) {
    step(dt); const t = clock.now;
    this.globe.r[1] = t * 0.35; this.ring.r[1] = -t * 0.5; this.crystals.forEach((c, i) => { c.r[1] = t * 1.3 + i; c.p[1] = 0.88 + Math.sin(t * 2 + i) * 0.06; }); this.clouds.forEach((c, i) => { c.p[0] += dt * (0.12 + i * 0.015); if (c.p[0] > 26) c.p[0] = -28; });
    const bp = M.tilePos(SIDE); if (!this.flying) this.balloon.p = [bp[0] - 0.3, 0.55 + Math.sin(t * 1.1) * 0.12, bp[2] - 0.3];
    for (const p of this.pawns) {
      if (p.out) continue; if (p.until && t > p.until) { p.mood = 'normal'; p.until = 0; }
      let m = p.mood; if (m === 'normal') { if (t > p.blink) p.blink = t + 2 + M.rnd() * 3; if (p.blink - t < 0.13) m = 'blink'; }
      p.head.uvo = [M.MOODS.indexOf(m) / 4, 0]; this.pose(p, t);
    }
    for (const tv of this.tiles) if (tv.bump > 0) { tv.bump = Math.max(0, tv.bump - dt * 3.2); tv.root.p[1] = -Math.sin(tv.bump * Math.PI) * 0.09; }
    const fall = this.r.theme.fall; if (fall && draw && this.r.parts.length < 160 && Math.random() < dt * 22) { const a = Math.random() * 20 - 10, b = Math.random() * 20 - 10; this.r.parts.push({ p: [a, 7 + Math.random() * 3, b], v: [0.3 + Math.random() * 0.4, -1.1 - Math.random() * 0.6, 0.2], size: fall === 'snow' ? 0.07 + Math.random() * 0.06 : 0.09, c: fall === 'snow' ? [1, 1, 1] : [1, 0.72, 0.82], life: 6, t: 0, g: 0, soft: fall === 'snow', a: 0.9, spin: 3 + Math.random() * 3, shape: 1 }); }
    for (const g of this.glows) g.n.alpha = 0.35 + Math.sin(t * 5) * 0.25;
    // カメラ
    if (this.orbit) this.want.yaw += dt * 0.05; const k = 1 - Math.exp(-dt * this.ease); for (const a of ['dist', 'pitch', 'yaw'] as const) this.cur[a] = lerp(this.cur[a], this.want[a], k); for (let i = 0; i < 3; i++) this.cur.target[i] = lerp(this.cur.target[i], this.want.target[i], k);
    this.shake = Math.max(0, this.shake - dt); const sh = this.shake * 0.35, e = this.eye(); if (draw) { this.r.render([e[0] + Math.sin(t * 71) * sh, e[1] + Math.sin(t * 83) * sh, e[2]], [this.cur.target[0] + Math.sin(t * 67) * sh, this.cur.target[1], this.cur.target[2]], t, dt); this.onFrame(); }
  }
  private eye(): V3 { const c = this.cur, d = c.dist * this.userZoom, y = c.yaw + this.userYaw; return [c.target[0] + Math.sin(y) * Math.cos(c.pitch) * d, c.target[1] + Math.sin(c.pitch) * d, c.target[2] + Math.cos(y) * Math.cos(c.pitch) * d]; }
  rumble(s = 0.35) { this.shake = s; }
  /** 画面に対して盤の中心を少し上へ寄せる（下の操作パネルを避ける） */
  private shifted(p: V3, dist: number, pitch: number): V3 { const tf = Math.tan(this.r.fov / 2), h = 2 * tf * dist, frac = (this.panelH - this.topH) / 2 / this.r.H, up = -h * frac / Math.sin(pitch); const s = Math.SQRT1_2, side = this.panelW / this.r.W * tf * (this.r.W / this.r.H) * dist; return [p[0] - up * s + side * s, p[1], p[2] - up * s - side * s]; }
  overview(close = 1) {
    const asp = this.r.W / this.r.H, half = 7.5, pitch = 0.74, tf = Math.tan(this.r.fov / 2), hf = Math.atan(tf * asp), yaw = Math.PI / 4;
    if (asp <= 1) { const dist = Math.max(half / Math.tan(hf), 17) * close; this.want = { target: this.shifted([0, 0, 0], dist, pitch), dist, pitch, yaw }; this.orbit = false; this.ease = 3.2; return; }
    // 横画面：盤の手前の角から奥の角までが画面の高さいっぱいに収まる距離（盤を大きく見せる。サイコロは盤の真ん中に浮かぶ）
    const D = 7.7, P = 0.66, sp = Math.sin(P), cp = Math.cos(P), side = this.panelW > 0, avail = (side ? 1.9 : 2.12) / close, off = side ? this.topH / this.r.H : 0;
    // u：注視点を手前へずらす量。手前の角(yN)と奥の角(yF)が上下に釣り合うように決める
    const yN = (d: number, u: number) => ((D - u) * sp) / (d - (D - u) * cp) / tf, yF = (d: number, u: number) => ((D + u) * sp + 1.0 * cp) / (d + (D + u) * cp) / tf;
    const top = side ? 1 - off * 2 : 0.94, center = (d: number) => { let a = -6, b = 6; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (yF(d, m) < top) a = m; else b = m; } return a; }; // 奥の角を画面の上端に合わせ、手前の角は少し下にはみ出してよい
    let lo = 6, hi = 120; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, u = center(m); if (yN(m, u) + yF(m, u) > avail) lo = m; else hi = m; }
    const ae = (this.r.W - this.panelW) / this.r.H, dist = Math.max(hi, side ? half / (tf * ae) / 0.96 : 0), uu = center(dist), s = Math.SQRT1_2, sx = this.panelW / this.r.W * tf * (this.r.W / this.r.H) * dist, up = -uu;
    this.want = { target: [-up * s + sx * s, 0, -up * s - sx * s], dist, pitch: P, yaw }; this.orbit = false; this.ease = 3.2;
  }
  /** tall：スカイタワーやランドマークが建つマス。横画面では引いて上を見せる（てっぺんが切れないように） */
  focus(i: number, dist = 15.5, tall = (this.tiles[i]?.level ?? 0) >= 3) { const L = this.r.W > this.r.H, asp = Math.max(1, (this.r.W / this.r.H) / 0.5), p = M.tilePos(i), d = L ? Math.max(tall ? 10.5 : 7.6, dist * 0.6) : dist * (asp > 1 ? 0.95 : 1), pitch = L && tall ? 0.52 : 0.64, k = L ? 0.84 : 0.92, ty = L && tall ? 1.25 : 0.3; this.want = { target: this.shifted([p[0] * k, ty, p[2] * k], d, pitch), dist: d, pitch, yaw: Math.PI / 4 }; this.orbit = false; this.ease = 3.6; }
  title() { const p = this.r.W < this.r.H; this.want = { target: [0, p ? -0.4 : 0.6, 0], dist: p ? 25 : 18 * Math.tan(0.4) / Math.tan(this.r.fov / 2), pitch: 0.33, yaw: Math.PI / 4 }; this.cur = { ...this.want, target: [...this.want.target] as V3 }; this.orbit = true; }
  screen(i: number, y = 0.4, z = 0): [number, number, number] { return this.r.project(M.local(i, 0, z, y)); }
  pick(x: number, y: number): number { let best = -1, bd = 34; for (let i = 0; i < N; i++) { const s = this.r.project(M.local(i, 0, 0.1, 0.4)), d = Math.hypot(s[0] - x, s[1] - y); if (d < bd) { bd = d; best = i; } } return best; }

  // ---- 駒 ----
  private themeId = ''; private toneNo = 0;
  setTheme(id = '') { this.themeId = THEME[id] ? id : ''; this.toneNo++; this.paint(THEME[this.themeId]); }
  private paint(t: Theme) { this.r.theme = t; for (const n of [this.isle, this.scene]) { n.tint = t.tint; n.add = t.add; } for (const c of this.clouds) c.tint = t.cloud; }
  /** 空の色を一時的に変える */
  async tone(id: string, fadeIn: number, hold: number, fadeOut: number) { const no = ++this.toneNo, a = this.r.theme, b = TONE[id]; await tween(fadeIn, k => { if (no === this.toneNo) this.paint(blend(a, b, k)); }); await wait(hold); if (no !== this.toneNo) return; const base = THEME[this.themeId]; await tween(fadeOut, k => { if (no === this.toneNo) this.paint(blend(b, base, k)); }); }
  reset(chars: CharId[], looks: Equip[] = []) {
    this.looks = looks;
    clearTweens(); this.toneNo++; this.paint(THEME[this.themeId]); for (const p of this.pawns) this.r.root.drop(p.root); this.pawns = []; for (let i = 0; i < N; i++) this.setTile(i, null, -1); this.mark([]); this.dice.forEach(d => (d.show = false)); this.craneM.show = false; this.flying = false; this.r.parts = [];
    chars.forEach((ch, seat) => { const root = new Node3(), base = this.r.node(M.pawnBase), lk = lookOf(ch, looks[seat]), body = this.r.node(g => M.pawnBody(g, ch, lk)), head = this.r.node(g => M.pawnHead(g, ch, lk)); base.tint = hex(M.OWNER[seat]); head.tex = this.faces; head.p = [0, 0.6, 0]; const in_ = new Node3(); const arms = [1, -1].map(sd => { const a = this.r.node(g => M.pawnArm(g, sd, lk)); a.p = M.ARM_AT(sd); return a; }), legs = [1, -1].map(sd => { const l = this.r.node(g => M.pawnLeg(g, lk)); l.p = M.LEG_AT(sd); return l; }); for (const n of [body, head, ...arms, ...legs]) n.outline = 0.024; in_.attach(...legs, body, head, ...arms); in_.s = [1, 1, 1]; root.attach(base, in_); root.scale(this.ps); root.r[1] = Math.PI / 4; const p: Pawn = { root, inner: in_, arms, legs, walk: 0, act: '', actT: 0, head, body, ch, pos: 0, mood: 'normal', until: 0, blink: M.rnd() * 3, hop: 0, out: false, seat, phase: seat * 1.7 }; this.pawns.push(p); this.r.root.attach(root); });
    this.pawns.forEach(p => this.place(p));
  }
  private spot(p: Pawn, tile: number): V3 {
    const same = this.pawns.filter(q => !q.out && q.pos === tile), n = same.length, k = same.indexOf(p); const corner = isCorner(tile); const ox = n <= 1 || k < 0 ? 0 : (k - (n - 1) / 2) * (corner ? 0.6 : 0.44), oz = corner ? 0.3 : 0.42; if (corner) { const a = Math.PI / 4, b = M.tilePos(tile); return [b[0] + Math.cos(a) * ox + Math.sin(a) * oz, 0.39, b[2] - Math.sin(a) * ox + Math.cos(a) * oz]; } return M.local(tile, ox, oz, 0.4);
  }
  private place(p: Pawn) { p.root.p = this.spot(p, p.pos); }
  private tidy() { for (const q of this.pawns) if (!q.out) { const a = [...q.root.p] as V3, b = this.spot(q, q.pos); if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.01) tween(0.25, k => { q.root.p = [lerp(a[0], b[0], k), b[1], lerp(a[2], b[2], k)]; }); } }
  syncPawn(i: number, pos: number) { this.pawns[i].pos = pos; this.pawns.forEach(p => !p.out && this.place(p)); }
  /** 全身の動き。mood（ふつう・喜ぶ・落ちこむ）と、一度だけの大きな動き act（cheer：跳んで回ってばんざい／shock：のけぞって震える） */
  private pose(p: Pawn, t: number) {
    const b = Math.sin(t * 2.4 + p.phase), I = p.inner, [R, L] = p.arms; let y = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, arm = 0.12 + b * 0.04, armF = 0, jx = 0;
    p.body.s = [1 - b * 0.018, 1 + b * 0.03, 1 - b * 0.018]; let hy = 0.6 + b * 0.014, hx = 0, hz = Math.sin(t * 1.1 + p.phase) * 0.03;
    if (p.mood === 'happy') { const j = Math.abs(Math.sin(t * 7)); y = j * 0.16; sy = 1 + j * 0.05; sx = 1 - j * 0.03; arm = 2.35 + Math.sin(t * 14) * 0.35; hz = Math.sin(t * 7) * 0.12; }
    else if (p.mood === 'sad') { sy = 0.92; sx = 1.04; arm = 0.04; armF = 0.25; hx = 0.32; hy -= 0.05; rz = Math.sin(t * 1.6 + p.phase) * 0.05; }
    const k = p.act ? (t - p.actT) / 1.35 : 1;
    if (p.act === 'cheer' && k < 1) { const a = Math.min(1, k / 0.5); y = Math.sin(a * Math.PI) * 0.6 + (a >= 1 ? Math.abs(Math.sin((k - 0.37) * 18)) * 0.12 * (1 - k) : 0); ry = ease.io(a) * Math.PI * 2; arm = 2.5 + Math.sin(t * 16) * 0.3; if (a >= 1 && k < 0.6) { sy = 0.82; sx = 1.12; } hz = Math.sin(t * 9) * 0.14; }
    else if (p.act === 'shock' && k < 1) { const a = Math.min(1, k / 0.2), back = k < 0.75 ? a : (1 - k) / 0.25; rx = -0.42 * back; y = Math.sin(a * Math.PI) * 0.22; jx = Math.sin(t * 70) * 0.035 * (1 - k); arm = 2.0 + Math.sin(t * 26) * 0.55; armF = -0.3; hx = -0.25 * back; sy = 1 + 0.06 * back; }
    else if (p.act) p.act = '';
    const w = p.walk > 0 ? Math.sin((t - p.walk) * 17) : 0, wl = w * 0.6;
    if (p.walk > 0 && !p.act) { armF = -w * 0.55; if (p.mood !== 'happy') arm = 0.18; }
    I.p = [jx, y, 0]; I.r = [rx, ry, rz]; I.s = [sx, sy, sx];
    R.r = [armF, 0, arm]; L.r = [-armF * (p.walk > 0 ? 1 : -1), 0, -arm]; p.legs[0].r = [wl, 0, 0]; p.legs[1].r = [-wl, 0, 0];
    p.head.p[1] = hy; p.head.r[0] = hx; p.head.r[2] = hz;
  }
  act(i: number, kind: 'cheer' | 'shock') { const p = this.pawns[i]; if (!p || p.out) return; p.act = kind; p.actT = clock.now; this.mood(i, kind === 'cheer' ? 'happy' : 'sad', 1.8); }
  mood(i: number, m: M.Mood, sec = 2) { const p = this.pawns[i]; if (p) { p.mood = m; p.until = clock.now + sec; } }
  /** tense：最後の何マスをじらすか（高い通行料・勝負どころの手前） */
  async walk(i: number, path: number[], onStep?: (t: number) => void, tense = 0) {
    const p = this.pawns[i]; let n = 0; p.walk = clock.now;
    for (const [k, t] of path.entries()) {
      const slow = k >= path.length - tense, last = k === path.length - 1, a = [...p.root.p] as V3, b = M.local(t, 0, isCorner(t) ? 0 : 0.42, 0.4);
      if (slow) { this.focus(t, last ? 9.5 : 11); sfx.beat(); buzz(30); await wait(last ? 0.45 : 0.2); } else this.focus(t);
      const d = slow ? (last ? 0.55 : 0.4) : 0.235, hop = slow ? 0.95 : 0.55;
      await tween(d, k2 => { const h = Math.sin(k2 * Math.PI); p.root.p = [lerp(a[0], b[0], k2), b[1] + h * hop, lerp(a[2], b[2], k2)]; p.root.s = [this.ps * (1 - h * 0.05), this.ps * (1 + h * 0.09), this.ps * (1 - h * 0.05)]; });
      p.root.scale(this.ps); p.pos = t; this.tiles[t].bump = slow ? 1.6 : 1; sfx.step(n++); this.puff(b, slow ? 8 : 3, slow ? 0.16 : 0.1); onStep?.(t);
      if (slow && last) { this.rumble(0.18); buzz(60); await tween(0.18, k2 => { const s2 = 1 + Math.sin(k2 * Math.PI) * 0.18; p.root.s = [this.ps * s2, this.ps / s2, this.ps * s2]; }); p.root.scale(this.ps); }
    } p.walk = 0; this.tidy();
  }
  flying = false;
  async fly(i: number, to: number) {
    const p = this.pawns[i], a = [...p.root.p] as V3, b = M.local(to, 0, 0.42, 0.4); this.flying = true; this.overview(); sfx.whoosh();
    await tween(1.7, k => { const e = ease.io(k), h = Math.sin(k * Math.PI) * 4.2; p.root.p = [lerp(a[0], b[0], e), 0.4 + h, lerp(a[2], b[2], e)]; this.balloon.p = [p.root.p[0], p.root.p[1] + 0.5, p.root.p[2]]; }); this.flying = false; p.pos = to; this.tiles[to].bump = 1; sfx.step(6); this.puff(b, 8, 0.18); this.tidy(); this.focus(to);
  }
  async leave(i: number) { const p = this.pawns[i]; p.mood = 'sad'; p.until = 0; await tween(0.9, k => { p.root.p[1] = 0.4 + k * k * 6; p.root.scale(this.ps * (1 - k * 0.7)); }); p.out = true; p.root.show = false; }
  async roll(d1: number, d2: number, style = '') {
    let dm = this.diceCache.get(style); if (!dm) { dm = this.r.node(g => M.die(g, style)).mesh; this.diceCache.set(style, dm); } this.dice.forEach(d => (d.mesh = dm)); const star = style === 'd_star';
    const vals = [d1, d2]; sfx.dice(); const base: V3[] = [[0.75, 0.62, 1.75], [1.75, 0.62, 0.75]];
    this.dice.forEach(d => { d.show = true; d.scale(0.7); }); let hit = 0; const total = d1 + d2, dur = total <= 4 ? 1.05 : total >= 11 ? 0.85 : 1.05;
    await tween(dur, k => this.dice.forEach((d, i) => { const f = M.dieUp[vals[i]], e = ease.out(k), s = 1 - e, b = base[i], bounce = Math.abs(Math.cos(Math.min(1, k * 1.15) * Math.PI * 2.5)) * (1 - Math.min(1, k * 1.15)) * 3.4; d.p = [b[0] + s * 4.2, b[1] + bounce, b[2] + s * 4.2]; d.r = [f[0] + s * 13, Math.PI / 4 + s * 7 + i * 0.3, f[2] + s * 9]; if (star && Math.random() < 0.5) this.r.parts.push({ p: [...d.p] as V3, v: [0, 0.6, 0], size: 0.09, c: [1, 0.92, 0.5], life: 0.7, t: 0, g: 0, soft: false, a: 1, spin: 9, shape: 2 }); const c = Math.floor(k * 5); if (c > hit && c < 5) { hit = c; sfx.knock(); } }));
    if (total <= 4) { // 小さい目：どちらに転ぶか迷うように揺れる
      const r0 = this.dice.map(d => [...d.r] as V3); await tween(0.55, k => this.dice.forEach((d, i) => { const w = Math.sin(k * Math.PI * 3) * (1 - k) * 0.5; d.r = [r0[i][0] + w * (i ? -1 : 1), r0[i][1], r0[i][2] + w * 0.6]; d.p[1] = 0.62 + Math.abs(w) * 0.15; })); this.dice.forEach((d, i) => (d.r = r0[i])); sfx.knock();
    }
    buzz(25); this.puff([1.2, 0.4, 1.2], 6, 0.14); await wait(total >= 11 ? 0.12 : 0.4);
  }
  hideDice() { this.dice.forEach(d => { if (d.show) tween(0.25, k => { d.scale(0.7 * (1 - k)); if (k >= 1) d.show = false; }); }); }

  // ---- 土地と建物 ----
  private parts(level: number, group: number, skin = '') { if (level !== 4) skin = ''; const k = level + ':' + group + ':' + skin; let v = this.cache.get(k); if (!v) { v = M.buildingParts(level, group, LAND[skin]).map(f => this.r.node(f).mesh); this.cache.set(k, v); } return v; }
  private tint(tv: TileView, owner: number | null) { const c = owner === null ? hex('#f4efe2') : hex(M.OWNER[owner]), a = tv.base.tint; tween(0.4, k => { tv.base.tint = mixc(a, c, k); }); tv.owner = owner; this.ringOf(tv, owner); }
  private ringOf(tv: TileView, owner: number | null) { if (!tv.ring) return; tv.ring.show = owner !== null; if (owner !== null) tv.ring.tint = mixc(hex(M.OWNER[owner]), [1, 1, 1], 0.08); }
  setTile(i: number, owner: number | null, level: number) { const tv = this.tiles[i]; if (TILES[i].kind !== 'land' && TILES[i].kind !== 'spot') return; tv.base.tint = owner === null ? hex('#f4efe2') : hex(M.OWNER[owner]); tv.owner = owner; this.ringOf(tv, owner); tv.level = owner === null ? -1 : level; this.fill(tv, i); }
  private fill(tv: TileView, i: number) { tv.lot.kids = []; if (tv.owner === null) return; if (TILES[i].kind === 'spot') { const f = new Node3(this.flagMesh ??= this.r.node(M.spotFlag).mesh); f.p = [0.36, 0, 0.12]; f.tint = hex(M.OWNER[tv.owner]); tv.lot.attach(f); return; } tv.lot.attach(...this.parts(tv.level, (TILES[i] as any).color, this.looks[tv.owner]?.land).map((m, k) => { const n = new Node3(m); if (tv.level === 0 && k === 1) n.tint = hex(M.OWNER[tv.owner!]); return n; })); }
  async build(i: number, owner: number, from: number, level: number) {
    const tv = this.tiles[i]; this.focus(i, 12.5, level >= 3); this.tint(tv, owner); const wp = M.local(i, 0, -0.36, 0.4);
    if (level === 0) { tv.level = 0; this.fill(tv, i); const ks = tv.lot.kids; sfx.build(0); await tween(0.5, k => ks.forEach(n => n.scale(Math.max(0.01, ease.back(k))))); this.puff(wp, 8, 0.16); return; }
    const c = this.craneM; c.show = true; c.p = M.local(i, 0.42, -0.62, 0.3); c.r[1] = M.tileRot(i); await tween(0.35, k => c.scale(Math.max(0.01, ease.back(k))));
    let note = 0; for (let lv = Math.max(1, from + 1); lv <= level; lv++) {
      tv.level = lv; this.fill(tv, i); const ks = tv.lot.kids; ks.forEach(n => (n.show = false)); const last = lv === level, per = last ? 0.26 : 0.1;
      for (const n of ks) { n.show = true; sfx.build(note++); const y0 = n.p[1], rot0 = this.craneA.r[1], rot1 = rot0 + 0.9; await tween(per, k => { const e = ease.back(k); n.p[1] = y0 + (1 - ease.out(k)) * 0.7; n.s = [0.6 + 0.4 * e, Math.max(0.05, e), 0.6 + 0.4 * e]; this.craneA.r[1] = lerp(rot0, rot1, ease.io(k)); }); n.p[1] = y0; n.scale(1); this.puff([wp[0], 0.45, wp[2]], last ? 9 : 4, 0.2); }
      if (last) { this.rumble(0.12 + lv * 0.05); await tween(0.3, k => { const s = 1 + Math.sin(k * Math.PI) * 0.1; tv.lot.s = [2 - s, s, 2 - s]; }); tv.lot.scale(1); }
    }
    if (level === 4) { sfx.fanfare(); this.confetti([wp[0], 2.5, wp[2]], 70); } else sfx.done();
    await tween(0.3, k => c.scale(Math.max(0.01, 1 - k))); c.show = false; await wait(0.25);
  }
  async capture(i: number, owner: number) { const tv = this.tiles[i]; this.focus(i, 12.5); const wp = M.local(i, 0, -0.3, 0.6); this.rumble(0.5); this.puff(wp, 22, 0.28); this.tint(tv, owner); await tween(0.6, k => { tv.lot.r[1] = ease.out(k) * Math.PI * 2; tv.lot.s = [1, 1 + Math.sin(k * Math.PI) * 0.25, 1]; }); tv.lot.r[1] = 0; tv.lot.scale(1); this.fill(tv, i); this.confetti([wp[0], 1.5, wp[2]], 30, hex(M.OWNER[owner])); }
  async collapse(i: number) { const tv = this.tiles[i]; const wp = M.local(i, 0, -0.3, 0.5); this.puff(wp, 14, 0.24); await tween(0.45, k => { tv.lot.s = [1, Math.max(0.02, 1 - k), 1]; }); tv.lot.scale(1); this.setTile(i, null, -1); }
  mark(list: number[], color = '#ffe14d', key = 'm') { this.glows = this.glows.filter(g => { if ((g as any).key === key) { this.r.root.drop(g.n); return false; } return true; }); for (const i of list) { const n = new Node3(this.glowMesh); n.p = [...M.tilePos(i)] as V3; n.p[1] = 0.425; n.r[1] = M.tileRot(i); n.tint = hex(color); n.alpha = 0.5; n.shadow = false; if (isCorner(i)) n.s = [1.38, 1, 0.96]; this.r.root.attach(n); this.glows.push({ n, until: 0, key } as any); } }

  // ---- 粒の演出 ----
  puff(p: V3, n: number, size: number) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 0.5 + Math.random() * 0.9; this.r.parts.push({ p: [p[0] + Math.cos(a) * 0.15, p[1], p[2] + Math.sin(a) * 0.15], v: [Math.cos(a) * s, 0.4 + Math.random() * 0.7, Math.sin(a) * s], size: size * (0.7 + Math.random() * 0.7), c: [0.93, 0.87, 0.76], life: 0.5 + Math.random() * 0.4, t: 0, g: 0.6, soft: true, a: 0.75, spin: 0 }); } }
  confetti(p: V3, n: number, c?: V3) { const cs = ['#ffcf3a', '#ff5a5f', '#4db8f0', '#63cf6e', '#ffffff'].map(hex); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 0.6 + Math.random() * 2.4; this.r.parts.push({ p: [...p] as V3, v: [Math.cos(a) * s, 2 + Math.random() * 3.4, Math.sin(a) * s], size: 0.05 + Math.random() * 0.045, c: c && i % 3 ? c : cs[i % 5], life: 1.5 + Math.random() * 0.8, t: 0, g: 5, soft: false, a: 1, spin: 6 + Math.random() * 8 }); } }
  async coins(from: number, to: number) { const a = this.pawns[from].root.p, b = this.pawns[to].root.p; sfx.coin(); for (let i = 0; i < 9; i++) { const d = 0.65; this.r.parts.push({ p: [a[0], a[1] + 0.8, a[2]], v: [(b[0] - a[0]) / d, 3.2 + Math.random() * 0.3, (b[2] - a[2]) / d], size: 0.12, c: hex('#ffc52e'), life: d + 0.05, t: -i * 0.06, g: 9.6, soft: false, a: 1, spin: 14, shape: 1 }); } await wait(0.9); }
  sparkle(i: number, c = '#ffd84d') { const p = this.pawns[i].root.p; for (let k = 0; k < 10; k++) this.r.parts.push({ p: [p[0] + (Math.random() - 0.5) * 0.6, p[1] + 0.3, p[2] + (Math.random() - 0.5) * 0.6], v: [0, 1.4 + Math.random(), 0], size: 0.14, c: hex(c), life: 0.8, t: -k * 0.04, g: 0, soft: false, a: 1, spin: 9, shape: 2 }); }
}
