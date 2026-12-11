// 依存なしの小さな3D描画エンジン（WebGL2）。影・霧・窓明かり・水・金属の質感に対応。
import { THEME } from '../look.ts';
import type { Theme } from '../look.ts';
export type V3 = [number, number, number];
export type M4 = Float32Array;
export const m4 = {
  id: (): M4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a: M4, b: M4): M4 { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; },
  trs(p: V3, r: V3, s: V3): M4 {
    const [cx, sx, cy, sy, cz, sz] = [Math.cos(r[0]), Math.sin(r[0]), Math.cos(r[1]), Math.sin(r[1]), Math.cos(r[2]), Math.sin(r[2])];
    return new Float32Array([(cy * cz + sy * sx * sz) * s[0], cx * sz * s[0], (-sy * cz + cy * sx * sz) * s[0], 0, (-cy * sz + sy * sx * cz) * s[1], cx * cz * s[1], (sy * sz + cy * sx * cz) * s[1], 0, sy * cx * s[2], -sx * s[2], cy * cx * s[2], 0, p[0], p[1], p[2], 1]);
  },
  persp(fov: number, asp: number, n: number, f: number): M4 { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  ortho(h: number, n: number, f: number): M4 { return new Float32Array([1 / h, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1]); },
  look(e: V3, t: V3): M4 {
    const z = norm([e[0] - t[0], e[1] - t[1], e[2] - t[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  },
};
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const hex = (h: string): V3 => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
export const mixc = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** 質感：0つや消し 1窓のある壁 2金属 3発光 4水 5画像 6点滅灯 7画像(切り抜き) */
export type Mat = { c: string | V3; m?: number; k?: number; uv?: [number, number] };
export class Geo {
  v: number[] = []; private s: M4[] = [m4.id()];
  at(p: V3, ry: number, sc: number | V3, f: () => void) { const s: V3 = typeof sc === 'number' ? [sc, sc, sc] : sc; this.s.push(m4.mul(this.s[this.s.length - 1], m4.trs(p, [0, ry, 0], s))); f(); this.s.pop(); return this; }
  rot(p: V3, r: V3, f: () => void) { this.s.push(m4.mul(this.s[this.s.length - 1], m4.trs(p, r, [1, 1, 1]))); f(); this.s.pop(); return this; }
  vert(p: V3, n: V3, q: Mat, u = 0, w = 0) {
    const t = this.s[this.s.length - 1], c = typeof q.c === 'string' ? hex(q.c) : q.c; const nn = norm([t[0] * n[0] + t[4] * n[1] + t[8] * n[2], t[1] * n[0] + t[5] * n[1] + t[9] * n[2], t[2] * n[0] + t[6] * n[1] + t[10] * n[2]]);
    this.v.push(t[0] * p[0] + t[4] * p[1] + t[8] * p[2] + t[12], t[1] * p[0] + t[5] * p[1] + t[9] * p[2] + t[13], t[2] * p[0] + t[6] * p[1] + t[10] * p[2] + t[14], ...nn, ...c, q.m ?? 0, q.k ?? 0, u, w);
  }
  /** a,b,c,d は外から見て反時計回り */
  quad(a: V3, b: V3, c: V3, d: V3, q: Mat, uv: number[] = [0, 0, 1, 0, 1, 1, 0, 1]) {
    const n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0] || c[0] - a[0], d[1] - a[1] || c[1] - a[1], d[2] - a[2] || c[2] - a[2]]));
    this.vert(a, n, q, uv[0], uv[1]); this.vert(b, n, q, uv[2], uv[3]); this.vert(c, n, q, uv[4], uv[5]); this.vert(a, n, q, uv[0], uv[1]); this.vert(c, n, q, uv[4], uv[5]); this.vert(d, n, q, uv[6], uv[7]);
  }
  tri(a: V3, b: V3, c: V3, q: Mat) { const n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])); this.vert(a, n, q); this.vert(b, n, q); this.vert(c, n, q); }
  box(x: number, y: number, z: number, w: number, h: number, d: number, q: Mat, top: Mat = q.m === 1 ? { c: q.c } : q) {
    const X = w / 2, Z = d / 2, [a, b] = q.uv ?? [1, 1], bw = Math.max(1, Math.round(b * 1)), sd = Math.max(1, Math.round(a * d / w));
    this.at([x, y, z], 0, 1, () => {
      this.quad([-X, 0, Z], [X, 0, Z], [X, h, Z], [-X, h, Z], q, [0, 0, a, 0, a, bw, 0, bw]);
      this.quad([X, 0, -Z], [-X, 0, -Z], [-X, h, -Z], [X, h, -Z], q, [0, 0, a, 0, a, bw, 0, bw]);
      this.quad([X, 0, Z], [X, 0, -Z], [X, h, -Z], [X, h, Z], q, [9, 0, 9 + sd, 0, 9 + sd, bw, 9, bw]);
      this.quad([-X, 0, -Z], [-X, 0, Z], [-X, h, Z], [-X, h, -Z], q, [9, 0, 9 + sd, 0, 9 + sd, bw, 9, bw]);
      this.quad([-X, h, Z], [X, h, Z], [X, h, -Z], [-X, h, -Z], top);
    }); return this;
  }
  /** 角丸の板。layers = [高さ, 内側への寄せ] を下から順に */
  slab(x: number, z: number, w: number, d: number, rad: number, layers: [number, number][], q: Mat, top: Mat = q, seg = 4) {
    const ring = (inn: number): [number, number][] => { const W = w / 2 - inn, D = d / 2 - inn, r = Math.max(0.001, Math.min(rad - inn, W, D)); const o: [number, number][] = []; for (let k = 0; k < 4; k++) { const cx = k === 0 || k === 3 ? W - r : -W + r, cz = k < 2 ? D - r : -D + r; for (let i = 0; i <= seg; i++) { const a = (k + i / seg) * Math.PI / 2; o.push([x + cx + Math.cos(a) * r, z + cz + Math.sin(a) * r]); } } return o; };
    for (let l = 0; l + 1 < layers.length; l++) { const A = ring(layers[l][1]), B = ring(layers[l + 1][1]), n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad([A[j][0], layers[l][0], A[j][1]], [A[i][0], layers[l][0], A[i][1]], [B[i][0], layers[l + 1][0], B[i][1]], [B[j][0], layers[l + 1][0], B[j][1]], q); } }
    const last = layers[layers.length - 1], T = ring(last[1]); for (let i = 0; i < T.length; i++) { const j = (i + 1) % T.length; this.tri([x, last[0], z], [T[j][0], last[0], T[j][1]], [T[i][0], last[0], T[i][1]], top); }
    return this;
  }
  /** 回転体。prof = [半径, 高さ] を下から順に */
  lathe(x: number, y: number, z: number, prof: [number, number][], seg: number, q: Mat, smooth = true) {
    for (let l = 0; l + 1 < prof.length; l++) {
      const [r0, y0] = prof[l], [r1, y1] = prof[l + 1];
      const nr = (k: number): [number, number] => { const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)]; const dx = b[0] - a[0], dy = b[1] - a[1], h = Math.hypot(dx, dy) || 1; return [dy / h, -dx / h]; };
      const fl: [number, number] = (() => { const dx = r1 - r0, dy = y1 - y0, h = Math.hypot(dx, dy) || 1; return [dy / h, -dx / h]; })();
      const n0 = smooth ? nr(l) : fl, n1 = smooth ? nr(l + 1) : fl;
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, P = (r: number, yy: number, t: number): V3 => [x + Math.cos(t) * r, y + yy, z + Math.sin(t) * r], N = (n: [number, number], t: number): V3 => [Math.cos(t) * n[0], n[1], Math.sin(t) * n[0]];
        const uw = q.uv?.[0] ?? seg, uh = q.uv?.[1] ?? 1, u0 = i / seg * uw, u1 = (i + 1) / seg * uw, v0 = l * uh, v1 = (l + 1) * uh;
        const A = [P(r0, y0, a), N(n0, a), u0, v0] as const, B = [P(r0, y0, b), N(n0, b), u1, v0] as const, C = [P(r1, y1, b), N(n1, b), u1, v1] as const, D = [P(r1, y1, a), N(n1, a), u0, v1] as const;
        for (const [p, n, u, w] of [B, A, D, B, D, C]) this.vert(p, n, q, u, w);
      }
    } return this;
  }
  cyl(x: number, y: number, z: number, r: number, h: number, q: Mat, seg = 16, r2 = r, top: Mat = q) { this.lathe(x, y, z, [[r, 0], [r2, h]], seg, q, false); if (r2 > 0.001) this.lathe(x, y, z, [[r2, h], [0.0001, h]], seg, top, false); return this; }
  ball(x: number, y: number, z: number, r: number, q: Mat, seg = 14, sy = 1, from = -Math.PI / 2, to = Math.PI / 2) { const n = Math.max(5, seg >> 1), prof: [number, number][] = []; for (let i = 0; i <= n; i++) { const a = from + (to - from) * i / n; prof.push([Math.max(0.0001, Math.cos(a) * r), Math.sin(a) * r * sy]); } return this.lathe(x, y, z, prof, seg, q); }
}
export interface Mesh { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }
export class Node3 {
  p: V3 = [0, 0, 0]; r: V3 = [0, 0, 0]; s: V3 = [1, 1, 1]; kids: Node3[] = []; show = true; tint: V3 = [1, 1, 1]; add: V3 = [0, 0, 0]; alpha = 1; uvo: [number, number] = [0, 0]; tex: WebGLTexture | null = null; shadow = true; outline = 0; w: M4 = m4.id();
  constructor(public mesh: Mesh | null = null) {}
  attach(...k: Node3[]) { this.kids.push(...k); return this; }
  drop(k: Node3) { const i = this.kids.indexOf(k); if (i >= 0) this.kids.splice(i, 1); }
  scale(v: number) { this.s = [v, v, v]; return this; }
}
const VS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 c;layout(location=3) in vec2 m;layout(location=4) in vec2 uv;
uniform mat4 VP,M,LVP;uniform vec2 uvo;uniform float ol;out vec3 vP,vN,vC;out vec2 vM,vU;out vec4 vS;
void main(){vec4 w=M*vec4(p,1.);if(ol>0.)w.xyz+=normalize(mat3(M)*n)*ol;vP=w.xyz;vN=mat3(M)*n;vC=c;vM=m;vU=uv+uvo;vS=LVP*w;gl_Position=VP*w;}`;
const FS = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vP,vN,vC;in vec2 vM,vU;in vec4 vS;out vec4 o;
uniform vec3 eye,L,tint,addc,sT,sH,sD,sunC,ambC;uniform float time,alpha,night,ol,toon;uniform sampler2DShadow sh;uniform sampler2D tex;
float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
vec3 sky(vec3 d){float y=d.y;vec3 a=mix(sH,sT,smoothstep(0.,.65,y));return mix(a,mix(sH,sD,.55),smoothstep(0.,-.8,y));}
void main(){
 if(ol>0.){o=vec4(vec3(.16,.1,.13)*mix(vec3(1.),ambC,.4),1.);return;}
 vec3 N=normalize(vN),V=normalize(eye-vP);int m=int(vM.x+.5);vec3 col=vC*tint;float a=alpha;
 if(m==5||m==7){vec4 t=texture(tex,vU);if(m==7&&t.a<.35)discard;col=t.rgb*tint;}
 float nl=max(dot(N,L),0.);vec3 q=vS.xyz/vS.w*.5+.5;float s=1.;
 if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z<1.){s=0.;float e=1./2048.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(sh,vec3(q.xy+vec2(i,j)*e*1.4,q.z-.0016));s/=9.;}
 vec3 amb=mix(vec3(.40,.41,.48),vec3(.56,.63,.75),N.y*.5+.5)*ambC;
 vec3 R=reflect(-V,N),Hh=normalize(L+V);float fr=pow(1.-max(dot(N,V),0.),4.);
 if(toon>0.){nl=smoothstep(.12,.22,nl);s=smoothstep(.35,.6,s);amb=mix(amb,vec3(.62,.62,.7)*ambC,.5);}
 vec3 lit=col*(amb+sunC*nl*s*.62);
 if(toon>0.&&m!=3){float fr2=pow(1.-max(dot(N,V),0.),3.);lit+=vec3(1.,.97,.92)*smoothstep(.45,.6,fr2)*.22*nl;}
 if(m==0||m==5||m==7){lit+=fr*.10*vec3(.7,.85,1.);}
 if(m==1){vec2 f=fract(vU),id=floor(vU);float w=step(.13,f.x)*step(f.x,.87)*step(.2,f.y)*step(f.y,.84);vec3 g=mix(vec3(.16,.34,.55),sky(R),.45+.5*fr);g+=pow(max(dot(N,Hh),0.),60.)*s*.8;float on=step(mix(.74,.28,night),h2(id+vM.y));g=mix(g,vec3(1.,.84,.46),on*.9);lit=mix(lit,g,w);}
 if(m==2){lit=col*(amb*.75+sunC*nl*s*.5)+col*sky(R)*.35+vec3(1.,.95,.8)*pow(max(dot(N,Hh),0.),38.)*(.3+.7*s);}
 if(m==3)lit=col*1.15;
 if(m==4){float lum=mix(1.,.5,night);float t=ns(vec2(vU.x*7.,vU.y*5.+time*2.2))*.6+ns(vec2(vU.x*17.,vU.y*9.+time*4.))*.4;lit=mix(vec3(.42,.76,.95),vec3(.97,1.,1.),smoothstep(.42,.72,t+vM.y*.12))*lum;a*=mix(1.,.75,vM.y);}
 if(m==6)lit=mix(col*.35,col*1.6+.2,step(.55,fract(time*.9+vM.y)));
 lit+=addc;
 float dist=length(eye-vP);float fg=smoothstep(24.,95.,dist)*.86;lit=mix(lit,sky(normalize(vP-eye)+vec3(0.,.12,0.)),fg);
 lit=mix(vec3(dot(lit,vec3(.3,.59,.11))),lit,1.12);
 o=vec4(lit,a);}`;
const SVS = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 VP,M;void main(){gl_Position=VP*M*vec4(p,1.);}`;
const SFS = `#version 300 es
precision lowp float;void main(){}`;
const BVS = `#version 300 es
out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,.9999,1.);}`;
const BFS = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform vec3 F,X,Y;uniform vec2 tn;uniform vec3 L,sT,sH,sD;uniform float time,night;
float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return ns(p)*.5+ns(p*2.1+3.)*.28+ns(p*4.3+7.)*.15+ns(p*8.7)*.07;}
void main(){vec2 k=u*2.-1.;vec3 d=normalize(F+X*k.x*tn.x+Y*k.y*tn.y);float y=d.y;
 vec3 wc=mix(vec3(1.),sH*1.15,max(night,.25));vec3 c=mix(sH,sT,smoothstep(0.,.55,y));
 if(y<0.){vec2 g=d.xz/max(-y,.06);float cl=smoothstep(.44,.72,fb(g*1.1+time*.012));vec3 sea=mix(mix(sH,sD,.25),sD,smoothstep(0.,-.75,y));c=mix(sea,wc,cl*mix(.75,.4,night)*smoothstep(0.,-.12,y));c=mix(sH,c,smoothstep(0.,-.16,y));}
 else{float cl=smoothstep(.5,.8,fb(d.xz/(y+.25)*1.5+time*.01));c=mix(c,wc,cl*mix(.7,.25,night)*smoothstep(0.,.2,y));}
 if(night>.5){vec2 sp=vec2(atan(d.x,d.z),d.y)*70.;vec2 ci=floor(sp);float st=step(.965,h2(ci))*smoothstep(.3,.05,length(fract(sp)-.5));c+=st*(.5+.5*sin(time*2.+h2(ci+3.)*40.))*vec3(1.,.97,.85);}
 c+=vec3(1.,.9,.6)*pow(max(dot(d,L),0.),160.)*.9*(1.-night)+vec3(1.,.85,.55)*pow(max(dot(d,L),0.),9.)*.13*(1.-night);o=vec4(c,1.);}`;
const PVS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec2 k;layout(location=2) in vec4 c;uniform mat4 VP;out vec2 u;out vec4 v;void main(){u=k;v=c;gl_Position=VP*vec4(p,1.);}`;
const PFS = `#version 300 es
precision mediump float;in vec2 u;in vec4 v;out vec4 o;void main(){float q=-v.a,a;if(q<0.)a=v.a*smoothstep(1.,.35,length(u));else if(q<=1.01)a=q;else if(q<=3.5)a=(q-2.)*smoothstep(1.,.86,length(u));else{vec2 b=abs(u);a=(q-4.)*(smoothstep(.16,.03,b.x*b.y*3.2+max(b.x,b.y)*.09)+smoothstep(.45,.0,length(u))*.6);a=min(a,1.);}if(a<.01)discard;o=vec4(v.rgb,a);}`;

export interface Part { p: V3; v: V3; size: number; c: V3; life: number; t: number; g: number; soft: boolean; a: number; spin: number; shape?: number }
export class Renderer {
  gl: WebGL2RenderingContext; private main: any; private sh: any; private bg: any; private pt: any; private depth: WebGLTexture; private fbo: WebGLFramebuffer; private white: WebGLTexture; private pbuf: WebGLBuffer; private pvao: WebGLVertexArrayObject;
  root = new Node3(); parts: Part[] = []; eye: V3 = [0, 0, 0]; vp: M4 = m4.id(); L: V3 = norm([-0.18, 0.95, 0.62]); W = 1; H = 1; fov = 0.8; theme: Theme = THEME['']; draws = 0; tris = 0; private lvp: M4;
  constructor(public cv: HTMLCanvasElement) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })!; if (!gl) throw new Error('webgl2');
    this.main = this.prog(VS, FS); this.sh = this.prog(SVS, SFS); this.bg = this.prog(BVS, BFS); this.pt = this.prog(PVS, PFS);
    this.depth = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.depth); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 2048, 2048, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fbo = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.white = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.white); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.pbuf = gl.createBuffer()!; this.pvao = gl.createVertexArray()!; gl.bindVertexArray(this.pvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf); [[3, 0], [2, 12], [4, 20]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o); });
    const l: V3 = [this.L[0] * 20, this.L[1] * 20, this.L[2] * 20]; this.lvp = m4.mul(m4.ortho(8.6, 1, 45), m4.look(l, [0, 0, 0]));
  }
  private prog(v: string, f: string) { const gl = this.gl, p = gl.createProgram()!; for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) + ''); gl.attachShader(p, s); } gl.linkProgram(p); const u: Record<string, WebGLUniformLocation> = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i)!; u[a.name] = gl.getUniformLocation(p, a.name)!; } return { p, u }; }
  private sky(u: any) { const gl = this.gl, t = this.theme; gl.uniform3fv(u.sT, t.top); gl.uniform3fv(u.sH, t.hor); gl.uniform3fv(u.sD, t.deep); gl.uniform1f(u.night, t.night); }
  mesh(g: Geo): Mesh { const gl = this.gl, vao = gl.createVertexArray()!, buf = gl.createBuffer()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.v), gl.STATIC_DRAW); let o = 0; [3, 3, 3, 2, 2].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, o); o += n * 4; }); gl.bindVertexArray(null); const n = g.v.length / 13; g.v = []; return { vao, buf, n }; }
  free(n: Node3) { if (n.mesh) { this.gl.deleteVertexArray(n.mesh.vao); this.gl.deleteBuffer(n.mesh.buf); n.mesh = null; } }
  node(f: (g: Geo) => void) { const g = new Geo(); f(g); return new Node3(this.mesh(g)); }
  texture(cv: HTMLCanvasElement, old?: WebGLTexture) { const gl = this.gl, t = old ?? gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; }
  resize(w: number, h: number, dpr: number) { this.W = w; this.H = h; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
  project(p: V3): [number, number, number] { const m = this.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * this.W, (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * this.H, w]; }
  render(eye: V3, target: V3, time: number, dt: number) {
    const gl = this.gl; if (gl.isContextLost()) return; this.eye = eye; const view = m4.look(eye, target); this.vp = m4.mul(m4.persp(this.fov, this.W / this.H, 0.3, 160), view);
    const list: Node3[] = [], tr: Node3[] = []; const visit = (n: Node3, w: M4) => { if (!n.show) return; n.w = m4.mul(w, m4.trs(n.p, n.r, n.s)); if (n.mesh) (n.alpha < 1 ? tr : list).push(n); for (const k of n.kids) visit(k, n.w); }; visit(this.root, m4.id());
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.sh.p); gl.uniformMatrix4fv(this.sh.u.VP, false, this.lvp); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    for (const n of list) if (n.shadow) { gl.uniformMatrix4fv(this.sh.u.M, false, n.w); gl.bindVertexArray(n.mesh!.vao); gl.drawArrays(gl.TRIANGLES, 0, n.mesh!.n); }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    // 空
    gl.disable(gl.CULL_FACE); gl.useProgram(this.bg.p); gl.depthFunc(gl.ALWAYS); gl.depthMask(false); const t = Math.tan(this.fov / 2); gl.uniform3f(this.bg.u.F, -view[2], -view[6], -view[10]); gl.uniform3f(this.bg.u.X, view[0], view[4], view[8]); gl.uniform3f(this.bg.u.Y, view[1], view[5], view[9]); gl.uniform2f(this.bg.u.tn, t * this.W / this.H, t); gl.uniform3fv(this.bg.u.L, norm([-0.55, 0.35, -0.75])); gl.uniform1f(this.bg.u.time, time); this.sky(this.bg.u); gl.bindVertexArray(this.pvao); gl.disableVertexAttribArray(0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enableVertexAttribArray(0); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.enable(gl.CULL_FACE);
    const u = this.main.u; gl.useProgram(this.main.p); gl.uniformMatrix4fv(u.VP, false, this.vp); gl.uniformMatrix4fv(u.LVP, false, this.lvp); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.L, this.L); gl.uniform1f(u.time, time); this.sky(u); gl.uniform3fv(u.sunC, this.theme.sun); gl.uniform3fv(u.ambC, this.theme.amb); gl.uniform1i(u.sh, 0); gl.uniform1i(u.tex, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.depth); gl.activeTexture(gl.TEXTURE1);
    this.draws = 0; this.tris = 0; const draw = (n: Node3) => { gl.uniformMatrix4fv(u.M, false, n.w); gl.uniform3fv(u.tint, n.tint); gl.uniform3fv(u.addc, n.add); gl.uniform1f(u.alpha, n.alpha); gl.uniform2fv(u.uvo, n.uvo); gl.bindTexture(gl.TEXTURE_2D, n.tex ?? this.white); gl.bindVertexArray(n.mesh!.vao); gl.drawArrays(gl.TRIANGLES, 0, n.mesh!.n); this.draws++; this.tris += n.mesh!.n / 3; };
    // 輪郭（キャラだけ）：裏返した殻を少し太らせて暗く塗る
    gl.cullFace(gl.FRONT); for (const n of list) if (n.outline > 0) { gl.uniform1f(u.ol, n.outline); draw(n); } gl.cullFace(gl.BACK); gl.uniform1f(u.ol, 0);
    for (const n of list) { gl.uniform1f(u.toon, n.outline > 0 ? 1 : 0); draw(n); } gl.uniform1f(u.toon, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); tr.forEach(draw);
    // 粒（ほこり・紙吹雪・コイン）
    const R: V3 = [view[0], view[4], view[8]], U: V3 = [view[1], view[5], view[9]], d: number[] = [];
    for (const q of this.parts.slice()) { q.t += dt; if (q.t > q.life) { this.parts.splice(this.parts.indexOf(q), 1); continue; } if (q.t < 0) continue; q.v[1] -= q.g * dt; q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt; const k = q.t / q.life, sz = q.size * (q.soft ? 0.5 + k : 1), al = q.a * (1 - k * k), wob = q.soft || q.shape === 2 ? 1 : Math.cos(q.t * q.spin); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) d.push(q.p[0] + (R[0] * x * wob + U[0] * y) * sz, q.p[1] + (R[1] * x * wob + U[1] * y) * sz, q.p[2] + (R[2] * x * wob + U[2] * y) * sz, x, y, q.c[0], q.c[1], q.c[2], q.soft ? al : q.shape === 1 ? -(2 + al) : q.shape === 2 ? -(4 + al) : -al); }
    if (d.length) { gl.useProgram(this.pt.p); gl.uniformMatrix4fv(this.pt.u.VP, false, this.vp); gl.bindVertexArray(this.pvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, d.length / 9); }
    gl.depthMask(true);
  }
}
