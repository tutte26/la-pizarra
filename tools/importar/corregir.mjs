// La Pizarra — aplica correcciones puntuales a juegos anotados a mano, las verifica contra MLB y las guarda (como Importador).
// Las correcciones están en tools/importar/correccion.json: [{ juego, texto, ops: [{op:'move',from,to,expect} | {op:'set',at,expect,value}], umps, tiempos }]
// FIXTURES=<carpeta> prueba sin internet (games.json, players.json, champ.json, feed<pk>.json) y no guarda.
import fs from 'fs';
import path from 'path';
import { verify, E } from './convertir.mjs';
const SUPA = 'https://vfehrccqfpzsaxyedwbq.supabase.co', KEY = 'sb_publishable_xqx0Ibgqa2ozjMwrOqF9zg_Q5JpTGT0';
const EMAIL = 'importador@lapizarra.invalid', FIX = process.env.FIXTURES || '';
const LIST = JSON.parse(fs.readFileSync(new URL('./correccion.json', import.meta.url)));
const log = { start: new Date().toISOString(), juegos: [], errors: [] };
fs.mkdirSync('registro', { recursive: true });
const hm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
let H = {};
const get = async q => { if (FIX) { const [t] = q.split('?'); return JSON.parse(fs.readFileSync(path.join(FIX, t + '.json'), 'utf8')); } const r = await fetch(`${SUPA}/rest/v1/${q}`, { headers: H }); if (!r.ok) throw new Error(q + ' ' + r.status); return r.json(); };
try {
  if (!FIX) {
    const lr = await fetch(SUPA + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: process.env.LP_IMPORT_PASSWORD }) });
    const lj = await lr.json(); if (!lr.ok) throw new Error('login ' + lr.status);
    H = { apikey: KEY, Authorization: 'Bearer ' + lj.access_token, 'Content-Type': 'application/json' };
  }
  const allGames = await get('games?select=id,data&champ_id=eq.LVBP2627');
  const champ = (await get('champs?select=id,data&id=eq.LVBP2627'))[0].data;
  const players = (await get('players?select=id,data')).map(r => ({ ...r.data, id: r.id }));
  const teams = await get('teams?select=id,data&champ_id=eq.LVBP2627');
  const teamName = id => ((teams.find(t => t.id === id) || {}).data || {}).name || id;
  const nameOf = id => (players.find(p => p.id === id) || {}).name || 'Jugador';
  const news = (g, cat) => E.chronicle(E.replay(g, nameOf, cat), teamName(g.away), teamName(g.home), nameOf, cat);
  for (const C of LIST) {
    const L = { juego: C.juego, ok: false, cambios: [] }; log.juegos.push(L);
    try {
      const row = allGames.find(r => r.id === C.juego); if (!row) throw new Error('no existe');
      const g = JSON.parse(JSON.stringify(row.data));
      fs.writeFileSync(`registro/respaldo-${C.juego}.json`, JSON.stringify(row, null, 1));
      const cat = champ.categories.find(k => k.id === g.cat);
      const feed = FIX ? JSON.parse(fs.readFileSync(path.join(FIX, `feed${g.mlbPk}.json`), 'utf8')) : await (await fetch(`https://statsapi.mlb.com/api/v1.1/game/${g.mlbPk}/feed/live`)).json();
      const oldNews = g.news && (C.cronica || g.news === news(row.data, cat)); // la crónica es la automática (no la editó a mano)
      for (const o of C.ops || []) {
        if (o.op === 'lineup') {
          if ((g.events || []).some(x => x.t !== 'note')) {
            // con el juego empezado solo se permite si los peloteros que cambian de turno todavía no aparecen en ninguna jugada
            const moved = o.value.map(x => x.p).filter((p, k) => (g.lineups[o.side][k] || {}).p !== p);
            const used = JSON.stringify(g.events);
            if (!o.conJugadas || moved.some(p => used.includes('"' + p + '"'))) throw new Error('el juego ya tiene jugadas de esos peloteros: no cambio el lineup');
            const chk = E.checkGame({ ...g, lineups: { ...g.lineups, [o.side]: o.value } }, x => x, champ.categories.find(k => k.id === g.cat)) || [];
            if (chk.length) throw new Error('el cambio deja jugadas inválidas: ' + JSON.stringify(chk[0]));
          }
          if (JSON.stringify(g.lineups[o.side]) !== JSON.stringify(o.expectLineup)) throw new Error('el lineup cambió: ' + JSON.stringify(g.lineups[o.side]));
          g.lineups = { ...g.lineups, [o.side]: o.value }; continue;
        }
        const i = o.op === 'move' ? o.from : o.at, e = g.events[i];
        if (JSON.stringify(e) !== JSON.stringify(o.expect)) throw new Error('el evento ' + i + ' no es el esperado: ' + JSON.stringify(e));
        if (o.op === 'move') { g.events.splice(o.from, 1); g.events.splice(o.to, 0, e); }
        else if (o.op === 'insert') g.events.splice(o.at, 0, o.value);
        else g.events[o.at] = o.value;
      }
      if (C.reset) { // juego pospuesto que se vuelve a jugar desde cero: queda programado, sin jugadas ni lineups (la copia queda en el respaldo)
        if (row.data.status === 'final') throw new Error('el juego está finalizado: no lo reinicio');
        const sc = (g.meta || {}).scorers;
        g.status = 'scheduled'; g.events = []; delete g.lineups; delete g.pitchers; delete g.news; delete g.endReason; delete g.decOverride; delete g.npOverride;
        g.meta = sc ? { scorers: sc } : {};
        if (C.reset.date) g.date = C.reset.date; if (C.reset.time) g.time = C.reset.time;
        g.postponed = true;
        L.cambios.push(`reiniciado: ${row.data.events.length} jugadas guardadas en el respaldo; nueva fecha ${g.date} ${g.time}`);
      }
      if (C.campos) { Object.entries(C.campos).forEach(([k, v]) => { if (v === null) delete g[k]; else g[k] = v; }); L.cambios.push('campos: ' + JSON.stringify(C.campos)); }
      if (C.trimAudit) { // el registro guardaba cada jugada (ya están en «Jugadas»): se dejan solo las acciones del anotador
        const keep = /^(Preparó|Finalizó|Reabrió|Deshizo|Eliminó|Corrigió|Cambió|Editó|Alineaci|Corregido|Hora de inicio|Árbitros|Lineup|Jugadas puestas|Reinici|Pospuest|Suspend)/;
        const before = (g.audit || []).length; g.audit = (g.audit || []).filter(a => keep.test(a.text || ''));
        L.cambios.push(`registro: ${before} → ${g.audit.length} entradas`);
      }
      const m = { ...(g.meta || {}) };
      if (C.umps) { const off = {}; (feed.liveData.boxscore.officials || []).forEach(x => { off[x.officialType] = x.official.fullName; }); const u = m.umps || {};
        m.umps = { ppal: u.ppal || off['Home Plate'] || '', b1: u.b1 || off['First Base'] || '', b2: u.b2 || off['Second Base'] || '', b3: u.b3 || off['Third Base'] || '' }; }
      if (C.tiempos) { const gi = feed.gameData.gameInfo || {};
        if (gi.firstPitch && gi.gameDurationMinutes) {
          const st = new Date(new Date(gi.firstPitch).getTime() - 4 * 3600e3).toISOString().slice(11, 16);
          const end = toMin(st) + gi.gameDurationMinutes + (gi.delayDurationMinutes || 0);
          L.cambios.push(`tiempos: ${m.start}→${st}, ${m.duration}→${hm(gi.gameDurationMinutes)}${gi.delayDurationMinutes ? ' (demora ' + gi.delayDurationMinutes + ' min)' : ''}`);
          m.start = st; m.duration = hm(gi.gameDurationMinutes); if (!m.end) m.end = hm(end % 1440).padStart(5, '0'); // la hora final la anotó él en el estadio
          if (gi.delayDurationMinutes) m.delay = hm(gi.delayDurationMinutes);
        } }
      g.meta = m;
      const s = E.replay(g, x => x, cat);
      const by = {}; players.forEach(p => { if (p.mlb) (by[p.mlb] = by[p.mlb] || []).push(p.id); });
      const pid = id => (by[id] || []).find(x => s.bat[x] || s.pit[x]) || (by[id] || [])[0] || 'MLB-' + id;
      const v = C.verificar === false ? { ok: true, diffs: [], soft: [] } : verify(feed, g, pid, cat); L.verify = { ok: v.ok, diffs: v.diffs, soft: v.soft };
      if (!v.ok && C.verificar !== false) throw new Error('después de corregir no cuadra: ' + v.diffs.join('; '));
      if (oldNews) { const nn = news(g, cat); if (nn !== g.news) { g.news = nn; L.cambios.push('crónica actualizada'); } }
      else if (g.news) L.cambios.push('crónica editada a mano: no la toqué');
      g.audit = [...(g.audit || []), { at: new Date().toISOString(), text: C.texto, user: 'Importador' }];
      g.updatedAt = Date.now();
      if (!FIX) {
        const r = await fetch(`${SUPA}/rest/v1/games`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ id: row.id, champ_id: g.champ, cat_id: g.cat, data: g }]) });
        if (!r.ok) throw new Error('guardar ' + r.status + ' ' + await r.text());
      }
      L.ok = true;
    } catch (e) { L.error = e.message; process.exitCode = 1; }
  }
} catch (e) { log.errors.push(e.message); process.exitCode = 1; }
fs.writeFileSync('registro/correccion.json', JSON.stringify(log, null, 1)); console.log(JSON.stringify(log, null, 1));
