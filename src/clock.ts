// 時間とアニメーションの管理。すべてここを通すので、早送りや検証用のコマ送りができる。
type Tw = { t: number; d: number; f: (k: number) => void; done: () => void };
const list: Tw[] = [];
export const clock = { now: 0, speed: 1 };
export function step(dt: number) {
  const d = dt * clock.speed; clock.now += dt;
  for (const w of list.slice()) { w.t += d; const k = Math.min(1, w.t / w.d); w.f(k); if (k >= 1) { list.splice(list.indexOf(w), 1); w.done(); } }
}
export const tween = (sec: number, f: (k: number) => void) => new Promise<void>(done => { list.push({ t: 0, d: Math.max(0.001, sec), f, done }); });
export const wait = (sec: number) => tween(sec, () => {});
export const clearTweens = () => { list.length = 0; };
export const ease = { out: (k: number) => 1 - (1 - k) ** 3, io: (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2), back: (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 };
