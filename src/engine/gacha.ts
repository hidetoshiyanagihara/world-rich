// ガチャ。景品は見た目だけで、強さには一切関わらない。確率はそのまま画面に出す。
export type Rare = 'N' | 'R' | 'SR' | 'SSR';
export type Kind = 'cos' | 'dice' | 'board' | 'land' | 'stamp';
export interface Item { id: string; kind: Kind; name: string; rare: Rare; char?: string }
export const RATES: Record<Rare, number> = { N: 0.55, R: 0.33, SR: 0.1, SSR: 0.02 };
export const PITY = 30, COST = 50, GIFT = 300;
export const BACK: Record<Rare, number> = { N: 5, R: 10, SR: 25, SSR: 100 };
export const KIND_NAME: Record<Kind, string> = { cos: '衣装', dice: 'サイコロ', board: '空と島', land: 'ランドマーク', stamp: 'スタンプ' };
const it = (id: string, kind: Kind, name: string, rare: Rare, char?: string): Item => ({ id, kind, name, rare, char });
export const ITEMS: Item[] = [
  it('c_haru1', 'cos', 'ハル：夜の現場', 'R', 'haru'), it('c_haru2', 'cos', 'ハル：金のヘルメット', 'SR', 'haru'),
  it('c_riri1', 'cos', 'リリ：ミントの春', 'N', 'riri'), it('c_riri2', 'cos', 'リリ：赤いベレー', 'R', 'riri'),
  it('c_gen1', 'cos', 'ゲン：祭りの紅', 'N', 'gen'), it('c_gen2', 'cos', 'ゲン：黒と金', 'R', 'gen'),
  it('c_sora1', 'cos', 'ソラ：若葉の風', 'N', 'sora'), it('c_sora2', 'cos', 'ソラ：夜空の飛行士', 'R', 'sora'),
  it('c_koto1', 'cos', 'コト：朝顔', 'N', 'koto'), it('c_koto2', 'cos', 'コト：紅白の晴れ着', 'SR', 'koto'),
  it('c_mogu1', 'cos', 'モグ：オレンジ工房', 'N', 'mogu'), it('c_mogu2', 'cos', 'モグ：夜の研究所', 'R', 'mogu'),
  it('d_red', 'dice', 'トマト', 'N'), it('d_blue', 'dice', 'ラムネ', 'N'), it('d_mint', 'dice', 'ミント', 'N'), it('d_choco', 'dice', 'チョコ', 'R'), it('d_ink', 'dice', '墨', 'R'), it('d_sakura', 'dice', '桜もち', 'R'), it('d_gold', 'dice', '純金', 'SR'), it('d_star', 'dice', '流れ星', 'SSR'),
  it('b_sunset', 'board', '夕焼けの島', 'R'), it('b_sakura', 'board', '桜の島', 'SR'), it('b_snow', 'board', '雪の島', 'SR'), it('b_night', 'board', '星空の島', 'SSR'),
  it('l_brick', 'land', 'れんがの塔', 'N'), it('l_jade', 'land', '翡翠の塔', 'R'), it('l_rose', 'land', 'ばら色の塔', 'SR'), it('l_ice', 'land', '氷の塔', 'SSR'),
  it('s_thanks', 'stamp', 'ごちそうさま！', 'N'), it('s_wait', 'stamp', 'ちょっと待って', 'N'), it('s_revenge', 'stamp', 'この借りは返す', 'N'), it('s_lucky', 'stamp', '今日はついてる', 'R'),
];
export const FREE_STAMPS = [['f_hi', 'よろしく！'], ['f_nice', 'ナイス！'], ['f_ouch', 'いたた…'], ['f_gg', 'ありがとう！']] as const;
const pool = (r: Rare) => ITEMS.filter(i => i.rare === r);
export const itemRate = (id: string) => { const i = ITEMS.find(x => x.id === id)!; return RATES[i.rare] / pool(i.rare).length; };
export interface Purse { coins: number; pity: number; items: string[] }
/** rnd は0以上1未満の乱数。1つ目でレア度、2つ目で景品を決める */
export function pull<T extends Purse>(p: T, rnd: () => number): { state: T; item: Item; dup: boolean; back: number } {
  if (p.coins < COST) throw new Error('コインが足りません');
  let x = rnd(), rare: Rare = 'N'; if (p.pity + 1 >= PITY) rare = 'SSR'; else for (const r of ['N', 'R', 'SR', 'SSR'] as Rare[]) { rare = r; if (x < RATES[r]) break; x -= RATES[r]; }
  const list = pool(rare), item = list[Math.min(list.length - 1, Math.floor(rnd() * list.length))], dup = p.items.includes(item.id), back = dup ? BACK[rare] : 0;
  return { state: { ...p, coins: p.coins - COST + back, pity: rare === 'SSR' ? 0 : p.pity + 1, items: dup ? p.items : [...p.items, item.id] }, item, dup, back };
}
/** 1試合の報酬コイン */
export const reward = (rank: number) => [120, 90, 70, 60][Math.max(0, Math.min(3, rank - 1))];
/** 装備の枠：dice / board / land / cos:キャラ名 */
export function equipOk(items: string[], slot: string, id: string) { if (!/^(dice|board|land|cos:(haru|riri|gen|sora|koto|mogu))$/.test(slot)) return false; if (id === '') return true; const i = ITEMS.find(x => x.id === id); return !!i && items.includes(id) && (i.kind === 'cos' ? 'cos:' + i.char : i.kind) === slot; }
