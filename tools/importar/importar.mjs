// La Pizarra — importador diario de la LVBP desde el sistema público de estadísticas de MLB (statsapi.mlb.com).
// Lo corre una tarea de GitHub cada día. Hace tres cosas:
//   1) Rosters: agrega o actualiza a los peloteros activos de los 8 equipos (número, posición, batea/lanza).
//   2) Estadísticas de temporada para la transmisión: guarda en cada pelotero sus totales (player.ext).
//      La Pizarra suma en vivo lo del juego del día (ver LP.store.season).
//   3) Calendario: crea los juegos de toda la liga que falten y actualiza fecha y hora de los que aún no empiezan.
// Nunca toca un juego que ya tenga jugadas anotadas.
//
// Variables: LP_IMPORT_PASSWORD (secreto de GitHub), DRY_RUN=1 para solo mostrar lo que haría,
// FIXTURES=<carpeta> para probar sin internet (statsapi y base de datos leídos de archivos).
import fs from 'fs';
import path from 'path';

const SUPA = 'https://vfehrccqfpzsaxyedwbq.supabase.co';
const KEY = 'sb_publishable_xqx0Ibgqa2ozjMwrOqF9zg_Q5JpTGT0'; // clave PÚBLICA (la misma de la página)
const EMAIL = process.env.LP_IMPORT_EMAIL || 'jmarvalvargas+importador@gmail.com';
const CHAMP = 'LVBP2627', CAT = 'pro', SEASON = 2026, LEAGUE = 135, SPORT = 17;
const DRY = !!process.env.DRY_RUN, FIX = process.env.FIXTURES || '';
const MLB = 'https://statsapi.mlb.com';

// Equipos de MLB -> equipos de La Pizarra
const TEAM = { 692: 'ZUL', 693: 'LAR', 694: 'ANZ', 695: 'CAR', 696: 'MAG', 697: 'MAR', 698: 'LAG', 699: 'ARA' };
const tid = mlbId => TEAM[mlbId] ? `${CHAMP}-${CAT}-${TEAM[mlbId]}` : null;
const STADIUM = {
  ANZ: 'Estadio Alfonso «Chico» Carrasquel, Puerto La Cruz', ARA: 'Estadio José Pérez Colmenares, Maracay', LAG: 'Estadio Universitario de la UCV, Caracas',
  CAR: 'Estadio Monumental Simón Bolívar, Caracas', MAR: 'Estadio Nueva Esparta, Guatamare', MAG: 'Estadio José Bernardo Pérez, Valencia',
  ZUL: 'Estadio Luis Aparicio «El Grande», Maracaibo', LAR: 'Estadio Antonio Herrera Gutiérrez, Barquisimeto',
};
const POS = { P: 'P', TWP: 'P', C: 'C', '1B': '1B', '2B': '2B', '3B': '3B', SS: 'SS', LF: 'LF', CF: 'CF', RF: 'RF', OF: 'OF', IF: 'IF', DH: 'UT', UT: 'UT' };
const HAND = { R: 'D', L: 'Z', S: 'A', B: 'A' };

const log = { start: new Date().toISOString(), dry: DRY, players: { added: [], updated: 0, stats: 0, activated: [], deactivated: [] }, games: { added: 0, linked: 0, moved: [], skipped: 0 }, errors: [] };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const keyName = s => norm(s).split(' ').filter(w => !['jr', 'sr', 'ii', 'iii'].includes(w)).join(' ');
const shortKey = s => { const w = keyName(s).split(' '); return w.length > 1 ? w[0][0] + ' ' + w[w.length - 1] : w[0]; };
// Venezuela no cambia de horario: UTC-4 todo el año
const caracas = iso => { const d = new Date(new Date(iso).getTime() - 4 * 3600e3); return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) }; };
const today = caracas(new Date().toISOString()).date;
const tomorrow = caracas(new Date(Date.now() + 864e5).toISOString()).date;

async function getJSON(url, file) {
  if (FIX) return JSON.parse(fs.readFileSync(path.join(FIX, file), 'utf8'));
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': 'LaPizarra/1.0' } }); if (r.ok) return await r.json(); log.errors.push(url + ' -> ' + r.status); }
    catch (e) { log.errors.push(url + ' -> ' + e.message); }
    await new Promise(r => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error('No se pudo leer ' + url);
}

// ---------- Base de datos (como el usuario Importador; respeta la seguridad por filas) ----------
let TOKEN = '';
async function login() {
  if (FIX) return;
  const r = await fetch(SUPA + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: process.env.LP_IMPORT_PASSWORD }) });
  const j = await r.json(); if (!r.ok) throw new Error('No pude entrar como Importador: ' + (j.error_description || j.msg || r.status));
  TOKEN = j.access_token;
}
const H = () => ({ apikey: KEY, Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' });
async function select(table, query, file) {
  if (FIX) return JSON.parse(fs.readFileSync(path.join(FIX, file), 'utf8'));
  const out = []; let from = 0;
  for (;;) {
    const r = await fetch(`${SUPA}/rest/v1/${table}?${query}`, { headers: { ...H(), Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`Leer ${table}: ${r.status} ${await r.text()}`);
    const rows = await r.json(); out.push(...rows); if (rows.length < 1000) break; from += 1000;
  }
  return out;
}
async function upsert(table, rows) {
  if (!rows.length) return;
  if (DRY || FIX) { log[table + '_would_write'] = rows.length; return; }
  for (let i = 0; i < rows.length; i += 200) {
    const r = await fetch(`${SUPA}/rest/v1/${table}`, { method: 'POST', headers: { ...H(), Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) });
    if (!r.ok) throw new Error(`Guardar ${table}: ${r.status} ${await r.text()}`);
  }
}

// ---------- 1 y 2: rosters y estadísticas de temporada ----------
function statsOf(person, asOf) {
  const g = {}; (person.stats || []).forEach(s => { if (s.splits && s.splits[0]) g[s.group.displayName] = s.splits[0].stat; });
  const h = g.hitting, p = g.pitching, ext = { mlb: person.id, asOf };
  if (h) ext.bat = { G: h.gamesPlayed || 0, AB: h.atBats || 0, H: h.hits || 0, '2B': h.doubles || 0, '3B': h.triples || 0, HR: h.homeRuns || 0, RBI: h.rbi || 0, R: h.runs || 0, BB: h.baseOnBalls || 0, SO: h.strikeOuts || 0, SB: h.stolenBases || 0, AVE: h.avg || '.000' };
  if (p) ext.pit = { G: p.gamesPitched || 0, GS: p.gamesStarted || 0, OUTS: p.outs || 0, ER: p.earnedRuns || 0, R: p.runs || 0, H: p.hits || 0, BB: p.baseOnBalls || 0, SO: p.strikeOuts || 0, W: p.wins || 0, L: p.losses || 0, SV: p.saves || 0, IP: p.inningsPitched || '0.0', ERA: p.era || '0.00' };
  return ext;
}
async function syncRosters(players, todayState) {
  const changed = new Map();
  for (const [mlbId, abbr] of Object.entries(TEAM)) {
    const team = tid(mlbId);
    const j = await getJSON(`${MLB}/api/v1/teams/${mlbId}/roster?rosterType=active&season=${SEASON}&hydrate=person(stats(type=season,group=[hitting,pitching],sportId=${SPORT},season=${SEASON}))`, `roster${mlbId}.json`);
    const roster = (j.roster || []).filter(x => x.person);
    if (!roster.length) { log.errors.push(`${abbr}: MLB todavía no publica su roster activo`); continue; }
    const ours = players.filter(p => p.team === team && !p.provisional);
    // Si el equipo juega hoy: en curso -> no tocar sus estadísticas; ya terminó -> MLB ya lo incluye (se cuenta desde mañana)
    const ts = todayState[mlbId];
    const asOf = ts === 'final' ? tomorrow : today, keepStats = ts === 'live';
    if (keepStats) log.errors.push(`${abbr}: está jugando ahora; sus estadísticas se actualizan en la próxima corrida`);
    const seen = new Set();
    for (const x of roster) {
      const per = x.person, name = per.fullName;
      let p = ours.find(q => q.mlb === per.id) || ours.find(q => keyName(q.name) === keyName(name)) || ours.find(q => !q.mlb && shortKey(q.name) === shortKey(name));
      const pos = POS[(x.position || {}).abbreviation] || 'UT';
      const ext = statsOf(per, asOf);
      if (!p) {
        p = { id: 'MLB-' + per.id, team, name, num: x.jerseyNumber || '', pos, bats: HAND[(per.batSide || {}).code] || 'D', throws: HAND[(per.pitchHand || {}).code] || 'D', mlb: per.id, ext };
        players.push(p); ours.push(p); changed.set(p.id, p); log.players.added.push(`${abbr} ${name}`); seen.add(p.id); continue;
      }
      seen.add(p.id);
      const before = JSON.stringify(p);
      p.mlb = per.id;
      if (!p.num && x.jerseyNumber) p.num = x.jerseyNumber;
      if (per.batSide && HAND[per.batSide.code]) p.bats = HAND[per.batSide.code];
      if (per.pitchHand && HAND[per.pitchHand.code]) p.throws = HAND[per.pitchHand.code];
      if (!p.pos || ['UT', 'IF', 'OF'].includes(p.pos) || (pos === 'P') !== (p.pos === 'P')) p.pos = pos;
      if (p.inactive) { delete p.inactive; log.players.activated.push(`${abbr} ${p.name}`); }
      if (!keepStats || !p.ext) p.ext = ext;
      if (JSON.stringify(p) !== before) { changed.set(p.id, p); log.players.updated++; }
      if (ext.bat || ext.pit) log.players.stats++;
    }
    // Quien ya fue sincronizado y salió del roster activo queda «de baja» (sus estadísticas se conservan)
    ours.filter(p => p.mlb && !seen.has(p.id) && !p.inactive).forEach(p => { p.inactive = true; changed.set(p.id, p); log.players.deactivated.push(`${abbr} ${p.name}`); });
  }
  return [...changed.values()];
}

// ---------- 3: calendario ----------
async function schedule() {
  const j = await getJSON(`${MLB}/api/v1/schedule?sportId=${SPORT}&leagueId=${LEAGUE}&startDate=${SEASON}-10-01&endDate=${SEASON + 1}-02-28&gameType=R`, 'schedule.json');
  return j;
}
function todayStates(j) {
  const st = {};
  (j.dates || []).filter(d => d.date === today).flatMap(d => d.games).forEach(g => {
    const a = g.status.abstractGameState; // Preview | Live | Final
    [g.teams.away.team.id, g.teams.home.team.id].forEach(id => { const v = a === 'Live' ? 'live' : a === 'Final' && g.status.detailedState !== 'Postponed' ? 'final' : 'pre'; if (st[id] !== 'live') st[id] = v === 'pre' && st[id] ? st[id] : v; });
  });
  return st;
}
async function syncCalendar(games, j) {
  const mg = (j.dates || []).flatMap(d => d.games).filter(g => tid(g.teams.away.team.id) && tid(g.teams.home.team.id)).sort((a, b) => a.gameDate.localeCompare(b.gameDate));
  const changed = new Map();
  let num = Math.max(0, ...games.map(g => +g.num || 0));
  for (const m of mg) {
    const away = tid(m.teams.away.team.id), home = tid(m.teams.home.team.id);
    const when = caracas(m.gameDate);
    const day = m.officialDate || when.date;
    let g = games.find(x => x.mlbPk === m.gamePk)
      || games.find(x => !x.mlbPk && x.away === away && x.home === home && x.date === day)
      || games.find(x => !x.mlbPk && x.away === away && x.home === home && m.rescheduledFromDate && x.date === m.rescheduledFromDate);
    if (!g) {
      if (['Cancelled'].includes(m.status.detailedState)) continue;
      num++;
      g = { id: `${CHAMP}-${num}`, champ: CHAMP, cat: CAT, group: 'A', num, week: Math.floor((Date.parse(day) - Date.parse(`${SEASON}-10-12`)) / 6048e5) + 1, date: day, time: m.status.startTimeTBD ? '19:00' : when.time, stadium: STADIUM[TEAM[m.teams.home.team.id]] || (m.venue || {}).name || '', away, home, status: 'scheduled', events: [], mlbPk: m.gamePk, updatedAt: Date.now() };
      while (games.some(x => x.id === g.id)) g.id += 'b';
      games.push(g); changed.set(g.id, g); log.games.added++; continue;
    }
    const untouched = g.status === 'scheduled' && !(g.events || []).length && !g.lineups;
    // Un juego que ya empezó o tiene lineups NO se toca nunca (lo está manejando un anotador)
    if (!untouched) { log.games.skipped++; continue; }
    const before = JSON.stringify(g);
    if (!g.mlbPk) { g.mlbPk = m.gamePk; log.games.linked++; }
    {
      const t = m.status.startTimeTBD ? g.time : when.time;
      if (g.date !== day || g.time !== t) { log.games.moved.push(`${g.num}: ${g.date} ${g.time} -> ${day} ${t}`); g.date = day; g.time = t; }
      if (m.status.detailedState === 'Postponed') g.postponed = true; else delete g.postponed;
    }
    if (JSON.stringify(g) !== before) { g.updatedAt = Date.now(); changed.set(g.id, g); }
  }
  return [...changed.values()];
}

// ---------- Principal ----------
(async () => {
  try {
    await login();
    const teams = await select('teams', `select=id&champ_id=eq.${CHAMP}`, 'db-teams.json');
    const teamIds = new Set(teams.map(t => t.id));
    const players = (await select('players', 'select=id,team_id,data', 'db-players.json')).filter(r => teamIds.has(r.team_id)).map(r => ({ ...r.data, id: r.id, team: r.team_id }));
    const games = (await select('games', `select=id,data&champ_id=eq.${CHAMP}`, 'db-games.json')).map(r => ({ ...r.data, id: r.id }));
    log.before = { teams: teams.length, players: players.length, games: games.length };
    const sched = await schedule();
    const P = await syncRosters(players, todayStates(sched));
    const G = await syncCalendar(games, sched);
    await upsert('players', P.map(p => ({ id: p.id, team_id: p.team, data: p })));
    await upsert('games', G.map(g => ({ id: g.id, champ_id: g.champ, cat_id: g.cat, data: g })));
    log.after = { players: players.length, games: games.length, playersWritten: P.length, gamesWritten: G.length };
  } catch (e) { log.errors.push('FALLO: ' + e.message); process.exitCode = 1; }
  log.end = new Date().toISOString();
  fs.mkdirSync('registro', { recursive: true });
  fs.writeFileSync('registro/ultimo.json', JSON.stringify(log, null, 1));
  console.log(JSON.stringify({ ...log, players: { ...log.players, added: log.players.added.length } }, null, 1));
})();
