import type { Db, Profile, Room } from './core.ts';
export function memoryDb(): Db { const players = new Map<string, Profile>(), tokens = new Map<string, string>(), rooms = new Map<string, Room>(), res: any[] = []; const cp = <T>(v: T): T => structuredClone(v);
  return {
    async tokenOwner(h) { return tokens.get(h) ?? null; }, async addToken(h, p) { tokens.set(h, p); }, async player(id) { const p = players.get(id); return p ? cp(p) : null; },
    async newPlayer(p) { const x = { ...cp(p), id: crypto.randomUUID() }; players.set(x.id, x); return cp(x); }, async savePlayer(p) { if (players.get(p.id)!.rev !== p.rev) return false; p.rev++; players.set(p.id, cp(p)); return true; }, async byHandover(h) { for (const p of players.values()) if (p.handover === h) return cp(p); return null; },
    // テストで中身をのぞけるよう room はそのまま返し、更新は saveRoom で置きかえる
    async room(c) { const r = rooms.get(c); if (!r) return null; return new Error().stack?.includes('core.ts') ? cp(r) : r; }, async newRoom(r) { if (rooms.has(r.code)) return false; rooms.set(r.code, cp(r)); return true; },
    async saveRoom(r) { if (rooms.get(r.code)!.ver !== r.ver) return false; r.ver++; const x = cp(r); delete (x as any).justOver; rooms.set(r.code, x); return true; },
    async addResults(rows) { res.push(...rows); },
    async topRates() { return [...players.values()].filter(p => (p.rgames ?? 0) > 0).sort((a, b) => (b.rate ?? 1000) - (a.rate ?? 1000)).map(p => ({ player: p.id, name: p.name, rate: p.rate ?? 1000, rgames: p.rgames ?? 0 })); },
    async deleteTokens(p) { for (const [h, q] of tokens) if (q === p) tokens.delete(h); },
    async ranking(me, since) { const mine = new Set(res.filter(r => r.player === me).map(r => r.game)); const o = new Map<string, any>(); for (const r of res) if (mine.has(r.game) && r.at >= since) { const x = o.get(r.player) ?? { player: r.player, name: players.get(r.player)!.name, games: 0, wins: 0, sum: 0 }; x.games++; x.wins += r.rank === 1 ? 1 : 0; x.sum += r.rank; x.avg = x.sum / x.games; o.set(r.player, x); } return [...o.values()]; },
  }; }
