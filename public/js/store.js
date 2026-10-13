/* La Pizarra — capa de datos.
   En la demostración los datos vienen de js/demo-data.js y viven en memoria.
   La versión en línea usa js/store-online.js, con esta misma interfaz, así que las pantallas no cambian. */
(function (root) {
  'use strict';
  const E = root.LP.engine;
  const D = root.LP_DEMO;
  const listeners = new Set();
  let version = 0;
  const memo = new Map();

  // El juego en vivo de la demostración avanza solo: cada lanzamiento entra como un evento nuevo.
  D.games.forEach(g => {
    if (!g.pending) return;
    const q = [];
    g.pending.forEach(ev => {
      if (ev.t === 'pa' && ev.ps && ev.ps.length > 1) {
        for (const k of ev.ps.slice(0, -1)) q.push({ t: 'p', k });
        q.push({ ...ev, ps: ev.ps.slice(-1) });
      } else q.push(ev);
    });
    g.pending = q;
  });

  // ---------- Lo que anotan los anotadores ----------
  // Se guarda en este navegador y, cuando la página está publicada en Claude, también en su base compartida,
  // para ver en un dispositivo lo que se anota en otro.
  const KEY = 'lapizarra-demo-v1', KEY_C = 'lapizarra-custom-v1';
  const FIELDS = ['events', 'status', 'lineups', 'pitchers', 'meta', 'news', 'decOverride', 'audit', 'endReason', 'date', 'time', 'stadium', 'away', 'home'];
  let saved = {};
  const BASE_CHAMPS = JSON.parse(JSON.stringify(D.champs)), BASE_TEAMS = JSON.parse(JSON.stringify(D.teams)), BASE_USERS = JSON.parse(JSON.stringify(D.users));
  function normCustom(c) { c = c || {}; return { players: c.players || {}, teamAdds: c.teamAdds || {}, newGames: c.newGames || {}, champs: c.champs || {}, teams: c.teams || {}, users: c.users || {}, removedGames: c.removedGames || [] }; }
  const hasCustom = () => Object.values(custom).some(v => (Array.isArray(v) ? v.length : Object.keys(v).length));
  let custom = normCustom();
  let db = null, dbReady = false;
  const chains = {};
  function dbWrite(path, data) {
    if (!db) return;
    chains[path] = (chains[path] || Promise.resolve()).then(() => db.doc(path).set(data)).catch(e => console.warn('No se pudo sincronizar', e && e.code));
  }
  function readSaved() { try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; } }
  function readCustom() { try { const c = JSON.parse(localStorage.getItem(KEY_C) || 'null'); if (c) custom = normCustom(c); } catch (e) {} }
  const clone = o => JSON.parse(JSON.stringify(o));
  // Mezcla los datos base con lo que crearon o editaron los administradores (se puede llamar muchas veces)
  function applyCustom() {
    const champs = BASE_CHAMPS.map(c => clone(custom.champs[c.id] || c));
    Object.values(custom.champs).forEach(c => { if (!BASE_CHAMPS.some(b => b.id === c.id)) champs.push(clone(c)); });
    D.champs.length = 0; champs.filter(c => !c.deleted).forEach(c => D.champs.push(c));
    const ids = new Set(Object.keys(BASE_TEAMS).concat(Object.keys(custom.teams)));
    ids.forEach(id => {
      const base = BASE_TEAMS[id], ed = custom.teams[id];
      if (ed && ed.deleted) { delete D.teams[id]; return; }
      const t = { ...(base || {}), ...(ed || {}) };
      t.players = (base ? base.players : []).concat(custom.teamAdds[id] || []).filter((x, i, a) => a.indexOf(x) === i);
      D.teams[id] = t;
    });
    Object.assign(D.players, clone(custom.players));
    const users = BASE_USERS.map(u => ({ ...u, ...(custom.users[u.user] || {}) }));
    Object.values(custom.users).forEach(u => { if (!BASE_USERS.some(b => b.user === u.user)) users.push({ ...u }); });
    D.users.length = 0; users.filter(u => !u.deleted).forEach(u => D.users.push(u));
    Object.values(custom.newGames).forEach(g => { if (!D.games.find(x => x.id === g.id)) D.games.push(clone(g)); });
    for (let i = D.games.length - 1; i >= 0; i--) if (custom.removedGames.includes(D.games[i].id)) D.games.splice(i, 1);
  }
  // Contraseñas: en la demostración se guarda una huella, nunca la contraseña. La versión en línea usará el inicio de sesión de la base de datos.
  function hashPass(p) { let h = 0x811c9dc5; const s = 'lapizarra:' + p; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); }
  function commitCustom() { applyCustom(); applySaved(); persistCustom(); version++; notify(false); }
  function applySaved() {
    Object.entries(saved).forEach(([id, o]) => {
      const g = D.games.find(x => x.id === id); if (!g) return;
      FIELDS.forEach(k => { if (k in o) g[k] = o[k]; });
      g.pending = null; // el anotador tomó el control: el juego deja de avanzar solo
    });
  }
  function persist(g) {
    saved[g.id] = {}; FIELDS.forEach(k => { if (g[k] !== undefined) saved[g.id][k] = g[k]; });
    dbWrite('lp_games/' + g.id, { json: JSON.stringify(saved[g.id]), at: Date.now() });
    try { localStorage.setItem(KEY, JSON.stringify(saved)); return true; } catch (e) { return !!db; }
  }
  function persistCustom() {
    dbWrite('lp/custom', { json: JSON.stringify(custom), at: Date.now() });
    try { localStorage.setItem(KEY_C, JSON.stringify(custom)); } catch (e) {}
  }
  readCustom(); applyCustom(); readSaved(); applySaved();

  function cat(champId, catId) {
    const c = D.champs.find(x => x.id === champId);
    return c ? c.categories.find(x => x.id === catId) : null;
  }
  const names = p => (D.players[p] ? D.players[p].name : 'Jugador');
  const short = p => { const n = names(p).split(' '); return n.length > 1 ? n[0][0] + '. ' + n.slice(1).join(' ') : n[0]; };
  const lastName = p => { const n = names(p).split(' '); return n.slice(1).join(' ') || n[0]; };

  function cached(key, fn) {
    const k = version + '|' + key;
    if (memo.has(k)) return memo.get(k);
    const v = fn(); memo.set(k, v);
    if (memo.size > 400) memo.clear();
    return v;
  }

  const store = {
    today: (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })(),
    champs: () => D.champs,
    champ: id => D.champs.find(c => c.id === id),
    cat,
    teams: (champId, catId) => Object.values(D.teams).filter(t => t.champ === champId && (!catId || t.cat === catId)),
    team: id => D.teams[id],
    player: id => D.players[id],
    games: f => D.games.filter(g => (!f || ((!f.champ || g.champ === f.champ) && (!f.cat || g.cat === f.cat) && (!f.status || g.status === f.status) && (!f.team || g.away === f.team || g.home === f.team)))),
    game: id => D.games.find(g => g.id === id),
    users: () => D.users,
    names, short, lastName,
    state: g => cached('st:' + g.id + ':' + g.events.length, () => E.replay(g, names, cat(g.champ, g.cat))),
    // Temporada para la transmisión: importado de MLB (player.ext) + lo anotado aquí desde ese día
    season: pid => {
      const pl = store.player(pid); if (!pl) return null;
      const t = store.team(pl.team); if (!t) return E.seasonLine(pl, null, null, 9);
      const k = cat(t.champ, t.cat) || {}; const since = pl.ext && pl.ext.asOf;
      const a = since ? cached('aggSince:' + t.champ + t.cat + since, () => E.aggregate(store.games({ champ: t.champ, cat: t.cat }).filter(g => g.date >= since), names, k)) : store.agg(t.champ, t.cat);
      return E.seasonLine(pl, a.bat[pid], a.pit[pid], k.eraBase);
    },
    agg: (champId, catId) => cached('agg:' + champId + catId, () => E.aggregate(store.games({ champ: champId, cat: catId }), names, cat(champId, catId))),
    standings: (champId, catId, group) => cached('std:' + champId + catId + group, () => E.standings(store.games({ champ: champId, cat: catId }).filter(g => !group || g.group === group), store.teams(champId, catId).filter(t => !group || t.group === group), cat(champId, catId))),
    teamRecord: teamId => { const t = D.teams[teamId]; const rows = store.standings(t.champ, t.cat, t.group); return rows.find(r => r.team.id === teamId); },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    // Guarda un juego anotado y deja constancia en el registro de cambios
    saveGame: (g, audit) => {
      const i = D.games.findIndex(x => x.id === g.id); if (i < 0) return false;
      if (audit) g.audit = (g.audit || []).concat([{ at: new Date().toISOString(), user: audit.user, text: audit.text }]);
      g.pending = null;
      D.games[i] = g;
      const ok = persist(g);
      version++; notify(false);
      return ok;
    },
    takeControl: id => { const g = D.games.find(x => x.id === id); if (g && g.pending) { g.pending = null; persist(g); version++; } },
    resetDemo: async () => {
      try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_C); } catch (e) {}
      if (db) { try { await Promise.all(Object.keys(saved).map(id => db.doc('lp_games/' + id).delete())); await db.doc('lp/custom').delete(); } catch (e) {} }
    },
    syncMode: () => (dbReady ? 'db' : 'local'),
    // Agrega peloteros al roster de un equipo (cuando se pega la lista o entra alguien nuevo en el juego)
    addPlayers: (teamId, list) => {
      const t = D.teams[teamId]; if (!t) return [];
      const ids = list.map((x, i) => { const id = 'u' + Date.now().toString(36) + i + Math.floor(Math.random() * 1e4).toString(36); custom.players[id] = { id, team: teamId, name: x.name, num: x.num, pos: x.pos || 'UT', bats: x.bats || 'D', throws: x.throws || 'D' }; return id; });
      custom.teamAdds[teamId] = (custom.teamAdds[teamId] || []).concat(ids);
      applyCustom(); persistCustom(); version++; notify(false);
      return ids;
    },
    updatePlayer: (pid, data) => { const p = D.players[pid]; if (!p) return; Object.assign(p, data); custom.players[pid] = { ...(custom.players[pid] || p), ...data }; persistCustom(); version++; notify(false); },
    // Crea un juego nuevo en el calendario de un campeonato
    createGame: ({ champ, cat, away, home, date, time, stadium }) => {
      const nums = D.games.filter(g => g.champ === champ).map(g => g.num);
      const num = (nums.length ? Math.max(...nums) : 0) + 1;
      const id = champ + '-' + num;
      const g = { id, champ, cat, group: (D.teams[away] || {}).group || 'A', num, week: 1, date, time, stadium, away, home, status: 'scheduled', events: [] };
      custom.newGames[id] = g; applyCustom(); persistCustom(); version++; notify(false);
      return id;
    },
    hasSaved: () => Object.keys(saved).length > 0,
    login: (user, pass) => { const u = D.users.find(x => x.user === String(user).trim().toLowerCase()); if (!u) return null; return (u.passHash ? u.passHash === hashPass(pass) : pass === 'pizarra') ? u : null; },
    // ---------- Administración ----------
    newId: prefix => prefix + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase(),
    saveChamp: c => { custom.champs[c.id] = clone(c); commitCustom(); },
    deleteChamp: id => { const c = D.champs.find(x => x.id === id); if (c) { custom.champs[id] = { ...clone(c), deleted: true }; commitCustom(); } },
    saveTeam: t => { const { players, ...rest } = t; custom.teams[t.id] = clone(rest); commitCustom(); },
    deleteTeam: id => { custom.teams[id] = { ...(custom.teams[id] || {}), deleted: true }; commitCustom(); },
    savePlayer: pl => { custom.players[pl.id] = clone(pl); const t = D.teams[pl.team]; if (t && !t.players.includes(pl.id)) custom.teamAdds[pl.team] = (custom.teamAdds[pl.team] || []).concat([pl.id]); commitCustom(); },
    saveUser: (u, pass) => { const rec = { ...(custom.users[u.user] || {}), ...clone(u) }; delete rec.deleted; if (pass) rec.passHash = hashPass(pass); custom.users[u.user] = rec; commitCustom(); },
    deleteUser: user => { custom.users[user] = { ...(custom.users[user] || D.users.find(x => x.user === user) || { user }), deleted: true }; commitCustom(); },
    deletePlayers: ids => { ids.forEach(id => { delete custom.players[id]; Object.keys(custom.teamAdds).forEach(t => { custom.teamAdds[t] = custom.teamAdds[t].filter(x => x !== id); }); }); commitCustom(); },
    removeGame: id => { if (!custom.removedGames.includes(id)) custom.removedGames.push(id); delete custom.newGames[id]; commitCustom(); },
    createGames: list => { list.forEach(g => { custom.newGames[g.id] = clone(g); }); commitCustom(); },
    playerUsed: pid => D.games.some(g => (g.events || []).some(ev => ev.bat === pid || ev.p === pid || (ev.mv || []).some(m => m.p === pid)) || ['away', 'home'].some(sd => (g.lineups && g.lineups[sd] || []).some(x => x.p === pid) || (g.pitchers && g.pitchers[sd] === pid))),
    version: () => version,
    online: false,
    ready: () => true,
    logout: () => {},
    syncInfo: () => ({ pending: 0, total: 0, connected: dbReady, error: '' }),
    clearError: () => {},
    // Respaldo: descarga y restauración de todos los datos
    exportData: () => ({ app: 'La Pizarra', version: 1, exported: new Date().toISOString(), champs: D.champs, teams: Object.values(D.teams).map(t => { const { players, ...r } = t; return r; }), players: Object.values(D.players), games: D.games.map(g => { const { pending, ...r } = g; return r; }) }),
    importData: data => {
      (data.champs || []).forEach(c => { custom.champs[c.id] = clone(c); });
      (data.teams || []).forEach(t => { custom.teams[t.id] = clone(t); });
      (data.players || []).forEach(p => { custom.players[p.id] = clone(p); const base = BASE_TEAMS[p.team]; if (!(base && base.players.includes(p.id))) { const L = custom.teamAdds[p.team] = custom.teamAdds[p.team] || []; if (!L.includes(p.id)) L.push(p.id); } });
      (data.games || []).forEach(g => { if (!D.games.some(x => x.id === g.id) && !custom.newGames[g.id]) custom.newGames[g.id] = { ...clone(g), events: [] }; });
      custom.removedGames = custom.removedGames.filter(id => !(data.games || []).some(g => g.id === id));
      applyCustom();
      (data.games || []).forEach(g => { const i = D.games.findIndex(x => x.id === g.id); if (i >= 0) { D.games[i] = { ...clone(g), pending: null }; persist(D.games[i]); } });
      persistCustom(); version++; notify(true);
      return Promise.resolve(true);
    },
  };

  function notify(remote) { listeners.forEach(fn => { try { fn(!!remote); } catch (e) { console.error(e); } }); }

  // Avance del juego en vivo (solo demostración)
  function tick() {
    let changed = false;
    D.games.forEach(g => {
      if (g.status !== 'live' || !g.pending) return;
      if (!g.pending.length) { g.status = 'final'; changed = true; return; }
      g.events = g.events.concat([g.pending.shift()]);
      changed = true;
      if (!g.pending.length) { g.status = 'final'; g.meta.end = g.meta.end || '11:52'; g.meta.duration = g.meta.duration || '2:52'; }
    });
    if (changed) { version++; notify(false); }
  }
  store.startLive = (ms) => setInterval(tick, ms || 4000);
  // Si la página pública está abierta en otra pestaña, se actualiza sola cuando el anotador guarda
  window.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== KEY_C) return;
    readCustom(); applyCustom(); readSaved(); applySaved(); version++; notify(true);
  });

  // Sincronización entre dispositivos (solo cuando la página está publicada en Claude)
  (async () => {
    try {
      if (!window.claude || typeof window.claude.use !== 'function') return;
      const d = await window.claude.use('db');
      if (!d) return;
      db = d;
      let first = true;
      db.collection('lp_games').onSnapshot(snap => {
        let changed = false;
        const seen = new Set();
        snap.docs.forEach(doc => {
          seen.add(doc.id);
          const j = (doc.data() || {}).json; if (!j) return;
          if (JSON.stringify(saved[doc.id]) !== j) { try { saved[doc.id] = JSON.parse(j); changed = true; } catch (e) {} }
        });
        if (first) { first = false; dbReady = true; Object.keys(saved).forEach(id => { if (!seen.has(id)) dbWrite('lp_games/' + id, { json: JSON.stringify(saved[id]), at: Date.now() }); }); changed = true; }
        if (changed) { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) {} applySaved(); version++; notify(true); }
      }, () => { dbReady = false; });
      db.doc('lp/custom').onSnapshot(doc => {
        if (!doc.exists) { if (hasCustom()) persistCustom(); return; }
        const j = (doc.data() || {}).json;
        if (j && j !== JSON.stringify(custom)) {
          try { custom = normCustom(JSON.parse(j)); } catch (e) { return; }
          try { localStorage.setItem(KEY_C, JSON.stringify(custom)); } catch (e) {}
          applyCustom(); applySaved(); version++; notify(true);
        }
      }, () => {});
    } catch (e) { db = null; }
  })();

  root.LP.store = store;
})(window);
