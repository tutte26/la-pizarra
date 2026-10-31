/* La Pizarra — capa de datos EN LÍNEA (Supabase).
   Tiene la misma interfaz que la capa de la demostración (store.js), así que las pantallas no cambian.
   - Lee campeonatos, equipos, peloteros y juegos de la base de datos y los recibe en tiempo real.
   - Cada cambio se guarda primero en el teléfono y entra a una cola de envío: si no hay señal,
     se sube solo cuando vuelve (modo sin señal). Ninguna jugada se pierde.
   - Inicio de sesión real con correo y contraseña. */
(function (root) {
  'use strict';
  const E = root.LP.engine;
  const CFG = root.LP_CONFIG || {};
  const D = { champs: [], teams: {}, players: {}, games: [], users: [] };
  const listeners = new Set(), authListeners = new Set();
  const memo = new Map();
  let version = 0, ready = false, me = null, sb = null, connected = false, lastError = '', flushing = false;
  let recovery = false, authNotice = '', lastAuthError = '';
  // Enlace del correo para cambiar la contraseña (llega con #access_token=...&type=recovery o #error=...)
  (function () {
    const h = String(root.location.hash || '');
    if (/type=recovery/.test(h)) recovery = true;
    if (/error_code=|error=/.test(h) && !/^#\//.test(h)) authNotice = /expired/.test(h) ? 'El enlace del correo venció o ya se usó. Pide uno nuevo con «¿Olvidaste tu contraseña?».' : 'No se pudo abrir el enlace del correo. Pide uno nuevo con «¿Olvidaste tu contraseña?».';
  })();
  function authMessage(err) {
    const m = String((err && (err.message || err.code)) || '');
    if (/invalid login credentials|invalid_credentials/i.test(m)) return 'Correo o contraseña incorrectos. Si no la recuerdas, toca «¿Olvidaste tu contraseña?».';
    if (/not confirmed/i.test(m)) return 'Tu correo todavía no está confirmado. Busca el correo de confirmación o pídele ayuda al administrador.';
    if (/rate limit|too many|security purposes/i.test(m)) return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.';
    if (/fetch|network|Failed|timeout/i.test(m) || !m) return 'Sin conexión con la base de datos. Revisa tu internet e intenta de nuevo.';
    if (/should be at least|weak|password/i.test(m)) return 'La contraseña no es válida: usa al menos 8 caracteres.';
    if (/same.*password|different from the old/i.test(m)) return 'La nueva contraseña debe ser distinta de la anterior.';
    return 'No se pudo completar: ' + m;
  }
  const OUTBOX = 'lp-outbox-v1', CACHE = 'lp-cache-v1';
  let outbox = {};
  try { outbox = JSON.parse(localStorage.getItem(OUTBOX) || '{}') || {}; } catch (e) { outbox = {}; }
  const clone = o => JSON.parse(JSON.stringify(o));
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  function notify(remote) { listeners.forEach(fn => { try { fn(!!remote); } catch (e) { console.error(e); } }); }
  function notifyAuth() { authListeners.forEach(fn => { try { fn(me); } catch (e) { console.error(e); } }); }
  function bump(remote) { version++; notify(remote); }
  function cached(key, fn) { const k = version + '|' + key; if (memo.has(k)) return memo.get(k); const v = fn(); memo.set(k, v); if (memo.size > 400) memo.clear(); return v; }

  // ---------- Filas de la base <-> objetos de la página ----------
  const ROW = {
    champs: c => ({ id: c.id, data: c }),
    teams: t => { const { players, ...data } = t; return { id: t.id, champ_id: t.champ, cat_id: t.cat, data }; },
    players: p => ({ id: p.id, team_id: p.team, data: p }),
    games: g => { const { pending, ...data } = g; return { id: g.id, champ_id: g.champ, cat_id: g.cat, data }; },
  };
  function teamPlayers(tid) { return Object.values(D.players).filter(p => p.team === tid).map(p => p.id); }
  function applyRow(table, row, force) {
    const data = row && row.data; if (!data) return;
    data.id = row.id;
    if (table === 'champs') { const i = D.champs.findIndex(c => c.id === row.id); if (i >= 0) D.champs[i] = data; else D.champs.push(data); }
    else if (table === 'teams') { D.teams[row.id] = { ...data, players: teamPlayers(row.id) }; }
    else if (table === 'players') { const old = D.players[row.id]; D.players[row.id] = data; [old && old.team, data.team].forEach(t => { if (t && D.teams[t]) D.teams[t].players = teamPlayers(t); }); }
    else if (table === 'games') {
      const i = D.games.findIndex(g => g.id === row.id);
      if (i >= 0) { const loc = D.games[i]; if (!force && (loc.updatedAt || 0) > (data.updatedAt || 0)) return; D.games[i] = data; } // no pisar un cambio local más nuevo
      else D.games.push(data);
    }
  }
  function removeRow(table, id) {
    if (table === 'champs') { const i = D.champs.findIndex(c => c.id === id); if (i >= 0) D.champs.splice(i, 1); }
    else if (table === 'teams') delete D.teams[id];
    else if (table === 'players') { const p = D.players[id]; delete D.players[id]; if (p && D.teams[p.team]) D.teams[p.team].players = teamPlayers(p.team); }
    else if (table === 'games') { const i = D.games.findIndex(g => g.id === id); if (i >= 0) D.games.splice(i, 1); }
  }
  function applyOutbox() { // lo que todavía no se ha subido se ve igual en la pantalla
    Object.values(outbox).forEach(o => { if (o.op === 'upsert') applyRow(o.table, o.row); else removeRow(o.table, o.row.id); });
  }
  function saveCache() {
    try {
      const snap = JSON.stringify({ at: Date.now(), champs: D.champs, teams: Object.values(D.teams).map(t => ROW.teams(t)), players: Object.values(D.players), games: D.games });
      if (snap.length < 4000000) localStorage.setItem(CACHE, snap);
    } catch (e) {}
  }
  function loadCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (!c) return false;
      c.champs.forEach(x => applyRow('champs', { id: x.id, data: x }));
      c.players.forEach(x => { D.players[x.id] = x; });
      c.teams.forEach(x => applyRow('teams', x));
      c.games.forEach(x => applyRow('games', { id: x.id, data: x }));
      return true;
    } catch (e) { return false; }
  }

  // ---------- Cola de envío (modo sin señal) ----------
  function saveOutbox() { try { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); } catch (e) {} }
  function queue(op, table, row) { outbox[table + '|' + row.id] = { op, table, row, at: Date.now() }; saveOutbox(); flush(); }
  const isNetwork = err => !err || !err.code || /fetch|network|timeout|Failed/i.test(String(err.message || err));
  async function flush() {
    if (flushing || !sb) return;
    flushing = true;
    try {
      const order = { champs: 0, teams: 1, players: 2, games: 3 };
      const items = Object.entries(outbox).sort((a, b) => (order[a[1].table] - order[b[1].table]) || a[1].at - b[1].at);
      for (const [key, o] of items) {
        let res;
        try { res = o.op === 'upsert' ? await sb.from(o.table).upsert(o.row) : await sb.from(o.table).delete().eq('id', o.row.id); }
        catch (e) { res = { error: e }; }
        if (res && res.error) {
          if (isNetwork(res.error)) { connected = false; break; } // sin señal: se reintenta después
          lastError = (res.error.code === '42501' || /policy|permission/i.test(res.error.message || '')) ? 'No tienes permiso para guardar ese cambio. Pide acceso al administrador.' : 'No se pudo guardar un cambio: ' + (res.error.message || res.error.code);
          console.warn('La Pizarra:', res.error);
          revert(o.table, o.row.id);
        } else connected = true;
        if (outbox[key] && outbox[key].at === o.at) delete outbox[key]; // si hubo un cambio más nuevo mientras subía, queda en la cola
        saveOutbox();
      }
    } finally { flushing = false; bump(false); }
  }
  async function revert(table, id) { // un cambio rechazado: la pantalla vuelve a lo que dice la base de datos
    try {
      const { data, error } = await sb.from(table).select('id,data').eq('id', id).maybeSingle();
      if (error) return;
      if (data) { if (table === 'games') { const i = D.games.findIndex(g => g.id === id); if (i >= 0) D.games.splice(i, 1); } applyRow(table, data); }
      else removeRow(table, id);
      bump(true);
    } catch (e) {}
  }
  setInterval(() => { if (Object.keys(outbox).length) flush(); }, 5000);
  root.addEventListener('online', () => flush());
  root.addEventListener('offline', () => { connected = false; bump(false); });

  // ---------- Carga inicial y tiempo real ----------
  async function fetchAll(table, cols) {
    const out = []; let from = 0;
    for (;;) {
      const { data, error } = await sb.from(table).select(cols).range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) break;
      from += 1000;
    }
    return out;
  }
  async function load() {
    try {
      const [c, t, p, g] = await Promise.all([fetchAll('champs', 'id,data'), fetchAll('teams', 'id,data'), fetchAll('players', 'id,data'), fetchAll('games', 'id,data')]);
      D.champs.length = 0; D.games.length = 0; Object.keys(D.teams).forEach(k => delete D.teams[k]); Object.keys(D.players).forEach(k => delete D.players[k]);
      p.forEach(r => { r.data.id = r.id; D.players[r.id] = r.data; });
      c.forEach(r => applyRow('champs', r)); t.forEach(r => applyRow('teams', r)); g.forEach(r => applyRow('games', r));
      connected = true;
      saveCache();
    } catch (e) {
      console.warn('La Pizarra: sin conexión, uso la última copia guardada', e);
      connected = false;
      loadCache();
    }
    applyOutbox();
    ready = true; bump(true);
    flush();
  }
  function subscribe() {
    const ch = sb.channel('la-pizarra');
    ['champs', 'teams', 'players', 'games'].forEach(table => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, p => {
        if (p.eventType === 'DELETE') removeRow(table, p.old && p.old.id);
        // Un cambio que llega de la base de datos manda, salvo que este navegador tenga un cambio suyo sin subir de ese juego.
        // (No se compara la hora: si el reloj del teléfono está adelantado, se perdían los cambios hechos desde otro lado.)
        else if (table === 'games' && p.new && outbox['games|' + p.new.id]) return;
        else applyRow(table, p.new, table === 'games');
        bump(true);
        clearTimeout(subscribe.t); subscribe.t = setTimeout(saveCache, 3000);
      });
    });
    ch.subscribe(status => { if (status === 'SUBSCRIBED') { connected = true; bump(false); } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { connected = false; bump(false); } });
  }

  // ---------- Usuarios y sesión ----------
  async function loadMe(user) {
    if (!user) { me = null; notifyAuth(); return; }
    try {
      const r1 = await sb.from('profiles').select('id,email,name,role').eq('id', user.id).maybeSingle();
      if (r1.error) throw r1.error;
      const r2 = await sb.from('access').select('champ_id,cat_id').eq('user_id', user.id);
      if (r2.error) throw r2.error;
      const prof = r1.data, acc = r2.data;
      const role = prof ? prof.role : 'pending';
      const m = {}; (acc || []).forEach(a => { (m[a.champ_id] = m[a.champ_id] || []).push(a.cat_id); });
      me = { id: user.id, user: user.email, name: (prof && prof.name) || user.email, role, access: role === 'admin' ? 'all' : Object.entries(m).map(([champ, cats]) => ({ champ, cats })) };
      try { localStorage.setItem('lp-me', JSON.stringify(me)); } catch (e) {}
      if (role === 'admin') await loadUsers();
    } catch (e) {
      let c = null; try { c = JSON.parse(localStorage.getItem('lp-me') || 'null'); } catch (er) {} // sin señal: se mantiene la sesión conocida
      me = c && c.id === user.id ? c : { id: user.id, user: user.email, name: user.email, role: 'pending', access: [] };
    }
    notifyAuth(); bump(false);
  }
  async function loadUsers() {
    const { data: profs, error } = await sb.from('profiles').select('id,email,name,role').order('created_at');
    if (error) return;
    const { data: acc } = await sb.from('access').select('user_id,champ_id,cat_id');
    D.users.length = 0;
    profs.forEach(p => {
      const m = {}; (acc || []).filter(a => a.user_id === p.id).forEach(a => { (m[a.champ_id] = m[a.champ_id] || []).push(a.cat_id); });
      D.users.push({ id: p.id, user: p.email, name: p.name || p.email, role: p.role, access: p.role === 'admin' ? 'all' : Object.entries(m).map(([champ, cats]) => ({ champ, cats })) });
    });
  }

  const cat = (champId, catId) => { const c = D.champs.find(x => x.id === champId); return c ? (c.categories || []).find(x => x.id === catId) : null; };
  const names = p => (D.players[p] ? D.players[p].name : 'Jugador');
  const short = p => { const n = names(p).split(' '); return n.length > 1 ? n[0][0] + '. ' + n.slice(1).join(' ') : n[0]; };
  const lastName = p => { const n = names(p).split(' '); return n.slice(1).join(' ') || n[0]; };
  const newId = prefix => prefix + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 46656).toString(36).toUpperCase();

  const store = {
    online: true,
    today: today(),
    ready: () => ready,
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
    state: g => cached('st:' + g.id + ':' + (g.events || []).length, () => E.replay(g, names, cat(g.champ, g.cat))),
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
    teamRecord: teamId => { const t = D.teams[teamId]; if (!t) return null; return store.standings(t.champ, t.cat, t.group).find(r => r.team.id === teamId); },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    onAuth: fn => { authListeners.add(fn); return () => authListeners.delete(fn); },
    version: () => version,
    startLive: () => null,
    takeControl: () => {},
    hasSaved: () => false,
    newId,

    // Estado de la conexión para mostrarlo al anotador
    syncMode: () => (Object.keys(outbox).length ? (connected ? 'pending' : 'offline') : (connected ? 'db' : 'offline')),
    syncInfo: () => ({ pending: Object.keys(outbox).filter(k => k.startsWith('games|')).length, total: Object.keys(outbox).length, connected, error: lastError }),
    clearError: () => { lastError = ''; },

    saveGame: (g, audit) => {
      if (audit) g.audit = (g.audit || []).concat([{ at: new Date().toISOString(), user: audit.user, text: audit.text }]);
      g.pending = null; g.updatedAt = Date.now();
      const i = D.games.findIndex(x => x.id === g.id); if (i >= 0) D.games[i] = g; else D.games.push(g);
      queue('upsert', 'games', ROW.games(g)); bump(false);
      return true;
    },
    addPlayers: (teamId, list) => {
      if (!D.teams[teamId]) return [];
      const ids = list.map(x => { const id = newId('P'); const p = { id, team: teamId, name: x.name, num: x.num, pos: x.pos || 'UT', bats: x.bats || 'D', throws: x.throws || 'D' }; D.players[id] = p; queue('upsert', 'players', ROW.players(p)); return id; });
      D.teams[teamId].players = teamPlayers(teamId); bump(false);
      return ids;
    },
    updatePlayer: (pid, data) => { const p = D.players[pid]; if (!p) return; Object.assign(p, data); queue('upsert', 'players', ROW.players(p)); bump(false); },
    savePlayer: pl => { D.players[pl.id] = clone(pl); if (D.teams[pl.team]) D.teams[pl.team].players = teamPlayers(pl.team); queue('upsert', 'players', ROW.players(pl)); bump(false); },
    createGame: ({ champ, cat: k, away, home, date, time, stadium }) => {
      const nums = D.games.filter(g => g.champ === champ).map(g => g.num);
      const num = (nums.length ? Math.max(...nums) : 0) + 1;
      let id = champ + '-' + num; if (D.games.some(g => g.id === id)) id += '-' + Math.floor(Math.random() * 1296).toString(36);
      const g = { id, champ, cat: k, group: (D.teams[away] || {}).group || 'A', num, week: 1, date, time, stadium, away, home, status: 'scheduled', events: [], updatedAt: Date.now() };
      D.games.push(g); queue('upsert', 'games', ROW.games(g)); bump(false);
      return id;
    },
    createGames: list => { list.forEach(g => { const x = { ...clone(g), updatedAt: Date.now() }; D.games.push(x); queue('upsert', 'games', ROW.games(x)); }); bump(false); },
    removeGame: id => { removeRow('games', id); queue('delete', 'games', { id }); bump(false); },
    saveChamp: c => { applyRow('champs', { id: c.id, data: clone(c) }); queue('upsert', 'champs', ROW.champs(c)); bump(false); },
    deleteChamp: id => { removeRow('champs', id); queue('delete', 'champs', { id }); bump(false); },
    saveTeam: t => { const x = { ...clone(t), players: teamPlayers(t.id) }; D.teams[t.id] = x; queue('upsert', 'teams', ROW.teams(x)); bump(false); },
    deleteTeam: id => { removeRow('teams', id); queue('delete', 'teams', { id }); bump(false); },
    deletePlayers: ids => { ids.forEach(id => { removeRow('players', id); queue('delete', 'players', { id }); }); bump(false); },
    playerUsed: pid => D.games.some(g => (g.events || []).some(ev => ev.bat === pid || ev.p === pid || (ev.mv || []).some(m => m.p === pid)) || ['away', 'home'].some(sd => (g.lineups && g.lineups[sd] || []).some(x => x.p === pid) || (g.pitchers && g.pitchers[sd] === pid))),

    // ---------- Sesión ----------
    currentUser: () => me,
    login: async (email, pass) => {
      lastAuthError = '';
      let res; try { res = await sb.auth.signInWithPassword({ email: String(email).trim(), password: pass }); } catch (e) { res = { error: e }; }
      const { data, error } = res;
      if (error || !data || !data.user) { lastAuthError = authMessage(error); return null; }
      await loadMe(data.user);
      return me;
    },
    signUp: async (name, email, pass) => {
      const { data, error } = await sb.auth.signUp({ email: String(email).trim(), password: pass, options: { data: { name } } });
      if (error) return { ok: false, error: /registered|exists/i.test(error.message) ? 'Ese correo ya tiene una cuenta. Entra con tu contraseña.' : error.message };
      if (data && data.session) await loadMe(data.user);
      return { ok: true, needsConfirm: !(data && data.session) };
    },
    authError: () => lastAuthError,
    authNotice: () => authNotice,
    clearAuthNotice: () => { authNotice = ''; },
    inRecovery: () => recovery && !!me,
    resetPassword: async email => {
      const { error } = await sb.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: root.location.origin + root.location.pathname });
      return error ? { ok: false, error: authMessage(error) } : { ok: true };
    },
    updatePassword: async pass => {
      const { error } = await sb.auth.updateUser({ password: pass });
      if (error) return { ok: false, error: authMessage(error) };
      recovery = false; notifyAuth(); return { ok: true };
    },
    refreshUsers: async () => { if (me && me.role === 'admin') { await loadUsers(); bump(false); } },
    refreshMe: async () => { const { data } = await sb.auth.getSession(); await loadMe(data && data.session ? data.session.user : null); return me; },
    logout: async () => { try { await sb.auth.signOut(); } catch (e) {} me = null; try { localStorage.removeItem('lp-me'); } catch (e) {} notifyAuth(); },
    // Administración de usuarios: cada anotador crea su cuenta y el administrador le asigna permisos
    saveUser: async u => {
      if (!u.id) return;
      const { error } = await sb.from('profiles').update({ name: u.name, role: u.role }).eq('id', u.id);
      if (error) { lastError = 'No se pudo guardar el usuario: ' + error.message; bump(false); return; }
      await sb.from('access').delete().eq('user_id', u.id);
      const rows = []; if (u.role === 'scorer' && Array.isArray(u.access)) u.access.forEach(a => a.cats.forEach(k => rows.push({ user_id: u.id, champ_id: a.champ, cat_id: k })));
      if (rows.length) await sb.from('access').insert(rows);
      await loadUsers(); bump(false);
    },
    deleteUser: async user => { const u = D.users.find(x => x.user === user); if (!u) return; await store.saveUser({ ...u, role: 'pending', access: [] }); },

    // ---------- Respaldos ----------
    exportData: () => ({ app: 'La Pizarra', version: 1, exported: new Date().toISOString(), champs: D.champs, teams: Object.values(D.teams).map(t => { const { players, ...r } = t; return r; }), players: Object.values(D.players), games: D.games.map(g => { const { pending, ...r } = g; return r; }) }),
    importData: async data => {
      const batches = [['champs', (data.champs || []).map(ROW.champs)], ['teams', (data.teams || []).map(ROW.teams)], ['players', (data.players || []).map(ROW.players)], ['games', (data.games || []).map(g => ROW.games({ ...g, updatedAt: Date.now() }))]];
      for (const [table, rows] of batches) {
        for (let i = 0; i < rows.length; i += 200) {
          const { error } = await sb.from(table).upsert(rows.slice(i, i + 200));
          if (error) throw new Error('No se pudo restaurar ' + table + ': ' + error.message);
        }
      }
      await load();
      return true;
    },
  };
  root.LP.store = store;

  // ---------- Arranque ----------
  if (!root.supabase || !CFG.supabaseUrl) { console.error('La Pizarra: falta la configuración de la base de datos'); ready = true; return; }
  sb = root.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
  sb.auth.getSession().then(({ data }) => loadMe(data && data.session ? data.session.user : null)).catch(() => {
    try { me = JSON.parse(localStorage.getItem('lp-me') || 'null'); } catch (e) { me = null; } notifyAuth();
  });
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { recovery = true; if (session) loadMe(session.user).then(() => { root.location.hash = '#/acceso'; }); return; }
    if (event === 'SIGNED_OUT') { me = null; recovery = false; notifyAuth(); } else if (event === 'SIGNED_IN' && session && (!me || me.id !== session.user.id)) loadMe(session.user);
  });
  if (authNotice || recovery) setTimeout(() => { if (!/^#\//.test(root.location.hash)) root.location.hash = '#/acceso'; }, recovery ? 1500 : 0);
  load();
  subscribe();
})(window);
