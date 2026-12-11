// ルールの数値はすべてここに集約。単位は「万」。
export type CharId = 'haru' | 'riri' | 'gen' | 'sora' | 'koto' | 'mogu';
export type CardId = 'shield' | 'navi' | 'discount' | 'boost' | 'guard';
export type Band = 'small' | 'mid' | 'big';
export type Tile =
  | { kind: 'land'; name: string; color: number; price: number }
  | { kind: 'spot'; name: string; price: number }
  | { kind: 'event'; name: string }
  | { kind: 'game'; name: string }
  | { kind: 'start' | 'sky' | 'fest' | 'onsen'; name: string };

export const RULES = {
  startCash: 200,
  seatBonus: [0, 16, 40, 64], // 後の番ほど初期資金を少し上乗せ（先手有利を消す）
  salary: 46,
  maxRounds: 15,
  winFromRound: 3,
  build: [1, 0.6, 0.9, 1.4, 2.0], // 土地代に対する倍率（更地, レジデンス, オフィス, スカイタワー, ランドマーク）
  toll: [0.35, 0.9, 2.0, 3.8, 6.5],
  takeover: 1.3,
  takeoverLandmark: 2.5,
  sell: 0.8,
  discount: 0.7,
  boost: 1.5,
  hand: 2,
  miniPrize: [12, 30, 60], // ミニゲーム「カミナリよけ」：1回、2回、3回成功したときの賞金
  spotToll: 10, // 名所1つの通行料。持っている名所の数で 2倍→4倍→8倍
};
export const LEVELS = ['更地', 'レジデンス', 'オフィス', 'スカイタワー', 'ランドマーク'];
export interface CharDef { name: string; job: string; skill: string; build: number; income: number; toll: number; salary: number; take: number; aim: number }
const base = { build: 1, income: 1, toll: 1, salary: 1, take: 1, aim: 0 };
export const CHARS: Record<CharId, CharDef> = {
  haru: { ...base, name: 'ハル', job: '若き建築家', skill: '建設費 −15%', build: 0.85 },
  riri: { ...base, name: 'リリ', job: '旅する記者', skill: 'イベント収入 +30%', income: 1.3 },
  gen: { ...base, name: 'ゲン', job: '市場の大将', skill: '払う通行料 −15%', toll: 0.85 },
  sora: { ...base, name: 'ソラ', job: '気球乗り', skill: 'STARTの給料 +15%', salary: 1.15 },
  koto: { ...base, name: 'コト', job: '骨董屋の娘', skill: '買収の代金 −12%', take: 0.88 },
  mogu: { ...base, name: 'モグ', job: '町の発明家', skill: 'サイコロの狙い +10%', aim: 0.1 },
};
export const CARDS: Record<CardId, { name: string; desc: string; when: string }> = {
  shield: { name: 'バリア', desc: '通行料を1回だけ払わない', when: '相手の土地に止まったとき' },
  navi: { name: 'ナビ', desc: '出目を2〜12から選ぶ', when: 'サイコロを振る前' },
  discount: { name: '工事セール', desc: '建物の建設費が30%引き', when: '建てるとき' },
  boost: { name: '値上げ', desc: '次の自分の番まで、自分の通行料が1.5倍', when: 'サイコロを振る前' },
  guard: { name: '守りの鐘', desc: '次の自分の番まで、土地を買収されない', when: 'サイコロを振る前' },
};
/** どれも同じ確率（8分の1）で出る */
export const EVENTS = [
  { id: 'tour', name: '観光ブーム', desc: '旅行客が大集合！ 30万もらう' },
  { id: 'hit', name: '名物が大ヒット', desc: 'おみやげが売り切れ！ 20万もらう' },
  { id: 'cardA', name: '旅人のおくりもの', desc: 'スキルカードを1枚もらう' },
  { id: 'wind', name: '追い風', desc: '3マス先へ進む' },
  { id: 'gift', name: 'お祝いパレード', desc: '全員から8万ずつもらう' },
  { id: 'cardB', name: '古い宝箱', desc: 'スキルカードを1枚もらう' },
  { id: 'storm', name: '大嵐', desc: '建物1段階につき2万の修理費' },
  { id: 'tax', name: '空港税', desc: '現金の10%を払う' },
] as const;
const L = (name: string, color: number, price: number): Tile => ({ kind: 'land', name, color, price });
const EV: Tile = { kind: 'event', name: 'イベント' };
const GM: Tile = { kind: 'game', name: 'ミニゲーム' };
const SP = (name: string): Tile => ({ kind: 'spot', name, price: 8 });
// 1辺 = 角 + 土地2 + イベント + 名所 + イベント（2辺はミニゲーム）+ 土地2
export const TILES: Tile[] = [
  { kind: 'start', name: 'START' }, L('ハノイ', 0, 12), L('マニラ', 0, 13), EV, SP('風車の丘'), EV, L('バンコク', 1, 15), L('ムンバイ', 1, 16),
  { kind: 'sky', name: 'スカイポート' }, L('カイロ', 2, 18), L('イスタンブール', 2, 20), EV, SP('灯台岬'), GM, L('アテネ', 3, 22), L('リスボン', 3, 24),
  { kind: 'fest', name: 'フェス広場' }, L('リオ', 4, 26), L('バンクーバー', 4, 28), EV, SP('虹の滝'), EV, L('シドニー', 5, 30), L('ドバイ', 5, 32),
  { kind: 'onsen', name: '雲の温泉' }, L('ロンドン', 6, 35), L('パリ', 6, 38), EV, SP('星見の塔'), GM, L('ニューヨーク', 7, 42), L('東京', 7, 46),
];
export const N = TILES.length, SIDE = N / 4;
export const LANDS = TILES.map((t, i) => (t.kind === 'land' ? i : -1)).filter(i => i >= 0);
export const SPOTS = TILES.map((t, i) => (t.kind === 'spot' ? i : -1)).filter(i => i >= 0);
/** 持ち主がつくマス（土地＋名所） */
export const OWNABLE = TILES.map((t, i) => (t.kind === 'land' || t.kind === 'spot' ? i : -1)).filter(i => i >= 0);
export const GROUPS = Array.from({ length: 8 }, (_, c) => LANDS.filter(i => (TILES[i] as any).color === c));
export const LINES = Array.from({ length: 4 }, (_, s) => LANDS.filter(i => Math.floor(i / SIDE) === s));
export const isCorner = (i: number) => i % SIDE === 0;
