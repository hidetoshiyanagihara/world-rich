import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, Refuse } from './core.ts';
import type { Db, Profile, Room } from './core.ts';
declare const Deno: any;
const sb = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const ok = (r: any) => { if (r.error) throw r.error; return r.data; };
const sig = (r: Room) => [r.status, r.seq, r.size, r.host, r.stamps.at(-1)?.n ?? 0, r.seats.map(s => (s.player ?? '') + s.char).join()].join('|');
const prof = (p: Profile) => { const { id: _i, rev: _r, ...x } = p; return x; };
const P = 'id,rev,name,coins,pity,items,equip,cpu_day,cpu_count,cpu_at,handover,rate,rgames';
const db: Db = {
  async tokenOwner(h) { return ok(await sb.from('wr_tokens').select('player').eq('hash', h).maybeSingle())?.player ?? null; },
  async addToken(hash, player) { ok(await sb.from('wr_tokens').insert({ hash, player })); },
  async player(id) { return ok(await sb.from('wr_players').select(P).eq('id', id).maybeSingle()); },
  async newPlayer(p) { return ok(await sb.from('wr_players').insert(p).select(P).single()); },
  async savePlayer(p) { return ok(await sb.from('wr_players').update({ ...prof(p), rev: p.rev + 1 }).eq('id', p.id).eq('rev', p.rev).select('id')).length === 1; },
  async byHandover(h) { return ok(await sb.from('wr_players').select(P).eq('handover', h).maybeSingle()); },
  async room(code) { const r = ok(await sb.from('wr_rooms').select('ver,data').eq('code', code).maybeSingle()); return r ? { ...r.data, ver: r.ver } : null; },
  async newRoom(r) { const x = await sb.from('wr_rooms').insert({ code: r.code, sig: sig(r), data: r }); return !x.error; },
  async saveRoom(r) { const { justOver: _j, ...data } = r as any; return ok(await sb.from('wr_rooms').update({ ver: r.ver + 1, sig: sig(r), data, updated_at: new Date().toISOString() }).eq('code', r.code).eq('ver', r.ver).select('code')).length === 1; },
  async addResults(rows) { ok(await sb.from('wr_results').insert(rows.map(r => ({ ...r, at: new Date(r.at).toISOString() })))); },
  async ranking(p, since) { return ok(await sb.rpc('wr_ranking', { p, since: new Date(since).toISOString() })); },
  async topRates() { return (ok(await sb.from('wr_players').select('id,name,rate,rgames').gt('rgames', 0).order('rate', { ascending: false }).limit(50)) as any[]).map(r => ({ player: r.id, name: r.name, rate: r.rate, rgames: r.rgames })); },
  async deleteTokens(p) { ok(await sb.from('wr_tokens').delete().eq('player', p)); },
};
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type,apikey,authorization,x-wr', 'Access-Control-Allow-Methods': 'POST,OPTIONS', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
Deno.serve(async (q: Request) => {
  if (q.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
  try { if (q.method !== 'POST') throw new Refuse('POSTで送ってください'); const t = await q.text(); if (t.length > 4000) throw new Refuse('送る内容が大きすぎます'); return new Response(JSON.stringify(await handle({ db, now: Date.now, rnd: Math.random }, q.headers.get('x-wr'), JSON.parse(t))), { headers: H }); }
  catch (e) { const r = e instanceof Refuse; if (!r) console.error(e); return new Response(JSON.stringify({ error: r ? (e as Error).message : 'サーバーでエラーが起きました' }), { status: r ? 400 : 500, headers: H }); }
});
