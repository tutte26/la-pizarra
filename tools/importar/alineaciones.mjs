// La Pizarra — espera a que MLB publique las alineaciones de un juego y las carga en «Preparar» (sin empezar el juego).
// Revisa cada CADA segundos (30). Si MLB cambia la alineación antes del juego, la vuelve a cargar.
// Se detiene cuando el anotador guarda/confirmar las alineaciones en La Pizarra, cuando hay jugadas anotadas o al finalizar MLB.
// Uso (GitHub Actions, como Importador): JUEGO=LVBP2627-9 node tools/importar/alineaciones.mjs
import fs from 'fs';

const SUPA = 'https://vfehrccqfpzsaxyedwbq.supabase.co';
const KEY = 'sb_publishable_xqx0Ibgqa2ozjMwrOqF9zg_Q5JpTGT0'; // clave PÚBLICA
const EMAIL = process.env.LP_IMPORT_EMAIL || 'jmarvalvargas+importador@gmail.com';
const GAME_ID = process.env.JUEGO, EVERY = +(process.env.CADA || 30) * 1000, UNTIL = Date.now() + +(process.env.HORAS || 6) * 3600e3;
const MLB = 'https://statsapi.mlb.com';
const TEAM = { 692: 'ZUL', 693: 'LAR', 694: 'ANZ', 695: 'CAR', 696: 'MAG', 697: 'MAR', 698: 'LAG', 699: 'ARA' };
const POSN = { C: 1, '1B': 1, '2B': 1, '3B': 1, SS: 1, LF: 1, CF: 1, RF: 1, DH: 1 };
const POS = { P: 'P', TWP: 'P', C: 'C', '1B': '1B', '2B': '2B', '3B': '3B', SS: 'SS', LF: 'LF', CF: 'CF', RF: 'RF', OF: 'OF', IF: 'IF', DH: 'UT', UT: 'UT' };
const HAND = { R: 'D', L: 'Z', S: 'A', B: 'A' };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const keyName = s => norm(s).split(' ').filter(w => !['jr', 'sr', 'ii', 'iii'].includes(w)).join(' ');
// El anotador puede abrir el juego (queda «en vivo» con la nota de inicio) antes de que MLB cambie el lineup: se sigue actualizando mientras no haya jugadas
const started = g => g.status === 'final' || (g.events || []).some(e => e.t !== 'note');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const log = { start: new Date().toISOString(), game: GAME_ID, checks: 0, writes: 0, history: [], errors: [] };
const note = t => { log.history.push(new Date(Date.now() - 4 * 3600e3).toISOString().slice(11, 19) + ' ' + t); if (log.history.length > 300) log.history.shift(); console.log(t); };
const saveLog = () => { fs.mkdirSync('registro', { recursive: true }); fs.writeFileSync('registro/alineaciones.json', JSON.stringify(log, null, 1)); };

let TOKEN = '';
const H = () => ({ apikey: KEY, Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' });
async function login() {
  const r = await fetch(SUPA + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: process.env.LP_IMPORT_PASSWORD }) });
  const j = await r.json(); if (!r.ok) throw new Error('No pude entrar como Importador: ' + (j.error_description || j.msg || r.status));
  TOKEN = j.access_token; setTimeout(() => login().catch(e => log.errors.push(e.message)), 45 * 60e3);
}
async function select(table, query) {
  const r = await fetch(`${SUPA}/rest/v1/${table}?${query}`, { headers: H() });
  if (!r.ok) throw new Error(`Leer ${table}: ${r.status} ${await r.text()}`); return r.json();
}
async function upsert(table, rows) {
  if (!rows.length) return;
  const r = await fetch(`${SUPA}/rest/v1/${table}`, { method: 'POST', headers: { ...H(), Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  if (!r.ok) throw new Error(`Guardar ${table}: ${r.status} ${await r.text()}`);
}

(async () => {
  try { if (!GAME_ID) throw new Error('Falta JUEGO'); await login(); }
  catch (e) { log.errors.push('FALLO: ' + e.message); saveLog(); process.exit(1); }
  let lastSig = '', cachePl = null;
  for (;;) {
    log.checks++;
    try {
      const row = (await select('games', `select=id,data&id=eq.${GAME_ID}`))[0];
      if (!row) throw new Error('No existe el juego ' + GAME_ID);
      const g = row.data;
      if (g.lineupsConfirmed || g.lineupsConfirmedAt) { note('El anotador ya guardó las alineaciones en La Pizarra: termino la comprobación.'); break; }
      if (started(g)) { note('Ya hay jugadas anotadas en La Pizarra: no toco nada más.'); break; }
      if (!g.mlbPk) throw new Error('El juego no tiene mlbPk');
      const r = await fetch(`${MLB}/api/v1.1/game/${g.mlbPk}/feed/live`, { headers: { 'User-Agent': 'LaPizarra/1.0' } });
      if (!r.ok) throw new Error('MLB ' + r.status);
      const feed = await r.json(), bx = feed.liveData.boxscore, state = feed.gameData.status.abstractGameState;
      // los peloteros se leen una vez cada 10 minutos (no en cada revisión) para no gastar transferencia de la base de datos
      if (!cachePl || Date.now() - cachePl.at > 10 * 60e3) cachePl = { at: Date.now(), list: (await select('players', `select=id,team_id,data&team_id=in.(${g.away},${g.home})`)).map(x => ({ ...x.data, id: x.id, team: x.team_id })) };
      const players = cachePl.list;
      const newPlayers = [];
      const ourId = (side, id) => {
        const team = g[side], ours = players.filter(p => p.team === team);
        const bp = bx.teams[side].players['ID' + id] || {}, per = (feed.gameData.players || {})['ID' + id] || bp.person || {};
        let p = ours.find(q => q.mlb === id && !q.inactive) || ours.find(q => q.mlb === id) || ours.find(q => keyName(q.name) === keyName(per.fullName));
        if (!p) {
          p = { id: 'MLB-' + id, team, name: per.fullName || 'Jugador ' + id, num: bp.jerseyNumber || per.primaryNumber || '', pos: POS[(per.primaryPosition || {}).abbreviation] || 'UT', bats: HAND[(per.batSide || {}).code] || 'D', throws: HAND[(per.pitchHand || {}).code] || 'D', mlb: id };
          while (players.some(q => q.id === p.id)) p.id += '-' + TEAM[feed.gameData.teams[side].id];
          players.push(p); newPlayers.push(p);
        } else if (!p.mlb) { p.mlb = id; newPlayers.push(p); }
        return p.id;
      };
      const lineups = {}, pitchers = {}, got = [];
      ['away', 'home'].forEach(side => {
        const T = bx.teams[side], order = T.battingOrder || [];
        if (order.length >= 9) {
          lineups[side] = order.map(id => {
            const bp = T.players['ID' + id] || {}, ab = (((bp.allPositions || [])[0]) || bp.position || {}).abbreviation;
            return { p: ourId(side, id), pos: POSN[ab] ? ab : 'DH' };
          });
          got.push(side);
        }
        const sp = (T.pitchers && T.pitchers[0]) || ((feed.gameData.probablePitchers || {})[side] || {}).id;
        if (sp) pitchers[side] = ourId(side, sp);
      });
      const sig = JSON.stringify([lineups, pitchers]);
      if (got.length && sig !== lastSig) {
        const ng = { ...g };
        ['away', 'home'].forEach(side => { if (lineups[side]) { ng.lineups = { ...(ng.lineups || {}), [side]: lineups[side] }; } });
        if (ng.lineups) { ng.lineups.away = ng.lineups.away || []; ng.lineups.home = ng.lineups.home || []; }
        if (pitchers.away || pitchers.home) ng.pitchers = { ...(g.pitchers || {}), ...pitchers };
        const off = {}; (bx.officials || []).forEach(o => { off[o.officialType] = o.official.fullName; });
        if (Object.keys(off).length) { const u = (g.meta && g.meta.umps) || {}; ng.meta = { ...(g.meta || {}), umps: { ppal: u.ppal || off['Home Plate'] || '', b1: u.b1 || off['First Base'] || '', b2: u.b2 || off['Second Base'] || '', b3: u.b3 || off['Third Base'] || '' } }; }
        ng.audit = [...(g.audit || []), { at: new Date().toISOString(), text: `Alineación${got.length > 1 ? 'es' : ''} cargada${got.length > 1 ? 's' : ''} desde MLB (${got.map(s => s === 'away' ? 'visitante' : 'home club').join(' y ')}).`, user: 'Importador' }];
        ng.updatedAt = Date.now();
        // justo antes de guardar, confirmar que el anotador no empezó el juego
        const again = (await select('games', `select=data&id=eq.${GAME_ID}`))[0].data;
        if (again.lineupsConfirmed || again.lineupsConfirmedAt) { note('El anotador ya guardó las alineaciones en La Pizarra: no escribo cambios.'); break; }
        if (started(again)) { note('Ya hay jugadas anotadas en La Pizarra: no toco nada más.'); break; }
        if (newPlayers.length) await upsert('players', newPlayers.map(p => ({ id: p.id, team_id: p.team, data: p })));
        if (newPlayers.length) cachePl = null;
        await upsert('games', [{ id: row.id, champ_id: g.champ, cat_id: g.cat, data: ng }]);
        lastSig = sig; log.writes++;
        const nm = id => (players.find(p => p.id === id) || {}).name || id;
        log.last = { got, lineups: Object.fromEntries(Object.entries(lineups).map(([s, L]) => [s, L.map(x => `${nm(x.p)} ${x.pos}`)])), pitchers: Object.fromEntries(Object.entries(pitchers).map(([s, p]) => [s, nm(p)])), umps: ng.meta && ng.meta.umps };
        note(`Guardé ${got.length === 2 ? 'las dos alineaciones' : 'la alineación de ' + (got[0] === 'away' ? 'visitante' : 'home club')}${newPlayers.length ? '; peloteros nuevos: ' + newPlayers.map(p => p.name).join(', ') : ''}`);
      } else if (!got.length && log.checks % 10 === 1) note('MLB todavía no publica las alineaciones');
      // MLB pasa a «en curso» desde el calentamiento: no se detiene por eso, solo cuando hay jugadas en La Pizarra (o cuando MLB ya terminó)
      if (state === 'Final') { note('MLB ya terminó el juego: termino.'); break; }
    } catch (e) { note('error: ' + e.message); }
    saveLog();
    if (Date.now() > UNTIL) { note('Se acabó el tiempo de esta corrida: sigo en una nueva.'); fs.mkdirSync('registro', { recursive: true }); fs.writeFileSync('registro/relanzar', GAME_ID); break; }
    await sleep(EVERY);
  }
  log.end = new Date().toISOString(); saveLog(); process.exit(0);
})();
