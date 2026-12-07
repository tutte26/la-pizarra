// La Pizarra — importador diario de la LVBP desde el sistema público de estadísticas de MLB (statsapi.mlb.com).
// (Corre a las 2:00 am y a las 4:00 pm; también con «Run workflow» en GitHub → Actions, o al cambiar este archivo.)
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
import { convert, complete, verify, E } from './convertir.mjs';

const SUPA = 'https://pryvbtddyewtcilkembg.supabase.co';
const KEY = 'sb_publishable_pD6J_KJUqrYZVjVBmCLrUg_eIH5pmiI'; // clave PÚBLICA (la misma de la página)
const EMAIL = process.env.LP_IMPORT_EMAIL || 'importador@lapizarra.invalid';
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

const log = { start: new Date().toISOString(), dry: DRY, players: { added: [], updated: 0, stats: 0, activated: [], deactivated: [], keptManual: [] }, games: { added: 0, linked: 0, moved: [], skipped: 0 }, results: { imported: [], failed: [], pending: 0 }, pitchCounts: { fixed: [], same: 0, skipped: [] }, errors: [] };
const CARIBES = `${CHAMP}-${CAT}-ANZ`;
const IMPORT_VER = 2; // al mejorar el convertidor se sube: los juegos importados con una versión anterior se vuelven a convertir // los juegos de Caribes los anota el dueño jugada por jugada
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
  // Un pelotero que pasó por dos equipos trae un bloque por equipo y uno con el total (sin equipo): se usa el total
  const g = {}; (person.stats || []).forEach(s => { const sp = s.splits && (s.splits.find(x => !x.team) || s.splits[0]); if (sp) g[s.group.displayName] = sp.stat; });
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
        while (players.some(q => q.id === p.id)) p.id += '-' + abbr; // mismo pelotero en otro equipo (cambio)
        players.push(p); ours.push(p); changed.set(p.id, p); log.players.added.push(`${abbr} ${name}`); seen.add(p.id); continue;
      }
      seen.add(p.id);
      const before = JSON.stringify(p);
      p.mlb = per.id;
      if (!p.num && x.jerseyNumber) p.num = x.jerseyNumber;
      if (per.batSide && HAND[per.batSide.code]) p.bats = HAND[per.batSide.code];
      if (per.pitchHand && HAND[per.pitchHand.code]) p.throws = HAND[per.pitchHand.code];
      if (!p.pos || ['UT', 'IF', 'OF'].includes(p.pos) || (pos === 'P') !== (p.pos === 'P')) p.pos = pos;
      // Solo se reactiva a quien el Importador dio de baja; una baja puesta a mano en La Pizarra se respeta
      if (p.inactive && p.autoBaja) { delete p.inactive; delete p.autoBaja; log.players.activated.push(`${abbr} ${p.name}`); }
      else if (p.inactive) log.players.keptManual.push(`${abbr} ${p.name}`);
      if (!keepStats || !p.ext) p.ext = ext;
      if (JSON.stringify(p) !== before) { changed.set(p.id, p); log.players.updated++; }
      if (ext.bat || ext.pit) log.players.stats++;
    }
    // Quien ya fue sincronizado y salió del roster activo queda «de baja» (sus estadísticas se conservan)
    ours.filter(p => p.mlb && !seen.has(p.id) && !p.inactive).forEach(p => { p.inactive = true; p.autoBaja = true; changed.set(p.id, p); log.players.deactivated.push(`${abbr} ${p.name}`); });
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
    if (/^Postponed/.test(m.status.detailedState)) {
      // pospuesto: no se mueve la fecha (puede que ya tenga la nueva); cuando MLB lo reprograme, la entrada nueva trae la fecha
      if (!g.postponed) g.postponed = true;
    } else {
      const t = m.status.startTimeTBD ? g.time : when.time;
      if (g.date !== day || g.time !== t) { log.games.moved.push(`${g.num}: ${g.date} ${g.time} -> ${day} ${t}`); g.date = day; g.time = t; }
      delete g.postponed;
      // dobles juegos a 7 innings (MLB lo trae como scheduledInnings)
      // (nunca se quitan: si el anotador puso 7 a mano, se respeta aunque MLB todavía diga 9)
      if (m.scheduledInnings && m.scheduledInnings !== 9 && g.innings !== m.scheduledInnings) { g.innings = m.scheduledInnings; log.games.moved.push(`${g.num}: ${g.innings} innings`); }
    }
    if (JSON.stringify(g) !== before) { g.updatedAt = Date.now(); changed.set(g.id, g); }
  }
  return [...changed.values()];
}

// ---------- 4: resultados jugada a jugada de los juegos sin Caribes ----------
const HAND2 = { R: 'D', L: 'Z', S: 'A', B: 'A' };
async function importResults(games, players, sched, cat, teamName) {
  const nameOf = id => (players.find(p => p.id === id) || {}).name || 'Jugador';
  const out = [], newPlayers = [];
  const mg = (sched.dates || []).flatMap(d => d.games).filter(m => m.status.abstractGameState === 'Final' && !['Postponed', 'Cancelled', 'Suspended'].includes(m.status.detailedState) && tid(m.teams.away.team.id) && tid(m.teams.home.team.id));
  for (const m of mg) {
    const away = tid(m.teams.away.team.id), home = tid(m.teams.home.team.id);
    if (away === CARIBES || home === CARIBES) continue;
    const g = games.find(x => x.mlbPk === m.gamePk);
    const redo = g && g.imported === 'mlb' && (g.importVer || 1) < IMPORT_VER; // importado con un convertidor anterior
    if (!g || (!redo && (g.status !== 'scheduled' || (g.events || []).length || g.lineups))) continue; // ya importado o anotado a mano
    log.results.pending++;
    let feed;
    try { feed = await getJSON(`${MLB}/api/v1.1/game/${m.gamePk}/feed/live`, `feed${m.gamePk}.json`); }
    catch (e) { log.results.failed.push(`${g.num} ${m.gamePk}: no se pudo leer (${e.message})`); continue; }
    // MLB -> pelotero de La Pizarra (por equipo); crea los que falten
    const byTeam = { away, home };
    const map = {};
    ['away', 'home'].forEach(side => {
      const team = byTeam[side];
      Object.values(feed.liveData.boxscore.teams[side].players).forEach(bp => {
        const id = bp.person.id;
        const ours = players.filter(p => p.team === team && !p.provisional);
        let p = ours.find(q => q.mlb === id) || ours.find(q => keyName(q.name) === keyName(bp.person.fullName));
        if (!p) {
          const per = (feed.gameData.players || {})['ID' + id] || {};
          p = { id: 'MLB-' + id, team, name: bp.person.fullName, num: bp.jerseyNumber || per.primaryNumber || '', pos: POS[(per.primaryPosition || {}).abbreviation] || POS[(bp.position || {}).abbreviation] || 'UT', bats: HAND2[(per.batSide || {}).code] || 'D', throws: HAND2[(per.pitchHand || {}).code] || 'D', mlb: id };
          while (players.some(q => q.id === p.id && q.team !== team)) p.id += '-' + TEAM[m.teams[side].team.id];
          players.push(p); newPlayers.push(p);
        } else if (!p.mlb) { p.mlb = id; newPlayers.push(p); }
        map[id] = p.id;
      });
    });
    const pid = id => map[id] || ('MLB-' + id);
    try {
      const c = convert(feed, pid);
      const draft = { ...g, status: 'final', lineups: c.lineups, pitchers: c.pitchers, events: c.events };
      { const si = feed.liveData.linescore.scheduledInnings; if (si && si !== 9) draft.innings = si; else delete draft.innings; } // dobles juegos a 7
      complete(draft, cat);
      const v = verify(feed, draft, pid, cat);
      delete draft._fixes;
      if (!v.ok) { log.results.failed.push(`${g.num} ${m.gamePk}: ${v.diffs.slice(0, 4).join('; ')}`); continue; }
      const dec = feed.liveData.decisions || {};
      draft.decOverride = { W: dec.winner ? pid(dec.winner.id) : null, L: dec.loser ? pid(dec.loser.id) : null, S: dec.save ? pid(dec.save.id) : null };
      const off = {}; (feed.liveData.boxscore.officials || []).forEach(o => { off[o.officialType] = o.official.fullName; });
      const st = feed.gameData.datetime && feed.gameData.datetime.dateTime ? caracas(feed.gameData.datetime.dateTime).time : g.time;
      draft.meta = { start: st, umps: { ppal: off['Home Plate'] || '', b1: off['First Base'] || '', b2: off['Second Base'] || '', b3: off['Third Base'] || '' }, scorers: {} };
      draft.imported = 'mlb'; draft.importVer = IMPORT_VER; draft.updatedAt = Date.now();
      draft.news = E.chronicle(E.replay(draft, nameOf, cat), teamName(away), teamName(home), nameOf, cat);
      delete draft.postponed;
      Object.assign(g, draft); out.push(g);
      log.results.imported.push(`${g.num} ${TEAM[m.teams.away.team.id]} ${v.score.away} - ${v.score.home} ${TEAM[m.teams.home.team.id]}${v.soft.length ? ' (dif. menores: ' + v.soft.slice(0, 2).join('; ') + ')' : ''}`);
    } catch (e) { log.results.failed.push(`${g.num} ${m.gamePk}: ${e.message}`); }
  }
  // juegos ya importados sin crónica (importados antes de que existiera)
  games.filter(g => g.imported === 'mlb' && g.status === 'final' && !g.news && !out.includes(g)).forEach(g => {
    g.news = E.chronicle(E.replay(g, nameOf, cat), teamName(g.away), teamName(g.home), nameOf, cat); g.updatedAt = Date.now(); out.push(g); log.results.news = (log.results.news || 0) + 1;
  });
  return { games: out, players: newPlayers };
}

// ---------- 5: conteo oficial de lanzamientos en los juegos anotados a mano ----------
// Solo agrega game.npOverride (lanzamientos y strikes por pitcher). Nunca cambia las jugadas.
async function syncPitchCounts(games, players, sched, cat) {
  const out = [];
  const mg = (sched.dates || []).flatMap(d => d.games).filter(m => m.status.abstractGameState === 'Final' && tid(m.teams.away.team.id) && tid(m.teams.home.team.id));
  const byMlb = {}; players.forEach(p => { if (p.mlb) (byMlb[p.mlb] = byMlb[p.mlb] || []).push(p.id); });
  for (const g of games) {
    if (g.status !== 'final' || g.imported || !(g.events || []).length || g.npSynced) continue;
    const cands = mg.filter(m => m.gamePk === g.mlbPk || ((m.officialDate === g.date) && tid(m.teams.away.team.id) === g.away && tid(m.teams.home.team.id) === g.home));
    const m = cands.find(x => x.gamePk === g.mlbPk) || (cands.length === 1 ? cands[0] : null);
    if (!m) continue;
    let feed;
    try { feed = await getJSON(`${MLB}/api/v1.1/game/${m.gamePk}/feed/live`, `feed${m.gamePk}.json`); } catch (e) { log.pitchCounts.skipped.push(`${g.num}: no se pudo leer MLB`); continue; }
    const st = E.replay({ ...g, npOverride: null }, x => x, cat), ls = feed.liveData.linescore.teams;
    if (st.score.away !== ls.away.runs || st.score.home !== ls.home.runs) { log.pitchCounts.skipped.push(`${g.num}: el marcador no coincide con MLB (${st.score.away}-${st.score.home} vs ${ls.away.runs}-${ls.home.runs})`); continue; }
    const ov = {}; const txt = [];
    ['away', 'home'].forEach(side => Object.values(feed.liveData.boxscore.teams[side].players).forEach(bp => {
      const q = (bp.stats || {}).pitching || {}; if (!q.numberOfPitches) return;
      const id = (byMlb[bp.person.id] || []).find(x => st.pit[x]); const mine = id && st.pit[id]; if (!mine) return; // el registro que está en este juego
      if (mine.NP !== q.numberOfPitches || (q.strikes != null && mine.STR !== q.strikes)) { ov[id] = { NP: q.numberOfPitches, STR: q.strikes != null ? q.strikes : mine.STR }; txt.push(`${bp.person.fullName} ${mine.NP}→${q.numberOfPitches}`); }
    }));
    g.mlbPk = g.mlbPk || m.gamePk; g.npSynced = today; g.updatedAt = Date.now();
    if (Object.keys(ov).length) { g.npOverride = ov; log.pitchCounts.fixed.push(`${g.num}: ${txt.join(', ')}`); } else log.pitchCounts.same++;
    out.push(g);
  }
  return out;
}

// ---------- Principal ----------
(async () => {
  try {
    await login();
    const teams = await select('teams', `select=id,data&champ_id=eq.${CHAMP}`, 'db-teams.json');
    const teamName = id => ((teams.find(t => t.id === id) || {}).data || {}).name || id;
    const teamIds = new Set(teams.map(t => t.id));
    const players = (await select('players', 'select=id,team_id,data', 'db-players.json')).filter(r => teamIds.has(r.team_id)).map(r => ({ ...r.data, id: r.id, team: r.team_id }));
    const games = (await select('games', `select=id,data&champ_id=eq.${CHAMP}`, 'db-games.json')).map(r => ({ ...r.data, id: r.id }));
    log.before = { teams: teams.length, players: players.length, games: games.length };
    const sched = await schedule();
    const P = await syncRosters(players, todayStates(sched));
    const G = await syncCalendar(games, sched);
    const champ = (await select('champs', `select=id,data&id=eq.${CHAMP}`, 'db-champs.json'))[0];
    const cat = ((champ && champ.data.categories) || []).find(k => k.id === CAT) || { innings: 9, dh: true, extra: { from: 10, bases: [2] }, eraBase: 9 };
    const R = await importResults(games, players, sched, cat, teamName);
    const allP = new Map(P.map(p => [p.id, p])); R.players.forEach(p => allP.set(p.id, p));
    const allG = new Map(G.map(g => [g.id, g])); R.games.forEach(g => allG.set(g.id, g));
    (await syncPitchCounts(games, players, sched, cat)).forEach(g => allG.set(g.id, g));
    await upsert('players', [...allP.values()].map(p => ({ id: p.id, team_id: p.team, data: p })));
    await upsert('games', [...allG.values()].map(g => ({ id: g.id, champ_id: g.champ, cat_id: g.cat, data: g })));
    log.after = { players: players.length, games: games.length, playersWritten: allP.size, gamesWritten: allG.size, resultsImported: R.games.length };
  } catch (e) { log.errors.push('FALLO: ' + e.message); process.exitCode = 1; }
  log.end = new Date().toISOString();
  fs.mkdirSync('registro', { recursive: true });
  fs.writeFileSync('registro/ultimo.json', JSON.stringify(log, null, 1));
  console.log(JSON.stringify({ ...log, players: { ...log.players, added: log.players.added.length } }, null, 1));
})();
