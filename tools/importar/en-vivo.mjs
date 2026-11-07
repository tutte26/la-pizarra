// La Pizarra — pone al día un juego en vivo con el jugada a jugada de MLB y lo mantiene actualizado hasta que termine.
// Uso (en GitHub Actions, como el usuario Importador): JUEGO=LVBP2627-8 node tools/importar/en-vivo.mjs
// Variables: LP_IMPORT_PASSWORD (secreto), JUEGO (id del juego en La Pizarra), CADA (segundos entre lecturas, 30),
// HORAS (tiempo máximo, 5), FIXTURES=<carpeta> para probar sin internet (game.json, players.json, champ.json, feed.json), DRY_RUN=1.
import fs from 'fs';
import path from 'path';
import { convert, complete, verify, E } from './convertir.mjs';

const SUPA = 'https://vfehrccqfpzsaxyedwbq.supabase.co';
const KEY = 'sb_publishable_xqx0Ibgqa2ozjMwrOqF9zg_Q5JpTGT0'; // clave PÚBLICA
const EMAIL = process.env.LP_IMPORT_EMAIL || 'jmarvalvargas+importador@gmail.com';
const GAME_ID = process.env.JUEGO, EVERY = +(process.env.CADA || 30) * 1000, UNTIL = Date.now() + +(process.env.HORAS || 5) * 3600e3;
const FIX = process.env.FIXTURES || '', DRY = !!process.env.DRY_RUN || !!FIX;
const MLB = 'https://statsapi.mlb.com';
const TEAM = { 692: 'ZUL', 693: 'LAR', 694: 'ANZ', 695: 'CAR', 696: 'MAG', 697: 'MAR', 698: 'LAG', 699: 'ARA' };
const POS = { P: 'P', TWP: 'P', C: 'C', '1B': '1B', '2B': '2B', '3B': '3B', SS: 'SS', LF: 'LF', CF: 'CF', RF: 'RF', OF: 'OF', IF: 'IF', DH: 'UT', UT: 'UT' };
const HAND = { R: 'D', L: 'Z', S: 'A', B: 'A' };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const keyName = s => norm(s).split(' ').filter(w => !['jr', 'sr', 'ii', 'iii'].includes(w)).join(' ');
const caracas = iso => new Date(new Date(iso).getTime() - 4 * 3600e3).toISOString().slice(11, 16);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const log = { start: new Date().toISOString(), game: GAME_ID, writes: 0, last: null, history: [], errors: [] };
const saveLog = () => { fs.mkdirSync('registro', { recursive: true }); fs.writeFileSync('registro/en-vivo.json', JSON.stringify(log, null, 1)); };
const note = (txt) => { log.history.push(new Date().toISOString().slice(11, 19) + ' ' + txt); if (log.history.length > 400) log.history.shift(); console.log(txt); };

let TOKEN = '';
const H = () => ({ apikey: KEY, Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' });
async function login() {
  const r = await fetch(SUPA + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: process.env.LP_IMPORT_PASSWORD }) });
  const j = await r.json(); if (!r.ok) throw new Error('No pude entrar como Importador: ' + (j.error_description || j.msg || r.status));
  TOKEN = j.access_token; setTimeout(() => login().catch(e => log.errors.push(e.message)), 45 * 60e3); // la sesión dura 1 hora
}
async function select(table, query, file) {
  if (FIX) return JSON.parse(fs.readFileSync(path.join(FIX, file), 'utf8'));
  const r = await fetch(`${SUPA}/rest/v1/${table}?${query}`, { headers: H() });
  if (!r.ok) throw new Error(`Leer ${table}: ${r.status} ${await r.text()}`);
  return r.json();
}
async function upsert(table, rows) {
  if (!rows.length || DRY) return;
  const r = await fetch(`${SUPA}/rest/v1/${table}`, { method: 'POST', headers: { ...H(), Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  if (!r.ok) throw new Error(`Guardar ${table}: ${r.status} ${await r.text()}`);
}
async function feedOf(pk) {
  if (FIX) return JSON.parse(fs.readFileSync(path.join(FIX, 'feed.json'), 'utf8'));
  const r = await fetch(`${MLB}/api/v1.1/game/${pk}/feed/live`, { headers: { 'User-Agent': 'LaPizarra/1.0' } });
  if (!r.ok) throw new Error('MLB ' + r.status); return r.json();
}

// El turno que está en curso: se pasan los lanzamientos, cambios y corredores que ya ocurrieron (sin el final del turno)
function liveFeed(feed) {
  const f = JSON.parse(JSON.stringify(feed));
  const plays = f.liveData.plays.allPlays, last = plays[plays.length - 1];
  if (!last || last.about.isComplete !== false) return f;
  const pe = [];
  for (const e of last.playEvents) {
    if (e.isPitch) {
      const c = ((e.details || {}).call || {}).code || '', n = e.count || {};
      if (['X', 'D', 'E', 'H'].includes(c) || n.balls >= 4 || n.strikes >= 3) break; // terminó el turno: espera a que MLB lo cierre
    }
    pe.push(e);
  }
  last.playEvents = pe;
  last.runners = (last.runners || []).filter(r => r.details.playIndex != null && r.details.playIndex < pe.length && !PA_END.test(r.details.eventType || ''));
  last.about.isComplete = true; last.result = { ...last.result, eventType: '_en_curso', rbi: 0 };
  return f;
}
const PA_END = /^(single|double|triple|home_run|walk|intent_walk|hit_by_pitch|strikeout|field_out|force_out|fielders_choice|grounded_into|double_play|triple_play|sac_|field_error|catcher_interf)/;

(async () => {
  let players, cat, game, original;
  const teamOf = {};
  try {
    if (!GAME_ID) throw new Error('Falta JUEGO');
    if (!FIX) await login();
    const row = (await select('games', `select=id,data&id=eq.${GAME_ID}`, 'game.json'))[0];
    if (!row) throw new Error('No existe el juego ' + GAME_ID);
    game = { ...row.data, id: row.id }; original = JSON.parse(JSON.stringify(game));
    fs.mkdirSync('registro', { recursive: true }); fs.writeFileSync(`registro/respaldo-${GAME_ID}.json`, JSON.stringify(original, null, 1)); // como estaba antes
    if (!game.mlbPk) throw new Error('El juego no tiene mlbPk');
    const champ = (await select('champs', `select=id,data&id=eq.${game.champ}`, 'champ.json'))[0];
    cat = ((champ && champ.data.categories) || []).find(k => k.id === game.cat) || { innings: 9, dh: true, extra: { from: 10, bases: [2] }, eraBase: 9 };
    players = (await select('players', `select=id,team_id,data&team_id=in.(${game.away},${game.home})`, 'players.json')).map(r => ({ ...r.data, id: r.id, team: r.team_id }));
    const teams = await select('teams', `select=id,data&id=in.(${game.away},${game.home})`, 'teams.json');
    teams.forEach(t => { teamOf[t.id] = (t.data || {}).name || t.id; });
  } catch (e) { log.errors.push('FALLO: ' + e.message); saveLog(); console.error(e); process.exit(1); }
  const nameOf = id => (players.find(p => p.id === id) || {}).name || 'Jugador';
  const notes = (original.events || []).filter(e => e.t === 'note').slice(0, 1); // «Inicio del juego» del anotador
  let lastSig = '', lastStamp = '';
  for (;;) {
    let feed;
    try { feed = await feedOf(game.mlbPk); } catch (e) { note('no pude leer MLB: ' + e.message); await sleep(EVERY); continue; }
    const stamp = feed.metaData && feed.metaData.timeStamp, state = feed.gameData.status.abstractGameState, detail = feed.gameData.status.detailedState;
    if (stamp && stamp === lastStamp && state !== 'Final') { if (Date.now() > UNTIL) break; await sleep(EVERY); continue; }
    lastStamp = stamp;
    try {
      // MLB -> pelotero de La Pizarra (los que falten se crean)
      const map = {}, newPlayers = [];
      ['away', 'home'].forEach(side => {
        const team = game[side];
        Object.values(feed.liveData.boxscore.teams[side].players).forEach(bp => {
          const id = bp.person.id, ours = players.filter(p => p.team === team);
          let p = ours.find(q => q.mlb === id && !q.inactive) || ours.find(q => q.mlb === id) || ours.find(q => keyName(q.name) === keyName(bp.person.fullName));
          if (!p) {
            const per = (feed.gameData.players || {})['ID' + id] || {};
            p = { id: 'MLB-' + id, team, name: bp.person.fullName, num: bp.jerseyNumber || per.primaryNumber || '', pos: POS[(per.primaryPosition || {}).abbreviation] || 'UT', bats: HAND[(per.batSide || {}).code] || 'D', throws: HAND[(per.pitchHand || {}).code] || 'D', mlb: id };
            while (players.some(q => q.id === p.id)) p.id += '-' + TEAM[feed.gameData.teams[side].id];
            players.push(p); newPlayers.push(p);
          } else if (!p.mlb) { p.mlb = id; newPlayers.push(p); }
          map[id] = p.id;
        });
      });
      const pid = id => map[id] || ('MLB-' + id);
      const final = state === 'Final' && !['Postponed', 'Cancelled', 'Suspended'].includes(detail);
      const c = convert(final ? feed : liveFeed(feed), pid);
      if (c.problems.length) note('avisos: ' + c.problems.join('; '));
      const draft = { ...game, status: final ? 'final' : 'live', lineups: c.lineups, pitchers: c.pitchers, events: c.events };
      { const si = feed.liveData.linescore.scheduledInnings; if (si && si !== 9) draft.innings = si; else delete draft.innings; } // dobles juegos a 7
      complete(draft, cat);
      draft.events = [...notes, ...draft.events];
      const s = E.replay(draft, x => x, cat), ls = feed.liveData.linescore.teams;
      const chk = E.checkGame(draft, x => x, cat) || [];
      const where = `${(feed.liveData.linescore.inningHalf || '').slice(0, 3)} ${feed.liveData.linescore.currentInning || ''}`;
      if (chk.length) { note(`${where}: jugada inválida, no se guarda: ${chk.slice(0, 2).map(x => x.text || x.msg || JSON.stringify(x)).join('; ')}`); log.errors.push('inválida ' + where); }
      else if (s.score.away !== ls.away.runs || s.score.home !== ls.home.runs) note(`${where}: marcador ${s.score.away}-${s.score.home} vs MLB ${ls.away.runs}-${ls.home.runs}, espero la próxima lectura`);
      else {
        if (final) {
          const v = verify(feed, draft, pid, cat);
          log.verify = { ok: v.ok, diffs: v.diffs, soft: v.soft };
          const dec = feed.liveData.decisions || {};
          draft.decOverride = { W: dec.winner ? pid(dec.winner.id) : null, L: dec.loser ? pid(dec.loser.id) : null, S: dec.save ? pid(dec.save.id) : null };
          const off = {}; (feed.liveData.boxscore.officials || []).forEach(o => { off[o.officialType] = o.official.fullName; });
          const end = feed.gameData.gameInfo && feed.gameData.datetime && feed.gameData.datetime.dateTime && feed.gameData.gameInfo.gameDurationMinutes;
          draft.meta = { ...(game.meta || {}), umps: { ppal: off['Home Plate'] || '', b1: off['First Base'] || '', b2: off['Second Base'] || '', b3: off['Third Base'] || '' } };
          if (end && !draft.meta.duration) draft.meta.duration = end;
          draft.news = E.chronicle(E.replay(draft, nameOf, cat), teamOf[game.away], teamOf[game.home], nameOf, cat);
        }
        const sig = JSON.stringify([draft.events, draft.status]);
        if (sig !== lastSig) {
          delete draft._fixes;
          draft.mlbSync = { at: new Date().toISOString(), pk: game.mlbPk };
          draft.audit = [...(original.audit || []), { at: log.start, text: 'Jugadas puestas al día con el jugada a jugada de MLB.', user: 'Importador' }];
          draft.updatedAt = Date.now();
          if (newPlayers.length) await upsert('players', newPlayers.map(p => ({ id: p.id, team_id: p.team, data: p })));
          await upsert('games', [{ id: draft.id, champ_id: draft.champ, cat_id: draft.cat, data: draft }]);
          lastSig = sig; game = draft; log.writes++;
          log.last = { where, score: s.score, outs: s.outs, events: draft.events.length, status: draft.status };
          note(`${where}: guardado ${s.score.away}-${s.score.home}, ${draft.events.length} eventos${newPlayers.length ? ', peloteros nuevos: ' + newPlayers.map(p => p.name).join(', ') : ''}`);
        }
        if (final) { note('juego terminado' + (log.verify.ok ? ', cuadra con el box score de MLB' : ': diferencias ' + log.verify.diffs.slice(0, 5).join('; '))); break; }
      }
    } catch (e) { note('error: ' + e.message); log.errors.push(e.message); }
    saveLog();
    if (FIX || Date.now() > UNTIL) break;
    await sleep(EVERY);
  }
  log.end = new Date().toISOString(); saveLog();
  process.exit(0);
})();
