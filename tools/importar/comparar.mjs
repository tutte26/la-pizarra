// Descarga (solo lectura) los juegos de Caribes en La Pizarra y los feeds de MLB de esos juegos
import fs from 'fs'; import zlib from 'zlib';
const SUPA = 'https://vfehrccqfpzsaxyedwbq.supabase.co', KEY = 'sb_publishable_xqx0Ibgqa2ozjMwrOqF9zg_Q5JpTGT0';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY };
const get = async (u, h) => { const r = await fetch(u, { headers: h || {} }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); };
fs.mkdirSync('out', { recursive: true });
const save = (f, t) => fs.writeFileSync('out/' + f + '.gz', zlib.gzipSync(t));
const games = await get(`${SUPA}/rest/v1/games?select=id,data,updated_at&champ_id=eq.LVBP2627&cat_id=eq.pro`, H);
const anz = JSON.parse(games).filter(r => r.data.away.endsWith('ANZ') || r.data.home.endsWith('ANZ'));
save('anz-games.json', JSON.stringify(anz));
save('champ.json', await get(`${SUPA}/rest/v1/champs?select=id,data&id=eq.LVBP2627`, H));
save('players.json', await get(`${SUPA}/rest/v1/players?select=id,team_id,data`, H));
const sched = await get('https://statsapi.mlb.com/api/v1/schedule?sportId=17&leagueId=135&teamId=694&startDate=2026-10-26&endDate=2026-10-29');
save('sched694.json', sched);
const idx = [];
for (const g of JSON.parse(sched).dates.flatMap(d => d.games)) {
  idx.push([g.gamePk, g.officialDate, g.status.detailedState, g.teams.away.team.name, g.teams.away.score, g.teams.home.team.name, g.teams.home.score]);
  if (g.status.abstractGameState !== 'Preview') save(`feed${g.gamePk}.json`, await get(`https://statsapi.mlb.com/api/v1.1/game/${g.gamePk}/feed/live`));
}
fs.writeFileSync('out/_index.json', JSON.stringify({ at: new Date().toISOString(), mlb: idx, ours: anz.map(r => [r.id, r.data.num, r.data.date, r.data.status, r.data.mlbPk, (r.data.events || []).length, r.updated_at]) }, null, 1));
