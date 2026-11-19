/* La Pizarra — sección del anotador (etapa 2).
   Acceso con usuario y contraseña, calendario del anotador, preparar el juego, anotar lanzamiento por
   lanzamiento, corredores, cambios, deshacer y corregir, verificación continua y cierre del juego.
   Funciona igual en teléfono, tablet y computadora. */
(function () {
  'use strict';
  const E = window.LP.engine, S = window.LP.store;
  const U = () => window.LP.ui;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const POS_LIST = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'BA'];
  const HIT = cat => LP.engine.hitter(cat); // 'dh' | 'ba' | 'none'
  const XTRA = cat => (HIT(cat) === 'dh' ? 'DH' : 'BA');
  const HIT_TXT = { dh: 'Esta categoría juega con bateador designado (DH): batea por el lanzador, y el lanzador no batea. Son 9 en el orden.', ba: 'Esta categoría juega con bateador asignado (BA): un bateador más en el orden, y el lanzador también batea. Son 10 en el orden.', none: 'En esta categoría no hay bateador extra: el lanzador batea y va en el orden con la posición P.' };
  const BASE = E.BASE;

  const sc = { user: null, draft: {}, tab: {}, deskCat: null, setup: {}, close: {}, edit: {}, resetArmed: false, newsEdit: false };

  // ---------- Sesión ----------
  function loadSession() {
    try { const u = JSON.parse(localStorage.getItem('lp-session') || 'null'); return u ? S.users().find(x => x.user === u.user) || null : null; } catch (e) { return null; }
  }
  function setSession(u) {
    sc.user = u;
    if (S.online) { if (!u) S.logout(); return; } // en línea la sesión la maneja la base de datos
    try { if (u) localStorage.setItem('lp-session', JSON.stringify({ user: u.user })); else localStorage.removeItem('lp-session'); } catch (e) {}
  }
  sc.user = S.online ? (S.currentUser ? S.currentUser() : null) : loadSession();
  if (S.onAuth) S.onAuth(u => { sc.user = u; const v = U() && U().route().view; if (v === 'login' || v === 'desk' || v === 'score' || v === 'admin') rerender(); });
  const allowed = (champ, cat) => sc.user && (sc.user.access === 'all' || sc.user.access.some(a => a.champ === champ && a.cats.includes(cat)));
  const accessList = () => { const out = []; S.champs().forEach(c => c.categories.forEach(k => { if (allowed(c.id, k.id)) out.push({ champ: c, cat: k }); })); return out; };
  const go = h => { location.hash = h; };
  const rerender = () => U().render();
  const toast = m => U().toast(m);
  const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const catOf = g => E.gameCfg(g, S.cat(g.champ, g.cat)); // con los innings propios del juego (dobles juegos a 7)
  const st0 = g => E.replay(g, S.names, catOf(g));

  function save(g, text) {
    const ok = S.saveGame(g, text ? { user: sc.user ? sc.user.name : 'Anotador', text } : null);
    if (!ok) toast('No se pudo guardar en este navegador. Revisa el espacio disponible.');
    return ok;
  }

  // ---------- Acceso ----------
  function viewLogin() {
    if (S.online && S.inRecovery && S.inRecovery()) return `<section class="card login"><img src="img/emblem.png" alt=""><div><div class="eyebrow">Cambiar contraseña</div><h2 class="sc-title">Escribe tu nueva contraseña</h2></div>
      <form id="scNewPass" novalidate class="stack" style="text-align:left">
        <p class="muted" style="margin:0">Cuenta: <b>${esc(sc.user ? sc.user.user : '')}</b></p>
        <div class="field-row"><label for="npPass">Nueva contraseña (mínimo 8 caracteres)</label><input id="npPass" type="password" autocomplete="new-password" required></div>
        <div class="field-row"><label for="npPass2">Repítela</label><input id="npPass2" type="password" autocomplete="new-password" required></div>
        <label class="check"><input type="checkbox" data-showpass="npPass,npPass2"> Mostrar contraseña</label>
        <p class="err" id="npErr" hidden></p>
        <button class="btn primary" type="submit">Guardar contraseña</button>
      </form></section>`;
    if (sc.user && S.online && (sc.user.role === 'pending' || sc.user.role === 'disabled')) return `<section class="card login"><img src="img/emblem.png" alt=""><div><div class="eyebrow">Cuenta creada</div><h2 class="sc-title">Hola, ${esc(sc.user.name)}</h2></div>
      <p class="muted" style="margin:0">Tu cuenta (${esc(sc.user.user)}) ya existe, pero todavía no tiene permisos. Pídele al administrador de La Pizarra que te asigne los campeonatos que vas a anotar.</p><button class="btn primary" data-sc="recheck">Ya me dieron acceso</button><button class="btn" data-sc="logout">Salir</button></section>`;
    if (sc.user) return `<section class="card login"><img src="img/emblem.png" alt=""><div><div class="eyebrow">Sección del anotador</div><h2 class="sc-title">Hola, ${esc(sc.user.name)}</h2></div>
      <a class="btn primary" href="#/anotador">Ir a mis juegos</a><button class="btn" data-sc="logout">Salir</button></section>`;
    return `<section class="card login"><img src="img/emblem.png" alt=""><div><div class="eyebrow">Solo personal autorizado</div><h2 class="sc-title">Acceso de anotadores</h2></div>
      <form id="scLogin" novalidate>
        <div class="field-row"><label for="lgUser">${S.online ? 'Correo' : 'Usuario'}</label><input id="lgUser" ${S.online ? 'type="email"' : ''} autocomplete="username" autocapitalize="none" required></div>
        <div class="field-row"><label for="lgPass">Contraseña</label><input id="lgPass" type="password" autocomplete="current-password" required></div>
        <label class="check" style="margin:2px 0 6px"><input type="checkbox" data-showpass="lgPass"> Mostrar contraseña</label>
        ${S.online && S.authNotice && S.authNotice() ? `<p class="err" style="margin:0 0 8px">${esc(S.authNotice())}</p>` : ''}
        <p class="err" id="lgErr" hidden></p>
        <button class="btn primary" type="submit">Entrar</button>
      </form>
      ${S.online ? `<details class="roster-box" ${sc.forgotOpen ? 'open' : ''}><summary>¿Olvidaste tu contraseña?</summary>
        <form id="scForgot" novalidate class="stack" style="margin-top:10px;text-align:left">
          <p class="muted" style="margin:0">Escribe el correo de tu cuenta. Te llega un enlace para crear una contraseña nueva (revisa también la carpeta de spam).</p>
          <div class="field-row"><label for="fgEmail">Correo</label><input id="fgEmail" type="email" autocomplete="email" autocapitalize="none" required></div>
          <p class="err" id="fgErr" hidden></p>
          <p class="ok-msg" id="fgOk" hidden></p>
          <button class="btn navy" type="submit">Enviarme el enlace</button>
        </form></details>` : ''}
      ${S.online ? `<details class="roster-box" ${sc.signupOpen ? 'open' : ''}><summary>¿Eres anotador y no tienes cuenta? Créala aquí</summary>
        <form id="scSignup" novalidate class="stack" style="margin-top:10px;text-align:left">
          <div class="field-row"><label for="suName">Nombre y apellido</label><input id="suName" autocomplete="name" required></div>
          <div class="field-row"><label for="suEmail">Correo</label><input id="suEmail" type="email" autocomplete="email" autocapitalize="none" required></div>
          <div class="field-row"><label for="suPass">Contraseña (mínimo 8 caracteres)</label><input id="suPass" type="password" autocomplete="new-password" required></div>
          <p class="err" id="suErr" hidden></p>
          <button class="btn navy" type="submit">Crear cuenta</button>
          <p class="legend" style="margin:0">Después de crearla, el administrador te asigna los campeonatos que vas a anotar.</p>
        </form></details>` : `<div class="note"><b>Usuarios de la demostración</b> (contraseña <code>pizarra</code>):<br><code>master</code> anota la Liga Master (Master y Super Master).<br><code>menores</code> anota el torneo de menores.<br><code>admin</code> puede anotar todos los campeonatos.</div>`}
    </section>`;
  }
  function needLogin() { return `<section class="card empty"><h3>Necesitas entrar como anotador</h3><p>Esta sección es solo para anotadores autorizados.</p><a class="btn primary" href="#/acceso">Entrar</a></section>`; }

  // ---------- Calendario del anotador ----------
  function viewDesk() {
    if (!sc.user) return needLogin();
    const list = accessList();
    if (!list.length) return scHeader('Mis juegos') + (sc.user.role === 'admin'
      ? `<section class="card empty"><h3>Todavía no hay campeonatos</h3><p>Crea el primero en Administración o carga un respaldo.</p><div class="row" style="justify-content:center"><a class="btn primary" href="#/admin/campeonatos">Crear campeonato</a><a class="btn" href="#/admin/respaldo">Cargar respaldo</a></div></section>`
      : `<section class="card empty"><h3>No tienes campeonatos asignados</h3><p>Pide al administrador que te asigne un campeonato y categoría.</p></section>`);
    if (!sc.deskCat || !list.some(x => x.champ.id + '|' + x.cat.id === sc.deskCat)) sc.deskCat = list[0].champ.id + '|' + list[0].cat.id;
    const [cid, kid] = sc.deskCat.split('|');
    const champ = S.champ(cid), cat = S.cat(cid, kid);
    const games = S.games({ champ: cid, cat: kid }).sort((a, b) => a.num - b.num);
    const cond = g => g.status === 'final' ? '<span class="chip final">Final</span>' : g.status === 'live' ? '<span class="chip live"><span class="live-dot"></span>Jugando</span>' : '<span class="chip">Por jugar</span>';
    let h = scHeader('Mis juegos', `${esc(champ.short)} · ${esc(cat.name)}`);
    const teams = S.teams(cid, kid).sort((a, b) => a.name.localeCompare(b.name));
    const ng = sc.newGame;
    const tOpts = sel => `<option value="">— Escoge —</option>` + teams.map(t => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
    const newGameCard = ng ? `<section class="card stack"><div class="eyebrow">Nuevo juego · ${esc(champ.short)} · ${esc(cat.name)}</div><div class="grid tech-form">
      <div class="field-row"><label for="ngA">Visitante</label><select class="input" id="ngA" data-ng="away">${tOpts(ng.away)}</select></div>
      <div class="field-row"><label for="ngH">Home club</label><select class="input" id="ngH" data-ng="home">${tOpts(ng.home)}</select></div>
      <div class="field-row"><label for="ngD">Fecha</label><input class="input" id="ngD" type="date" data-ng="date" value="${esc(ng.date)}"></div>
      <div class="field-row"><label for="ngT">Hora</label><input class="input" id="ngT" type="time" data-ng="time" value="${esc(ng.time)}"></div>
      <div class="field-row"><label for="ngS">Estadio</label><input class="input" id="ngS" data-ng="stadium" value="${esc(ng.stadium)}"></div></div>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-sc="newgame-cancel">Cancelar</button><button class="btn primary" data-sc="newgame-save">Crear juego</button></div></section>` : '';
    h += `<section class="card stack"><div class="seg" role="group" aria-label="Campeonato y categoría">${list.map(x => { const v = x.champ.id + '|' + x.cat.id; return `<button data-sc="deskcat" data-v="${esc(v)}" aria-pressed="${v === sc.deskCat}">${esc(x.champ.short)} · ${esc(x.cat.name)}</button>`; }).join('')}</div>
      <div class="row" style="justify-content:space-between"><div class="row"><label for="deskSearch" class="muted" style="font-weight:700;font-size:14px">Número de juego</label><input class="input" id="deskSearch" inputmode="numeric" placeholder="Ej.: 38" style="width:120px"></div>${ng ? '' : '<button class="btn sm navy" data-sc="newgame-open">+ Nuevo juego</button>'}</div></section>${newGameCard}
      <div class="tbl"><table class="data" id="deskTable"><thead><tr><th class="l">N°</th><th class="l">Fecha</th><th class="l">Visitante</th><th>C</th><th class="l">Home club</th><th>C</th><th class="l">Condición</th><th class="l"></th></tr></thead><tbody>
      ${games.map(g => { const A = S.team(g.away), H = S.team(g.home); const st = g.status !== 'scheduled' ? S.state(g) : null;
        const act = g.status === 'scheduled' ? `<a class="btn sm primary" href="#/anotar/${esc(g.id)}/preparar">Preparar</a>` : g.status === 'live' ? (g.pending ? `<button class="btn sm primary" data-sc="take" data-g="${esc(g.id)}">Tomar el juego</button>` : `<a class="btn sm primary" href="#/anotar/${esc(g.id)}">Anotar</a>`) : `<a class="btn sm" href="#/anotar/${esc(g.id)}">Ver</a>`;
        return `<tr data-num="${g.num}"><td class="l"><b>${g.num}</b></td><td class="l">${esc(U().fmtDate(g.date))} · ${esc(U().fmtTime(g.time))}</td><td class="l">${esc(A.name)}</td><td>${st ? st.score.away : ''}</td><td class="l">${esc(H.name)}</td><td>${st ? st.score.home : ''}</td><td class="l">${cond(g)}</td><td class="l">${act}</td></tr>`; }).join('')}
      </tbody></table></div>
      <section class="card row" style="justify-content:space-between"><span class="muted" style="font-size:13px">${S.online ? syncText() : S.syncMode() === 'db' ? '<b style="color:var(--ok)">Sincronizado.</b> Lo que anotas se ve al instante en tus otros dispositivos con esta página abierta.' : 'Lo que anotas se guarda en este navegador. La página pública se actualiza sola si la tienes abierta en otra pestaña.'}</span>
      ${S.online ? '' : `<button class="btn sm ${sc.resetArmed ? 'primary' : ''}" data-sc="reset">${sc.resetArmed ? 'Toca otra vez para confirmar' : 'Restablecer datos de ejemplo'}</button>`}</section>`;
    return h;
  }
  // Estado de la conexión (versión en línea): en línea, subiendo o sin señal
  function syncText() {
    const i = S.syncInfo ? S.syncInfo() : { pending: 0, total: 0, connected: true };
    if (i.error) return `<b style="color:var(--red)">${esc(i.error)}</b>`;
    if (!i.total) return i.connected ? '<b style="color:var(--ok)">En línea.</b> Cada jugada se publica al instante.' : '<b style="color:var(--warn)">Sin señal.</b> Puedes seguir anotando: todo se guarda en este dispositivo y se sube solo cuando vuelva la conexión.';
    return i.connected ? `<b style="color:var(--warn)">Subiendo ${i.total} cambio${i.total === 1 ? '' : 's'}…</b>` : `<b style="color:var(--warn)">Sin señal: ${i.total} cambio${i.total === 1 ? '' : 's'} guardado${i.total === 1 ? '' : 's'} en este dispositivo.</b> Se suben solos cuando vuelva la conexión. No cierres sesión.`;
  }
  function syncChip() {
    if (!S.online) return '';
    const i = S.syncInfo(); const st = i.error ? 'err' : !i.total && i.connected ? 'ok' : 'wait';
    return `<span class="sync-chip ${st}" title="Estado de la conexión">${st === 'ok' ? '● En línea' : st === 'err' ? '● Error al guardar' : i.connected ? '● Subiendo ' + i.total : '● Sin señal' + (i.total ? ' · ' + i.total + ' por subir' : '')}</span>`;
  }
  function scHeader(title, sub) {
    return `<div class="sc-head"><div><div class="eyebrow">Sección del anotador${sub ? ' · ' + sub : ''}</div><h2 class="sc-title">${title}</h2></div><div class="row">${sc.user.role === 'admin' ? '<a class="btn sm navy" href="#/admin">Administración</a>' : ''}<span class="chip">${esc(sc.user.name)}</span><button class="btn sm" data-sc="logout">Salir</button></div></div>`;
  }

  // ---------- Preparar el juego ----------
  // Lee un roster pegado: una línea por pelotero, por ejemplo "13 Salvador Pérez C D/D" o copiado de Excel
  const POS_ALIAS = { DH: 'DH', BD: 'DH', BA: 'BA', OF: 'OF', IF: 'IF', INF: 'IF', UT: 'UT', SP: 'P', RP: 'P', LHP: 'P', RHP: 'P', JC: 'UT', JA: 'UT', LD: 'UT' };
  const HAND = c => ({ D: 'D', R: 'D', Z: 'Z', L: 'Z', I: 'Z', A: 'A', S: 'A', B: 'A' }[String(c).toUpperCase()] || null);
  function parseRoster(text) {
    const out = [], bad = [];
    String(text || '').split(/\r?\n/).forEach(line => {
      const raw = line.trim(); if (!raw) return;
      let toks = raw.replace(/[;,\t]+/g, ' ').split(/\s+/).filter(Boolean);
      let num = '', pos = '', bats = '', throws = '';
      if (/^#?\d{1,3}$/.test(toks[0])) num = toks.shift().replace('#', '');
      for (let k = 0; k < 3 && toks.length > 1; k++) {
        const last = toks[toks.length - 1].toUpperCase().replace(/\.$/, '');
        const hm = last.match(/^([DRZLIASB])\s*[\/-]\s*([DRZLI])$/);
        if (hm && !bats) { bats = HAND(hm[1]); throws = HAND(hm[2]); toks.pop(); continue; }
        if (!pos && (POS_LIST.includes(last) || POS_ALIAS[last])) { pos = POS_ALIAS[last] || last; toks.pop(); continue; }
        if (!num && /^#?\d{1,3}$/.test(last)) { num = last.replace('#', ''); toks.pop(); continue; }
        break;
      }
      const name = toks.join(' ').replace(/\s+/g, ' ').trim();
      if (!name || name.length < 3) { bad.push(raw); return; }
      const nice = name.split(' ').map(w => w.charAt(0).toLocaleUpperCase('es') + w.slice(1)).join(' ');
      out.push({ num: num ? +num : '', name: nice, pos: pos === 'BA' || pos === 'DH' ? 'UT' : (pos || 'UT'), lpos: pos || '', bats: bats || 'D', throws: throws || 'D' });
    });
    return { players: out, bad };
  }
  function suggestLineup(team, cat) {
    const ps = team.players.map(id => S.player(id)).filter(p => p && !p.inactive);
    const used = new Set();
    const take = pos => { const p = ps.find(x => x.pos === pos && !used.has(x.id)); if (p) used.add(p.id); return p ? p.id : ''; };
    const sp = take('P');
    const need = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    const field = need.map(pos => ({ p: take(pos), pos }));
    field.forEach(f => { if (!f.p) { const p = ps.find(x => !used.has(x.id) && x.pos !== 'P'); if (p) { used.add(p.id); f.p = p.id; } } });
    const lineup = [field[7], field[3], field[5], field[1], field[2], field[6], field[0], field[4]];
    const hm = HIT(cat);
    if (hm !== 'dh') lineup.push({ p: sp, pos: 'P' });
    if (hm !== 'none') { const x = ps.find(q => !used.has(q.id) && q.pos !== 'P'); if (x) used.add(x.id); lineup.splice(3, 0, { p: x ? x.id : '', pos: XTRA(cat) }); }
    return { lineup, pitcher: sp };
  }
  function setupState(g) {
    if (sc.setup[g.id]) return sc.setup[g.id];
    const cat = catOf(g);
    const A = suggestLineup(S.team(g.away), cat), H = suggestLineup(S.team(g.home), cat);
    const m = g.meta || {};
    sc.setup[g.id] = {
      lineups: { away: (g.lineups && g.lineups.away && g.lineups.away.length) ? g.lineups.away.map(x => ({ ...x, pos: E.posLabel(x.pos, cat) })) : A.lineup, home: (g.lineups && g.lineups.home && g.lineups.home.length) ? g.lineups.home.map(x => ({ ...x, pos: E.posLabel(x.pos, cat) })) : H.lineup },
      pitchers: { away: (g.pitchers && g.pitchers.away) || A.pitcher, home: (g.pitchers && g.pitchers.home) || H.pitcher },
      info: { date: g.date, time: g.time, stadium: g.stadium },
      paste: { away: '', home: '' },
      meta: { start: (m.start || g.time || nowHM()), ppal: (m.umps || {}).ppal || '', b1: (m.umps || {}).b1 || '', b2: (m.umps || {}).b2 || '', b3: (m.umps || {}).b3 || '', oficial: (m.scorers || {}).oficial || (sc.user ? sc.user.name : ''), auxiliar: (m.scorers || {}).auxiliar || '' },
    };
    return sc.setup[g.id];
  }
  function lineupProblems(g, side, stp) {
    const cat = catOf(g), L = stp.lineups[side], probs = [];
    const T = S.team(g[side]);
    const hm = HIT(cat);
    const need = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'].concat(hm === 'dh' ? ['DH'] : hm === 'ba' ? ['P', 'BA'] : ['P']);
    need.forEach(pos => { const n = L.filter(x => x.pos === pos).length; if (n === 0) probs.push(`Falta el ${pos === 'BA' ? 'bateador asignado (BA)' : pos === 'DH' ? 'bateador designado (DH)' : pos}.`); if (n > 1) probs.push(`Hay más de un ${pos}.`); });
    if (hm !== 'ba' && L.some(x => x.pos === 'BA')) probs.push('Esta categoría no usa bateador asignado (BA).');
    if (hm !== 'dh' && L.some(x => x.pos === 'DH')) probs.push('Esta categoría no usa bateador designado (DH).');
    const want = hm === 'ba' ? 10 : 9; if (L.length !== want && !L.some(x => !x.p)) probs.push(`El orden al bate debe tener ${want} bateadores (tiene ${L.length}).`);
    if (L.some(x => !x.p)) probs.push('Hay turnos sin pelotero.');
    if (!stp.pitchers[side]) probs.push('Falta el lanzador abridor.');
    const ids = L.map(x => x.p).filter(Boolean); if (new Set(ids).size !== ids.length) probs.push('Hay un pelotero repetido en el orden al bate.');
    if (hm === 'dh') { if (ids.includes(stp.pitchers[side])) probs.push('Con bateador designado, el lanzador abridor no batea: quítalo del orden.'); if (L.some(x => x.pos === 'P')) probs.push('Con bateador designado no va un P en el orden al bate.'); }
    else { const pl = L.find(x => x.pos === 'P'); if (pl && pl.p !== stp.pitchers[side]) probs.push('El P del orden al bate debe ser el lanzador abridor.'); }
    return probs.map(p => T.abbr + ': ' + p);
  }
  function viewSetup(g) {
    const stp = setupState(g), cat = catOf(g);
    const sideCard = side => {
      const T = S.team(g[side]); const roster = T.players.map(id => S.player(id)).filter(p => p && (!p.inactive || stp.lineups[side].some(x => x.p === p.id) || stp.pitchers[side] === p.id));
      const opt = (p, sel) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${p.num !== '' ? '#' + p.num + ' ' : ''}${esc(p.name)} (${esc(p.pos)})</option>`;
      const groups = E.rosterGroups(roster);
      const opts = (sel, pitFirst) => `<option value="" ${sel ? '' : 'selected'}>— Escoge —</option>` + (pitFirst ? groups.slice().sort((a, b) => (b.key === 'p') - (a.key === 'p')) : groups).map(gr => `<optgroup label="${esc(gr.label)}">${gr.list.map(p => opt(p, sel)).join('')}</optgroup>`).join('');
      const pasteBox = `<details class="roster-box" ${roster.length < 10 ? 'open' : ''}><summary>${roster.length ? `Roster: ${roster.length} peloteros · agregar más` : 'Este equipo no tiene roster: pégalo aquí'}</summary>
        <p class="legend" style="margin:6px 0">Una línea por pelotero: número, nombre, posición y, si quieres, batea/lanza. Ej.: <b>13 Salvador Pérez C D/D</b>. Si pegas primero el lineup en orden (con DH para el bateador designado) y después los pitchers, el orden al bate se arma solo. Puedes copiar desde Excel o WhatsApp.</p>
        <textarea class="input" rows="6" data-paste="${side}" placeholder="13 Salvador Pérez C D/D\n27 José Altuve 2B D/D\n58 Pablo López P D/D">${esc(stp.paste[side])}</textarea>
        <div class="row" style="margin-top:8px"><button class="btn sm navy" data-sc="addroster" data-side="${side}">Agregar al roster</button><span class="muted" style="font-size:13px">También puedes agregar peloteros durante el juego desde «Cambios».</span></div></details>`;
      return `<section class="card stack"><div class="row">${U().crest(T, 'sm')}<h3 style="font-size:22px">${esc(T.name)}</h3><span class="muted">${side === 'away' ? 'Visitante · batea primero' : 'Home club'}</span></div>${pasteBox}
        <div class="lineup-grid">${stp.lineups[side].map((x, i) => `<div class="slot"><b>${i + 1}</b><select class="input" data-ls="${side}|${i}|p" aria-label="Turno ${i + 1}">${opts(x.p)}</select><select class="input" data-ls="${side}|${i}|pos" aria-label="Posición del turno ${i + 1}">${POS_LIST.filter(p => (p !== 'BA' || HIT(cat) === 'ba') && (p !== 'DH' || HIT(cat) === 'dh') || p === x.pos).map(p => `<option ${p === x.pos ? 'selected' : ''}>${p}</option>`).join('')}</select></div>`).join('')}</div>
        <div class="row"><button class="btn sm" data-sc="addslot" data-side="${side}">+ Bateador</button>${stp.lineups[side].length > (HIT(cat) === 'ba' ? 10 : 9) ? `<button class="btn sm" data-sc="rmslot" data-side="${side}">Quitar el último</button>` : ''}</div>
        <div class="field-row"><label for="sp-${side}">Lanzador abridor</label><select class="input" id="sp-${side}" data-pitcher="${side}">${opts(stp.pitchers[side], true)}</select></div></section>`;
    };
    const m = stp.meta;
    const probs = lineupProblems(g, 'away', stp).concat(lineupProblems(g, 'home', stp));
    const inp = (k, label, type) => `<div class="field-row"><label for="mt-${k}">${label}</label><input class="input" id="mt-${k}" ${type ? `type="${type}"` : ''} data-meta="${k}" value="${esc(m[k])}"></div>`;
    return `${scHeader('Preparar el juego ' + g.num, esc(S.team(g.away).abbr) + ' vs ' + esc(S.team(g.home).abbr))}
      <a class="link" href="#/anotador">← Mis juegos</a>
      <p class="muted" style="margin:0">${HIT_TXT[HIT(cat)]} Ya te propongo un orden a partir del roster; cámbialo como lo entregó cada manager.</p>
      <div class="grid setup-grid">${sideCard('away')}${sideCard('home')}</div>
      <section class="card stack"><div class="eyebrow">Datos del juego</div><div class="grid tech-form"><div class="field-row"><label for="gi-date">Fecha</label><input class="input" id="gi-date" type="date" data-info="date" value="${esc(stp.info.date)}"></div><div class="field-row"><label for="gi-time">Hora</label><input class="input" id="gi-time" type="time" data-info="time" value="${esc(stp.info.time)}"></div><div class="field-row"><label for="gi-st">Estadio</label><input class="input" id="gi-st" data-info="stadium" value="${esc(stp.info.stadium)}"></div></div><div><button class="btn sm" data-sc="saveinfo">Guardar fecha, hora y estadio</button></div></section>
      <section class="card stack"><div class="eyebrow">Datos técnicos</div><div class="grid tech-form">${inp('start', 'Hora de inicio', 'time')}${inp('ppal', 'Árbitro principal')}${inp('b1', 'Árbitro de 1B')}${inp('b2', 'Árbitro de 2B')}${inp('b3', 'Árbitro de 3B')}${inp('oficial', 'Anotador oficial')}${inp('auxiliar', 'Anotador auxiliar')}</div></section>
      ${probs.length ? `<div class="proof bad">! <span>${probs.map(esc).join('<br>')}</span></div>` : '<div class="proof">✓ <span>Los dos lineups están completos.</span></div>'}
      ${g.lineupsConfirmedAt ? '<div class="proof">✓ <span>Alineaciones guardadas. La importación automática de este juego está detenida.</span></div>' : ''}
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap"><a class="btn" href="#/anotador">Cancelar</a><button class="btn" data-sc="save-lineups" ${probs.length ? 'disabled' : ''}>${g.lineupsConfirmedAt ? 'Actualizar alineaciones guardadas' : 'Guardar alineaciones'}</button><button class="btn primary" data-sc="start" ${probs.length ? 'disabled' : ''}>Empezar el juego</button></div>`;
  }

  // ---------- Consola de anotación ----------
  const PA_GROUPS = [
    ['Outs', ['GO', 'FO', 'LO', 'PF', 'DP', 'TP', 'DPR', 'TPR']],
    ['Hits', ['1B', '2B', '3B', 'HR']],
    ['Se embasa', ['E', 'FC', 'INT']],
    ['Sacrificios', ['SH', 'SHFC', 'SHE', 'SF', 'SFE']],
    ['Base por bolas', ['BB', 'IBB', 'HBP']],
    ['Ponches', ['K', 'KC', 'KWP', 'KPB', 'KE', 'KFC']],
  ];
  const SHORT = { GO: 'Rolling', FO: 'Fly', LO: 'Línea', PF: 'Foul fly', DP: 'Doble play', TP: 'Triple play', DPR: 'DP, se embasa', TPR: 'TP, se embasa', '1B': 'Hit', '2B': 'Doble', '3B': 'Triple', HR: 'Jonrón', E: 'Error', FC: 'Jugada de selección', INT: 'Interferencia', SH: 'Toque de sacrificio', SHFC: 'Toque, se embasa', SHE: 'Toque y error', SF: 'Fly de sacrificio', SFE: 'Fly de sac. y error', BB: 'Base por bolas', IBB: 'BB intencional', HBP: 'Golpeado', K: 'K tirándole', KC: 'K cantado', KWP: 'K y wild pitch', KPB: 'K y passed ball', KE: 'K y error', KFC: 'K y selección' };
  const NEED_SEQ = ['GO', 'FO', 'LO', 'PF', 'DP', 'TP', 'DPR', 'TPR', 'SF'];
  const OPT_SEQ = ['FC', 'SH', 'SHFC', 'KFC'];
  const NEED_ERR = ['E', 'KE', 'SHE', 'SFE'];
  const FLY = { FO: 'F', PF: 'F', SF: 'F', SFE: 'F', LO: 'L' };
  // Tercer strike no atrapado (Reglas 5.05 a 2 y 5.09 a 2): el bateador puede correr a 1B si está desocupada o hay dos outs
  const isK = code => code === 'K' || code === 'KC';
  const canRunOnK = st => !st.bases[0] || st.outs === 2;
  const seqWanted = d => (d.mode === 'rn' ? !!RN_SEQ[d.rnKind] : (NEED_SEQ.includes(d.code) || OPT_SEQ.includes(d.code) || (d.drop3 && isK(d.code))));
  const RN_KINDS = [['SB', 'Base robada', 'runner'], ['CS', 'Out robando', 'runner'], ['PO', 'Pisicorre', 'runner'], ['WP', 'Wild pitch', 'all'], ['PB', 'Passed ball', 'all'], ['BK', 'Balk', 'all'], ['DI', 'Indiferencia', 'runner'], ['E', 'Avanza por error', 'runner'], ['OUT', 'Out en jugada', 'runner']];
  const RN_SEQ = { CS: 1, PO: 1, OUT: 1 };

  function newDraft() { return { mode: 'pa', code: null, dir: null, seq: [], ef: [], padMode: 'seq', mv: null, rbi: null, rbiTouched: false, showResults: false, rnKind: null, rnRunner: null }; }
  const draftOf = gid => sc.draft[gid] || (sc.draft[gid] = newDraft());

  // Estado "de trabajo": el actual o, si se está corrigiendo, el anterior a la jugada que se corrige
  function workState(g) {
    const ed = sc.edit[g.id];
    if (ed != null) return E.replay({ ...g, events: g.events.slice(0, ed), status: 'live' }, S.names, catOf(g));
    return st0(g);
  }
  function fsString(d) {
    if (!d.seq.length) return d.code && FLY[d.code] ? '' : '';
    return (FLY[d.code] || '') + d.seq.join('-');
  }
  function buildEvent(g, st, d) {
    if (d.mode === 'rn') return { t: 'rn', k: d.rnKind, mv: d.mv || [], fs: d.seq.length ? d.seq.join('-') : undefined, ef: d.ef.length ? d.ef.slice() : undefined };
    const ev = { t: 'pa', r: d.code, bat: st.batter, mv: d.mv || [] };
    if (d.drop3 && isK(d.code)) ev.d3 = true; // tercer strike no atrapado
    const fs = fsString(d); if (fs) ev.fs = fs;
    if (d.ef.length) ev.ef = d.ef.slice();
    if (d.dir) ev.dir = d.dir;
    if (d.rbiTouched && d.rbi != null) ev.rbi = d.rbi;
    return ev;
  }
  // Vista previa: aplica la jugada a una copia del juego y devuelve el texto, las impulsadas y los problemas
  function preview(g, st, d) {
    const ev = buildEvent(g, st, d);
    const ed = sc.edit[g.id];
    const base = ed != null ? g.events.slice(0, ed) : g.events;
    const g2 = { ...g, events: base.concat([ev]), status: 'live' };
    const st2 = E.replay(g2, S.names, catOf(g));
    const last = st2.log.filter(l => l.ev === base.length && !l.sum).pop();
    const issues = E.checkGame(g2, S.names, catOf(g)).filter(x => x.i === base.length).map(x => x.text);
    (ev.mv || []).forEach(m => { if (m.f > 0 && m.to > 0 && m.to < m.f) issues.push(S.names(m.p) + ' no puede retroceder.'); });
    let rbi = 0; if (ev.t === 'pa') rbi = (st2.bat[ev.bat] ? st2.bat[ev.bat].RBI : 0) - (st.bat[ev.bat] ? st.bat[ev.bat].RBI : 0);
    return { ev, text: last ? last.text : '', rbi, issues };
  }
  function readyProblem(d) {
    if (d.mode === 'rn') { if (!d.rnKind) return 'Escoge la jugada.'; if (RN_SEQ[d.rnKind] && !d.seq.length) return 'Indica la vía de la defensa (por ejemplo 2-6).'; if (d.rnKind === 'E' && !d.ef.length) return 'Indica quién cometió el error.'; return null; }
    if (!d.code) return 'Escoge el resultado del turno.';
    if (E.RESULTS[d.code].g === 'hit' && !d.dir) return 'Indica por dónde fue el batazo.';
    if (NEED_SEQ.includes(d.code) && !d.seq.length) return 'Indica la vía de la defensa (por ejemplo 6-3 o F8).';
    if (NEED_ERR.includes(d.code) && !d.ef.length) return 'Indica quién cometió el error.';
    return null;
  }

  function viewScore() {
    if (!sc.user) return needLogin();
    const r = U().route(); const g = S.game(r.id);
    if (!allowed(g.champ, g.cat)) return `<section class="card empty"><h3>Este juego no es de tus campeonatos</h3><p>Solo puedes anotar los campeonatos y categorías que tienes asignados.</p><a class="btn" href="#/anotador">Mis juegos</a></section>`;
    if (g.pending) S.takeControl(g.id);
    if (r.sub === 'preparar' || g.status === 'scheduled') return viewSetup(g);
    if (r.sub === 'cerrar' && g.status === 'live') return viewClose(g);
    if (g.status === 'final') return viewFinal(g);
    return viewConsole(g);
  }

  function situBar(g, st) {
    const A = S.team(g.away), H = S.team(g.home);
    return `<div class="situ-bar"><div class="sb-score"><span>${esc(A.abbr)}</span><b>${st.score.away}</b><span class="dash">–</span><b>${st.score.home}</b><span>${esc(H.abbr)}</span></div>
      <div class="sb-meta"><span class="sb-inn">${st.half === 0 ? '▲' : '▼'}${st.inning}</span>${U().outsDots(st.outs)}<span class="sb-count">${st.balls}-${st.strikes}</span>${U().miniBases(st)}</div></div>`;
  }

  function viewConsole(g) {
    const cat = catOf(g), st = st0(g);
    const ed = sc.edit[g.id];
    const wst = workState(g);
    const d = draftOf(g.id);
    const A = S.team(g.away), H = S.team(g.home);
    const tab = sc.tab[g.id] || 'jugadas';
    const over = ed == null ? E.gameOver(st, cat) : null;
    const issues = E.checkGame(g, S.names, cat);
    const pr = E.proof(st);
    const offB = st.bases.filter(Boolean).length;
    const proofOk = ['away', 'home'].every(t => pr[t].left === pr[t].right + (t === st.offense ? offB : 0));
    const wide = window.innerWidth >= 900;
    let h = `${S.online && S.syncInfo().error ? `<div class="notice-bar"><span>${esc(S.syncInfo().error)}</span><button class="btn sm" data-sc="clearerr">Entendido</button></div>` : ''}<div class="sc-top"><a class="link" href="#/anotador">← Mis juegos</a>${syncChip()}<span class="muted">Juego N° ${g.num} · ${esc(A.name)} vs ${esc(H.name)}</span><span class="row" style="gap:14px"><a class="link" href="#/transmision/${esc(g.id)}" target="_blank" rel="noopener">Transmisión ↗</a><a class="link" href="#/j/${esc(g.id)}" target="_blank" rel="noopener">Ver página pública ↗</a></span></div>`;
    h += situBar(g, st);
    if (over) h += `<div class="notice-bar"><span><b>${over === 'mercy' ? 'Nocaut.' : over === 'walkoff' ? 'Dejado en el terreno.' : 'Juego terminado.'}</b> Según las reglas de la categoría, el juego terminó.</span><a class="btn sm primary" href="#/anotar/${esc(g.id)}/cerrar">Cerrar el juego</a></div>`;
    h += `<div class="console">
      <section class="card sc-situ stack">
        <details class="sc-field" ${wide ? 'open' : ''}><summary>Campo y defensa</summary>${U().fieldSVG(g, st)}</details>
        ${duel(g, st)}
      </section>
      <section class="card sc-input stack">${ed != null ? correctionBanner(g, ed) : ''}${turnPanel(g, wst, d)}</section>
    </div>`;
    h += `<div class="${issues.length || !proofOk ? 'proof bad' : 'proof'}">${issues.length || !proofOk ? '!' : '✓'} <span>${issues.length ? 'Hay jugadas por revisar:<br>' + issues.slice(0, 5).map(x => `${esc(x.text)} <button class="linkbtn" data-sc="fix" data-i="${x.i}">Corregir</button>`).join('<br>') : proofOk ? `Todo cuadra: las apariciones de cada equipo coinciden con carreras, quedados en base, corredores en base y outs (Regla 9.03 c).` : 'Las apariciones no cuadran con carreras, quedados en base y outs. Revisa las últimas jugadas.'}</span></div>`;
    h += `<div class="row sc-actions"><button class="btn sm" data-sc="undo" ${g.events.length > 1 && ed == null ? '' : 'disabled'}>↶ Deshacer la última</button><a class="btn sm" href="#/anotar/${esc(g.id)}/cerrar">Cerrar el juego</a></div>`;
    h += `<nav class="tabs" aria-label="Más opciones">${[['jugadas', 'Jugadas'], ['cambios', 'Cambios'], ['box', 'Box score'], ['registro', 'Registro']].map(([k, l]) => `<button data-sc="tab" data-v="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</nav>`;
    if (tab === 'jugadas') h += playsList(g, st);
    else if (tab === 'cambios') h += changesPanel(g, st);
    else if (tab === 'box') h += U().boxScore(g, st, cat);
    else h += auditList(g);
    return h;
  }
  function duel(g, st) {
    const p = st.curPitcher, b = st.batter;
    const px = p && st.pit[p];
    const bx = b && st.bat[b];
    const cat = catOf(g);
    const lim = cat.pitchLimit;
    const np = px ? px.NP : 0;
    return `<div class="pcard"><span class="lab">Lanza</span><span class="who">${p ? esc(S.names(p)) : '—'} <span class="muted" style="font-weight:500;font-size:13px">#${p ? S.player(p).num : ''}</span></span><span class="line">${px ? `${E.fmtIP(px.OUTS)} IP · ${px.H} HP · ${px.R} CP · ${px.SO} SO · ${px.BB} BB` : 'Aún no lanza'}</span></div>
      <div class="np ${lim && np >= lim ? 'over' : lim && np >= lim * 0.85 ? 'near' : ''}"><span>Lanzamientos</span><b>${np}</b><span class="muted">${px ? px.STR : 0} strikes${lim ? ` · límite ${lim}` : ''}</span></div>
      <div class="pcard"><span class="lab red">Al bate</span><span class="who">${b ? esc(S.names(b)) : '—'} <span class="muted" style="font-weight:500;font-size:13px">#${b ? S.player(b).num : ''} · ${b ? 'batea ' + U().HANDS[S.player(b).bats].toLowerCase() : ''}</span></span><span class="line">${bx && bx.PA ? `Hoy ${bx.H}-${bx.AB}${bx.RBI ? ', ' + bx.RBI + ' CI' : ''}${bx.BB ? ', ' + bx.BB + ' BB' : ''}` : 'Primer turno'}</span></div>
      <div class="next-up"><div><span class="muted">En espera</span><b>${st.onDeck ? esc(S.names(st.onDeck)) : '—'}</b></div><div><span class="muted">Siguiente</span><b>${st.inHole ? esc(S.names(st.inHole)) : '—'}</b></div></div>`;
  }
  function correctionBanner(g, i) {
    const ev = g.events[i];
    return `<div class="notice-bar"><span><b>Corrigiendo una jugada anterior.</b> El campo y la cuenta muestran la situación de ese momento.</span><span class="row"><button class="btn sm" data-sc="delev" data-i="${i}">Eliminar jugada</button><button class="btn sm" data-sc="canceledit">Cancelar</button></span></div>`;
  }

  // Panel principal del turno
  function turnPanel(g, st, d) {
    const ed = sc.edit[g.id];
    const evAt = ed != null ? g.events[ed] : null;
    const correctingSimple = evAt && (evAt.t === 'sub' || evAt.t === 'tie' || evAt.t === 'note' || evAt.t === 'p');
    if (correctingSimple) return `<p class="muted">Esta entrada (${evAt.t === 'sub' ? 'un cambio' : evAt.t === 'tie' ? 'los corredores de extra innings' : evAt.t === 'p' ? 'un lanzamiento' : 'un comentario'}) solo se puede eliminar.</p>`;
    let h = '';
    if (ed == null) {
      h += `<div class="turn-head"><div><div class="eyebrow">Turno de</div><b class="turn-batter">${st.batter ? esc(S.names(st.batter)) : '—'}</b></div><div class="count-big"><span class="b">B <b>${st.balls}</b></span><span class="s">S <b>${st.strikes}</b></span><span class="o">O <b>${st.outs}</b></span></div></div>`;
      const busy = d.code || d.mode === 'rn';
      if (!busy) h += `<div class="pitch-pad">${[['B', 'Bola', 'ball'], ['S', 'Strike tirándole', 'strike'], ['C', 'Strike cantado', 'strike'], ['F', 'Foul', 'foul'], ['X', 'En juego', 'inplay'], ['H', 'Golpeado', 'hbp']].map(([k, l, c]) => `<button class="pp ${c}" data-sc="pitch" data-k="${k}">${l}</button>`).join('')}</div>`;
      h += `<div class="pitches">${st.seq.length ? st.seq.map(k => `<span class="pitch ${k}">${E.PITCH[k]}</span>`).join('') : '<span class="muted" style="font-size:13px">Sin lanzamientos en este turno.</span>'}</div>`;
      const last = g.events[g.events.length - 1];
      if (!busy) h += `<div class="row"><button class="btn sm" data-sc="undopitch" ${last && last.t === 'p' ? '' : 'disabled'}>Corregir lanzamiento</button>${!d.showResults ? '<button class="btn sm" data-sc="results">Escoger resultado sin lanzamientos</button>' : ''}</div>`;
      if (st.bases.some(Boolean) && !d.code) h += `<div class="stack" style="gap:6px"><div class="eyebrow">Jugada de corredores</div><div class="chips">${RN_KINDS.map(([k, l]) => `<button data-sc="rnkind" data-v="${k}" aria-pressed="${d.mode === 'rn' && d.rnKind === k}">${l}</button>`).join('')}</div></div>`;
    }
    if (d.mode === 'pa' && (d.showResults || d.code)) h += resultSection(g, st, d);
    if (d.mode === 'rn' && d.rnKind) h += runnerSection(g, st, d);
    return h;
  }

  function resultSection(g, st, d) {
    let h = '';
    if (!d.code) {
      h += `<div class="stack"><div class="row" style="justify-content:space-between"><div class="eyebrow">Resultado del turno</div><button class="linkbtn" data-sc="cancel">Cancelar</button></div>${PA_GROUPS.map(([name, codes]) => `<div class="res-group"><h5>${name}</h5><div class="res-btns">${codes.map(c => `<button data-sc="code" data-v="${c}">${SHORT[c]}</button>`).join('')}</div></div>`).join('')}</div>`;
      return h;
    }
    const R0 = E.RESULTS[d.code];
    h += `<div class="res-chosen"><div><div class="eyebrow">Resultado</div><b>${esc(R0.l)}</b></div><button class="btn sm" data-sc="changecode">Cambiar</button></div>`;
    if (R0.g === 'k') h += `<div class="chips">${['K', 'KC', 'KWP', 'KPB', 'KE', 'KFC'].map(c => `<button data-sc="code" data-v="${c}" aria-pressed="${d.code === c}">${SHORT[c]}</button>`).join('')}</div>`;
    if (d.code === 'BB' || d.code === 'IBB') h += `<div class="chips">${['BB', 'IBB'].map(c => `<button data-sc="code" data-v="${c}" aria-pressed="${d.code === c}">${SHORT[c]}</button>`).join('')}</div>`;
    if (R0.g === 'hit') h += `<div class="stack" style="gap:6px"><div class="eyebrow">¿Por dónde?</div><div class="chips big">${[['LF', 'Left field'], ['CF', 'Center field'], ['RF', 'Right field'], ['IF', 'Dentro del cuadro']].map(([k, l]) => `<button data-sc="dir" data-v="${k}" aria-pressed="${d.dir === k}">${l}</button>`).join('')}</div></div>`;
    if (isK(d.code) && canRunOnK(st)) h += `<div class="stack" style="gap:6px"><div class="chips"><button data-sc="drop3" aria-pressed="${!!d.drop3}">Tercer strike no atrapado: corrió a 1B</button></div>${d.drop3 ? '<p class="legend" style="margin:0">Marca cómo lo sacaron out: <b>2-3</b> si el catcher tiró a primera, <b>2</b> si el catcher lo tocó. El ponche es igual para el lanzador. Si llegó a primera, escoge arriba «Ponche y se embasa…».</p>' : ''}</div>`;
    const wantsSeq = seqWanted(d);
    const wantsErr = NEED_ERR.includes(d.code);
    if (wantsSeq || wantsErr || d.padMode === 'err') h += fieldPad(g, st, d, wantsSeq, wantsErr);
    else h += `<button class="linkbtn" data-sc="padmode" data-v="err">+ Hubo un error en la jugada</button>`;
    h += confirmSection(g, st, d);
    return h;
  }
  function runnerSection(g, st, d) {
    const kind = RN_KINDS.find(x => x[0] === d.rnKind);
    let h = `<div class="res-chosen"><div><div class="eyebrow">Jugada de corredores</div><b>${esc(kind[1])}</b></div><button class="btn sm" data-sc="cancel">Cancelar</button></div>`;
    if (kind[2] === 'runner') h += `<div class="stack" style="gap:6px"><div class="eyebrow">¿Qué corredor?</div><div class="chips big">${[3, 2, 1].filter(b => st.bases[b - 1]).map(b => `<button data-sc="rnrunner" data-v="${b}" aria-pressed="${d.rnRunner === b}">${esc(S.lastName(st.bases[b - 1].p))} (${BASE[b]})</button>`).join('')}</div></div>`;
    if (!d.mv) return h;
    if (RN_SEQ[d.rnKind] || d.rnKind === 'E' || d.padMode === 'err') h += fieldPad(g, st, d, !!RN_SEQ[d.rnKind], d.rnKind === 'E');
    h += confirmSection(g, st, d);
    return h;
  }
  function fieldPad(g, st, d, wantsSeq, wantsErr) {
    const map = st.defMap[st.defense];
    const mode = wantsSeq ? (d.padMode === 'err' ? 'err' : 'seq') : 'err';
    // Botones encima de su posición en el campo (mismas coordenadas que el campo de la izquierda)
    const XY = { 1: [180, 226], 2: [180, 302], 3: [282, 194], 4: [228, 136], 5: [78, 194], 6: [132, 136], 7: [62, 80], 8: [180, 42], 9: [298, 80] };
    const order = n => d.seq.map((x, i) => (x === n ? i + 1 : 0)).filter(Boolean);
    const cell = n => { const p = map[n], o = order(n), er = d.ef.includes(n); const [x, y] = XY[n];
      return `<button class="fp${o.length ? ' sel' : ''}${er ? ' err' : ''}" data-sc="pad" data-v="${n}" style="left:${(x / 360 * 100).toFixed(2)}%;top:${(y / 330 * 100).toFixed(2)}%" aria-label="${n} ${E.POS[n]}${p ? ' ' + esc(S.lastName(p)) : ''}">${o.length ? `<i>${o.join('·')}</i>` : ''}<b>${n}</b><span>${E.POS[n]}</span><small>${p ? esc(S.lastName(p).split(' ')[0]) : ''}</small></button>`; };
    const seqTxt = d.seq.length ? (d.mode === 'pa' ? fsString(d) : d.seq.join('-')) : '—';
    return `<div class="stack" style="gap:8px">
      <div class="row" style="justify-content:space-between"><div class="eyebrow">${mode === 'seq' ? 'Vía de la defensa' : 'Error de'}</div>${wantsSeq ? `<div class="seg"><button data-sc="padmode" data-v="seq" aria-pressed="${mode === 'seq'}">Vía</button><button data-sc="padmode" data-v="err" aria-pressed="${mode === 'err'}">Error</button></div>` : ''}</div>
      <div class="pad-out"><span>Vía: <b>${esc(seqTxt)}</b></span><span>Error: <b>${d.ef.length ? d.ef.map(n => E.POS[n]).join(', ') : '—'}</b></span><button class="btn sm" data-sc="padback">⌫</button></div>
      <div class="field-pad"><svg class="field fpad-bg" viewBox="0 0 360 330" aria-hidden="true">
        <path class="grass" d="M180 312 L14 146 A 236 236 0 0 1 346 146 Z"/>
        <path class="dirt" d="M180 296 L98 214 Q180 108 262 214 Z"/>
        <path class="grass2" d="M180 262 L226 216 L180 170 L134 216 Z"/>
        <path class="chalk" d="M180 272 L20 112 M180 272 L340 112"/>
        <circle class="dirt" cx="180" cy="216" r="10"/>
        <rect class="bag" x="226" y="210" width="11" height="11" transform="rotate(45 231.5 215.5)"/>
        <rect class="bag" x="174.5" y="164" width="11" height="11" transform="rotate(45 180 169.5)"/>
        <rect class="bag" x="123" y="210" width="11" height="11" transform="rotate(45 128.5 215.5)"/>
        <path class="bag" d="M174 268 h12 v5 l-6 6 l-6 -6 z"/></svg>${[7, 8, 9, 6, 4, 5, 1, 3, 2].map(cell).join('')}</div>
      <p class="legend" style="margin:0">${mode === 'seq' && isK(d.code) ? 'Tercer strike no atrapado: toca 2 y luego 3 si el catcher tiró a primera, o solo 2 si lo tocó.' : mode === 'seq' ? (FLY[d.code] ? 'Toca quién atrapó el batazo (se anota F o L automáticamente) y, si hubo tiro, a quién se lo tiró.' : 'Toca en orden quién fildeó y a quién tiró. Ej.: SS y 1B = 6-3.') : 'Toca quién cometió el error.'}</p></div>`;
  }
  function confirmSection(g, st, d) {
    const mv = d.mv || [];
    const pv = preview(g, st, d);
    if (!d.rbiTouched && d.mode === 'pa') d.rbi = pv.rbi;
    const prob = readyProblem(d) || (pv.issues.length ? pv.issues[0] : null);
    const row = (m, i) => {
      const opts = [[0, 'Out']];
      if (m.f === 0) opts.push([1, '1B'], [2, '2B'], [3, '3B'], [4, 'Anota']);
      else { for (let b = m.f; b <= 3; b++) opts.push([b, b === m.f ? 'Se queda' : BASE[b]]); opts.push([4, 'Anota']); }
      return `<div class="mvrow"><div class="mv-who"><b>${esc(S.names(m.p))}</b><span class="muted">${m.f === 0 ? 'bateador' : 'estaba en ' + BASE[m.f]}</span></div>
        <div class="chips">${opts.map(([to, l]) => `<button data-sc="mv" data-i="${i}" data-to="${to}" class="${to === 0 ? 'out' : to === 4 ? 'run' : ''}" aria-pressed="${m.to === to}">${l}</button>`).join('')}</div>
        <div class="chips small">${m.f > 0 || m.to > 1 ? `<button data-sc="mvflag" data-i="${i}" data-f="e" aria-pressed="${!!m.e}">${m.to === 4 ? 'Anotó por error' : 'Avanzó por error'}</button>` : ''}${m.f > 0 ? `<button data-sc="mvflag" data-i="${i}" data-f="pc" aria-pressed="${!!m.pc}">Pisa y corre</button>` : ''}</div></div>`;
    };
    const order = mv.map((m, i) => ({ m, i })).sort((a, b) => (b.m.f || 9) - (a.m.f || 9) || 0);
    const batRow = order.filter(x => x.m.f === 0), runRows = order.filter(x => x.m.f > 0).sort((a, b) => b.m.f - a.m.f);
    let h = `<div class="stack" style="gap:6px"><div class="eyebrow">Corredores</div>${runRows.concat(batRow).map(x => row(x.m, x.i)).join('') || '<p class="muted" style="margin:0">Sin corredores en base.</p>'}${mv.some(m => m.f > 0 || m.to > 1) ? '<p class="legend" style="margin:0"><b>Avanzó por error</b>: tomó esa base gracias a un error (se narra «por error»). <b>Anotó por error</b>: la carrera entró por el error, así que no es limpia ni impulsada (Reglas 9.04 y 9.16). <b>Pisa y corre</b>: avanzó después de que atraparon el fly.</p>' : ''}</div>`;
    if (d.mode === 'pa') h += `<div class="row" style="justify-content:space-between"><b>Carreras impulsadas</b><span class="stepper"><button data-sc="rbi" data-v="-1" aria-label="Menos">−</button><output>${d.rbi || 0}</output><button data-sc="rbi" data-v="1" aria-label="Más">+</button></span></div>`;
    h += `<div class="preview"><span class="eyebrow">Así se verá</span><span>${esc(pv.text || '…')}</span></div>`;
    if (prob) h += `<p class="err">${esc(prob)}</p>`;
    h += `<div class="row" style="justify-content:flex-end"><button class="btn" data-sc="cancel">Cancelar</button><button class="btn primary big" data-sc="commit" ${prob ? 'disabled' : ''}>${sc.edit[g.id] != null ? 'Guardar corrección' : 'Anotar jugada'}</button></div>`;
    return h;
  }

  // Lista de jugadas con botón para corregir
  function playsList(g, st) {
    const items = st.log.filter(l => !l.sum);
    if (!items.length) return `<div class="card empty"><p>Todavía no hay jugadas.</p></div>`;
    const byInn = new Map(); items.forEach(l => { const k = l.inning + ':' + l.half; if (!byInn.has(k)) byInn.set(k, []); byInn.get(k).push(l); });
    const keys = [...byInn.keys()].reverse();
    return `<div class="stack">${keys.map(k => { const [inn, half] = k.split(':').map(Number); const T = S.team(half === 0 ? g.away : g.home);
      return `<div class="card" style="padding:10px 14px"><h5 class="pl-h">${half === 0 ? 'Alto' : 'Bajo'} del ${inn}° · ${esc(T.name)}</h5><ul class="pbp-list">${byInn.get(k).slice().reverse().map(l => `<li class="${l.info ? 'info' : ''}"><span>${esc(l.text)}</span><span class="row" style="gap:6px;flex-wrap:nowrap"><span class="runs">${l.runs ? '+' + l.runs : ''}</span>${l.ev != null ? `<button class="linkbtn" data-sc="fix" data-i="${l.ev}">Corregir</button>` : ''}</span></li>`).join('')}</ul></div>`; }).join('')}</div>`;
  }
  function auditList(g) {
    const a = (g.audit || []).slice().reverse();
    if (!a.length) return `<div class="card empty"><p>Todavía no hay cambios registrados en este juego.</p></div>`;
    return `<div class="tbl"><table class="data"><thead><tr><th class="l">Hora</th><th class="l">Anotador</th><th class="l">Qué hizo</th></tr></thead><tbody>${a.map(x => { const d = new Date(x.at); return `<tr><td class="l">${d.toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}</td><td class="l">${esc(x.user)}</td><td class="l" style="white-space:normal">${esc(x.text)}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  function changesPanel(g, st) {
    const off = st.offense, def = st.defense;
    const OT = S.team(g[off]), DT = S.team(g[def]);
    const inGame = side => new Set(st.lineup[side].map(x => x.p).concat(st.pitchersUsed[side]).concat(Object.keys(st.subsOf)));
    const benchOpts = side => S.team(g[side]).players.filter(p => !inGame(side).has(p) && S.player(p) && !S.player(p).inactive).map(p => S.player(p)).map(p => `<option value="${esc(p.id)}">#${p.num} ${esc(p.name)} (${esc(p.pos)})</option>`).join('');
    const pitOpts = S.team(g[def]).players.filter(p => p !== st.curPitcher && !st.pitchersUsed[def].includes(p) && S.player(p) && !S.player(p).inactive).map(p => S.player(p)).sort((a, b) => (b.pos === 'P') - (a.pos === 'P')).map(p => `<option value="${esc(p.id)}">#${p.num} ${esc(p.name)} (${esc(p.pos)})</option>`).join('');
    const slotOpts = side => st.lineup[side].map((x, i) => `<option value="${i}" ${side === off && i === st.slot[off] % st.lineup[off].length ? 'selected' : ''}>${i + 1}. ${esc(S.names(x.p))} (${esc(x.pos)})</option>`).join('');
    const runOpts = [1, 2, 3].filter(b => st.bases[b - 1]).map(b => `<option value="${b}">${BASE[b]}: ${esc(S.names(st.bases[b - 1].p))}</option>`).join('');
    return `<div class="grid changes-grid">
      <section class="card stack"><h4 class="ch-h">Cambio de lanzador · ${esc(DT.abbr)}</h4><div class="field-row"><label for="chPit">Entra a lanzar</label><select class="input" id="chPit">${pitOpts}</select></div><button class="btn navy" data-sc="subpit">Hacer el cambio</button></section>
      <section class="card stack"><h4 class="ch-h">Bateador emergente · ${esc(OT.abbr)}</h4><div class="field-row"><label for="chBatSlot">En el turno de</label><select class="input" id="chBatSlot">${slotOpts(off)}</select></div><div class="field-row"><label for="chBat">Entra</label><select class="input" id="chBat">${benchOpts(off) || '<option value="">No quedan peloteros en la banca</option>'}</select></div><button class="btn navy" data-sc="subbat">Hacer el cambio</button></section>
      <section class="card stack"><h4 class="ch-h">Corredor emergente · ${esc(OT.abbr)}</h4>${runOpts ? `<div class="field-row"><label for="chRunBase">Corre por</label><select class="input" id="chRunBase">${runOpts}</select></div><div class="field-row"><label for="chRun">Entra</label><select class="input" id="chRun">${benchOpts(off)}</select></div><button class="btn navy" data-sc="subrun">Hacer el cambio</button>` : '<p class="muted" style="margin:0">No hay corredores en base.</p>'}</section>
      <section class="card stack"><h4 class="ch-h">Cambio defensivo</h4><div class="field-row"><label for="chDefTeam">Equipo</label><select class="input" id="chDefTeam" data-sc-change="defteam"><option value="${def}">${esc(DT.name)} (a la defensa)</option><option value="${off}">${esc(OT.name)}</option></select></div>
        <div class="field-row"><label for="chDefSlot">Turno</label><select class="input" id="chDefSlot">${slotOpts(def)}</select></div>
        <div class="field-row"><label for="chDefPos">Nueva posición</label><select class="input" id="chDefPos">${POS_LIST.filter(p => p !== 'P' && p !== 'BA' && p !== 'DH').map(p => `<option>${p}</option>`).join('')}</select></div>
        <div class="field-row"><label for="chDefP">Pelotero</label><select class="input" id="chDefP"><option value="">El mismo (solo cambia de posición)</option>${benchOpts(def)}</select></div><button class="btn navy" data-sc="subdef">Hacer el cambio</button></section>
      <section class="card stack"><h4 class="ch-h">Pelotero nuevo en el roster</h4><p class="legend" style="margin:0">Para un relevista o emergente que no estaba en el roster.</p>
        <div class="field-row"><label for="npTeam">Equipo</label><select class="input" id="npTeam"><option value="${esc(g[def])}">${esc(DT.name)}</option><option value="${esc(g[off])}">${esc(OT.name)}</option></select></div>
        <div class="np-grid"><div class="field-row"><label for="npNum">Número</label><input class="input" id="npNum" inputmode="numeric" maxlength="3"></div><div class="field-row"><label for="npName">Nombre</label><input class="input" id="npName" maxlength="60"></div></div>
        <div class="np-grid3"><div class="field-row"><label for="npPos">Posición</label><select class="input" id="npPos">${['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'UT'].map(p => `<option>${p}</option>`).join('')}</select></div><div class="field-row"><label for="npBats">Batea</label><select class="input" id="npBats"><option value="D">Derecho</option><option value="Z">Zurdo</option><option value="A">Ambas</option></select></div><div class="field-row"><label for="npThrows">Lanza</label><select class="input" id="npThrows"><option value="D">Derecho</option><option value="Z">Zurdo</option></select></div></div>
        <button class="btn navy" data-sc="newplayer">Agregar al roster</button></section>
    </div><p class="legend">Regla 5.10: un pelotero que sale del juego no puede volver a entrar, por eso aquí solo aparecen los que no han jugado.</p>`;
  }

  // ---------- Cerrar el juego ----------
  function genNews(g, st) { return E.chronicle(st, S.team(g.away).name, S.team(g.home).name, S.names, catOf(g)); }
  function closeState(g) {
    if (sc.close[g.id]) return sc.close[g.id];
    const stF = E.replay({ ...g, status: 'final', decOverride: null }, S.names, catOf(g));
    const start = (g.meta && g.meta.start) || g.time;
    sc.close[g.id] = { W: stF.decisions.W || '', L: stF.decisions.L || '', S: stF.decisions.S || '', end: nowHM(), news: genNews(g, stF), auto: stF.decisions, start };
    return sc.close[g.id];
  }
  function duration(a, b) { if (!a || !b) return ''; const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number); let m = (h2 * 60 + m2) - (h1 * 60 + m1); if (m < 0) m += 1440; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }
  function viewClose(g) {
    const cat = catOf(g), cs = closeState(g);
    const stF = E.replay({ ...g, status: 'final' }, S.names, cat);
    const issues = E.checkGame(g, S.names, cat), pr = E.proof(stF);
    const over = E.gameOver(stF, cat);
    const win = stF.score.away > stF.score.home ? 'away' : stF.score.home > stF.score.away ? 'home' : null;
    const lose = win ? (win === 'away' ? 'home' : 'away') : null;
    const opts = (side, sel, none) => (none ? `<option value="">Ninguno</option>` : '') + (side ? stF.pitchersUsed[side] : []).map(p => `<option value="${esc(p)}" ${p === sel ? 'selected' : ''}>${esc(S.names(p))}</option>`).join('');
    let h = `${scHeader('Cerrar el juego ' + g.num, '')}<a class="link" href="#/anotar/${esc(g.id)}">← Volver a la anotación</a>
      <section class="board">${U().lineScore(g, stF, cat)}</section>`;
    if (!over) h += `<div class="proof bad">! <span>Según las reglas de la categoría el juego todavía no ha terminado. Puedes cerrarlo igual si fue suspendido o acortado por el árbitro.</span></div>`;
    h += `<div class="${issues.length || !(pr.away.ok && pr.home.ok) ? 'proof bad' : 'proof'}">${issues.length || !(pr.away.ok && pr.home.ok) ? '! <span>El box score no cuadra o hay jugadas por revisar. Corrígelas antes de cerrar si puedes.</span>' : '✓ <span>Box score cuadrado según la Regla 9.03(c).</span>'}</div>`;
    if (win) h += `<section class="card stack"><div class="eyebrow">Decisiones (Reglas 9.17 y 9.19)</div><p class="muted" style="margin:0">La Pizarra las calculó según el reglamento. Cámbialas solo si el anotador oficial decidió otra cosa.</p>
      <div class="grid tech-form"><div class="field-row"><label for="clW">Pitcher ganador</label><select class="input" id="clW" data-close="W">${opts(win, cs.W)}</select></div><div class="field-row"><label for="clL">Pitcher perdedor</label><select class="input" id="clL" data-close="L">${opts(lose, cs.L)}</select></div><div class="field-row"><label for="clS">Salvado</label><select class="input" id="clS" data-close="S">${opts(win, cs.S, true)}</select></div></div></section>`;
    h += `<section class="card stack"><div class="eyebrow">Hora y crónica</div><div class="grid tech-form"><div class="field-row"><label for="clEnd">Hora de finalización</label><input class="input" id="clEnd" type="time" data-close="end" value="${esc(cs.end)}"></div><div class="field-row"><label>Duración</label><input class="input" value="${esc(duration(cs.start, cs.end))}" disabled></div></div>
      <div class="field-row"><label for="clNews">Crónica del juego (se publica con el box score)</label><textarea class="input" id="clNews" rows="5" data-close="news">${esc(cs.news)}</textarea></div></section>
      <div class="row" style="justify-content:flex-end"><a class="btn" href="#/anotar/${esc(g.id)}">Seguir anotando</a><button class="btn primary big" data-sc="finish">Finalizar el juego</button></div>`;
    return h;
  }
  function viewFinal(g) {
    const cat = catOf(g), st = st0(g);
    const tab = sc.tab[g.id] || 'box';
    let h = `${scHeader('Juego ' + g.num + ' · Final', esc(S.team(g.away).abbr) + ' vs ' + esc(S.team(g.home).abbr))}<a class="link" href="#/anotador">← Mis juegos</a>
      <section class="board">${U().lineScore(g, st, cat)}</section>
      <div class="row"><a class="btn" href="#/j/${esc(g.id)}" target="_blank" rel="noopener">Ver en la página pública ↗</a><button class="btn" data-sc="reopen">Reabrir para corregir</button></div>
      <section class="card stack"><div class="eyebrow">Crónica</div>${sc.newsEdit ? `<textarea class="input" id="newsEdit" rows="5">${esc(g.news || '')}</textarea><div class="row" style="justify-content:flex-end"><button class="btn" data-sc="newscancel">Cancelar</button><button class="btn primary" data-sc="savenews">Guardar crónica</button></div>` : `<p style="margin:0">${esc(g.news || 'Sin crónica.')}</p><div><button class="btn sm" data-sc="newsedit">Editar crónica</button></div>`}</section>
      <nav class="tabs">${[['box', 'Box score'], ['jugadas', 'Jugadas'], ['registro', 'Registro']].map(([k, l]) => `<button data-sc="tab" data-v="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</nav>`;
    if (tab === 'box') h += U().boxScore(g, st, cat);
    else if (tab === 'jugadas') h += `<div class="stack">${st.log.filter(l => !l.sum).map(l => `<div class="card" style="padding:8px 12px">${esc(l.text)}</div>`).join('')}</div>`;
    else h += auditList(g);
    return h;
  }

  // ---------- Acciones ----------
  function autoTie(g) {
    // Coloca los corredores de extra innings al empezar cada media entrada (Regla 7.01 b y reglas de la categoría)
    const cat = catOf(g);
    const st = E.replay(g, null, cat);
    if (E.gameOver(st, cat)) return g;
    const started = st.log.some(l => l.inning === st.inning && l.half === st.half);
    if (!cat.extra.bases.length || st.inning < cat.extra.from || started || st.bases.some(Boolean)) return g;
    const L = st.lineup[st.offense]; const b = [null, null, null];
    cat.extra.bases.slice().reverse().forEach((base, i) => { const sl = (st.slot[st.offense] - 1 - i + L.length * 3) % L.length; b[base - 1] = L[sl].p; });
    return { ...g, events: g.events.concat([{ t: 'tie', bases: b }]) };
  }
  function commitEvent(g, ev, text) {
    const ed = sc.edit[g.id];
    let ng;
    if (ed != null) { const evs = g.events.slice(); evs[ed] = ev; ng = { ...g, events: evs }; delete sc.edit[g.id]; text = 'Corrigió una jugada: ' + text; }
    else ng = autoTie({ ...g, events: g.events.concat([ev]) });
    // ¿esta jugada terminó el juego según las reglas de la categoría? (9 innings, dejado en el terreno, nocaut)
    const cat = catOf(g);
    const ended = ed == null && !E.gameOver(E.replay(g, null, cat), cat) && E.gameOver(E.replay(ng, null, cat), cat);
    save(ng, ed != null ? text : null); // las jugadas ya quedan en «Jugadas»: el registro guarda solo correcciones y acciones del anotador
    sc.draft[g.id] = newDraft();
    const issues = E.checkGame(ng, S.names, cat);
    if (ended) { // directo a cerrar: ganador, perdedor, salvado, hora final y crónica
      delete sc.close[g.id]; go('#/anotar/' + g.id + '/cerrar');
      toast(issues.length ? 'El juego terminó, pero hay jugadas por revisar.' : 'El juego terminó: confirma las decisiones y la hora final.');
      return;
    }
    rerender();
    if (issues.length) toast('Guardado. Revisa las jugadas marcadas: algo no cuadra.');
  }
  function pitch(g, k) {
    const st = st0(g);
    const d = draftOf(g.id);
    save({ ...g, events: g.events.concat([{ t: 'p', k }]) });
    if (k === 'B' && st.balls === 3) chooseCode(g, 'BB');
    else if ((k === 'S' || k === 'C') && st.strikes === 2) chooseCode(g, k === 'C' ? 'KC' : 'K');
    else if (k === 'H') chooseCode(g, 'HBP');
    else if (k === 'X') { d.showResults = true; }
    rerender();
  }
  function chooseCode(g, code) {
    const d = draftOf(g.id);
    const st = workState(g);
    const keepSeq = d.code && (FLY[d.code] === FLY[code]) && (NEED_SEQ.concat(OPT_SEQ).includes(code) || (d.drop3 && isK(code) && isK(d.code)));
    if (!(isK(code) && isK(d.code))) d.drop3 = false;
    d.code = code; d.mode = 'pa'; d.showResults = true;
    if (!keepSeq) d.seq = [];
    if (!NEED_ERR.includes(code)) d.ef = d.padMode === 'err' ? d.ef : [];
    d.padMode = NEED_SEQ.includes(code) || OPT_SEQ.includes(code) ? 'seq' : NEED_ERR.includes(code) ? 'err' : d.padMode;
    if (E.RESULTS[code].g !== 'hit') d.dir = null;
    d.mv = E.defaultMoves(st, code, st.batter);
    d.rbiTouched = false;
  }
  function chooseRunnerKind(g, k) {
    const d = draftOf(g.id), st = workState(g);
    Object.assign(d, newDraft(), { mode: 'rn', rnKind: k });
    const kind = RN_KINDS.find(x => x[0] === k);
    if (kind[2] === 'all') d.mv = [3, 2, 1].filter(b => st.bases[b - 1]).map(b => ({ p: st.bases[b - 1].p, f: b, to: Math.min(4, b + 1), e: k === 'PB' ? true : undefined }));
    else { const occ = [3, 2, 1].filter(b => st.bases[b - 1]); if (occ.length === 1) chooseRunner(g, occ[0]); }
  }
  function chooseRunner(g, b) {
    const d = draftOf(g.id), st = workState(g);
    d.rnRunner = b;
    const outKind = d.rnKind === 'CS' || d.rnKind === 'PO' || d.rnKind === 'OUT';
    d.mv = [3, 2, 1].filter(x => st.bases[x - 1]).map(x => ({ p: st.bases[x - 1].p, f: x, to: x === b ? (outKind ? 0 : Math.min(4, x + 1)) : x, e: (d.rnKind === 'E' && x === b) ? true : undefined }));
    if (d.rnKind === 'CS') d.seq = [2, b === 1 ? 6 : b === 2 ? 5 : 2].slice(0, b === 3 ? 1 : 2), d.seq = b === 3 ? [2] : d.seq;
    if (d.rnKind === 'PO') d.seq = [1, b === 1 ? 3 : b === 2 ? 6 : 5];
  }
  function startEdit(g, i) {
    const ev = g.events[i]; if (!ev) return;
    sc.edit[g.id] = i;
    const d = newDraft();
    if (ev.t === 'pa') {
      d.mode = 'pa'; d.code = ev.r; d.dir = ev.dir || null; d.showResults = true;
      const fs = ev.fs ? String(ev.fs) : ''; d.seq = E.parseSeq(fs); d.ef = (ev.ef || []).slice(); d.mv = (ev.mv || []).map(m => ({ ...m }));
      if (ev.rbi != null) { d.rbi = ev.rbi; d.rbiTouched = true; }
      d.padMode = NEED_ERR.includes(ev.r) ? 'err' : 'seq';
    } else if (ev.t === 'rn') {
      d.mode = 'rn'; d.rnKind = ev.k; d.mv = (ev.mv || []).map(m => ({ ...m })); d.seq = ev.fs ? E.parseSeq(ev.fs) : []; d.ef = (ev.ef || []).slice();
      const r = d.mv.find(m => m.to !== m.f); d.rnRunner = r ? r.f : null;
    }
    sc.draft[g.id] = d;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function onClick(e) {
    const t = e.target.closest('[data-sc]');
    if (!t) return;
    const r = U().route();
    const act = t.dataset.sc;
    const g = r.id ? S.game(r.id) : null;
    const d = g ? draftOf(g.id) : null;
    switch (act) {
      case 'logout': setSession(null); go('#/acceso'); rerender(); return;
      case 'recheck': t.disabled = true; Promise.resolve(S.refreshMe && S.refreshMe()).then(u => { if (u && (u.role === 'scorer' || u.role === 'admin')) { sc.user = u; go('#/anotador'); } else { toast('Todavía no tienes acceso. Avísale al administrador.'); rerender(); } }); return;
      case 'clearerr': if (S.clearError) S.clearError(); rerender(); return;
      case 'deskcat': sc.deskCat = t.dataset.v; rerender(); return;
      case 'take': S.takeControl(t.dataset.g); go('#/anotar/' + t.dataset.g); return;
      case 'reset': if (!sc.resetArmed) { sc.resetArmed = true; rerender(); setTimeout(() => { sc.resetArmed = false; }, 6000); return; } Promise.resolve(S.resetDemo()).then(() => { location.hash = '#/anotador'; location.reload(); }); return;
      case 'addslot': { const stp = setupState(g); const side = t.dataset.side; const used = new Set(stp.lineups[side].map(x => x.p).concat([stp.pitchers[side]])); const free = S.team(g[side]).players.find(p => !used.has(p)); if (!free) { toast('No quedan peloteros en el roster.'); return; } stp.lineups[side].push({ p: free, pos: S.player(free).pos === 'P' ? 'BA' : S.player(free).pos }); rerender(); return; }
      case 'rmslot': { const stp = setupState(g); stp.lineups[t.dataset.side].pop(); rerender(); return; }
      case 'save-lineups': {
        const stp = setupState(g), m = stp.meta;
        const probs = lineupProblems(g, 'away', stp).concat(lineupProblems(g, 'home', stp));
        if (probs.length) { toast('Corrige los problemas de las alineaciones antes de guardarlas.'); rerender(); return; }
        const ng = { ...g, date: stp.info.date || g.date, time: stp.info.time || g.time, stadium: stp.info.stadium || g.stadium,
          lineups: { away: stp.lineups.away.map(x => ({ ...x })), home: stp.lineups.home.map(x => ({ ...x })) },
          pitchers: { ...stp.pitchers },
          meta: { ...(g.meta || {}), start: m.start, end: null, duration: null, umps: { ppal: m.ppal, b1: m.b1, b2: m.b2, b3: m.b3 }, scorers: { oficial: m.oficial, auxiliar: m.auxiliar } },
          lineupsConfirmed: true, lineupsConfirmedAt: new Date().toISOString() };
        if (!save(ng, 'Guardó las alineaciones sin iniciar el juego.')) return;
        delete sc.setup[g.id];
        toast('Alineaciones guardadas. La importación automática de este juego se detuvo.');
        rerender(); return;
      }
      case 'start': {
        const stp = setupState(g); const m = stp.meta;
        const ng = { ...g, date: stp.info.date || g.date, time: stp.info.time || g.time, stadium: stp.info.stadium || g.stadium, lineups: { away: stp.lineups.away.map(x => ({ ...x })), home: stp.lineups.home.map(x => ({ ...x })) }, pitchers: { ...stp.pitchers }, status: 'live', events: [{ t: 'note', text: 'Inicio del juego: ' + U().fmtTime(m.start) + '.' }],
          meta: { start: m.start, end: null, duration: null, umps: { ppal: m.ppal, b1: m.b1, b2: m.b2, b3: m.b3 }, scorers: { oficial: m.oficial, auxiliar: m.auxiliar } } };
        save(ng, 'Preparó los lineups y empezó el juego.'); delete sc.setup[g.id];
        go('#/anotar/' + g.id); return;
      }
      case 'addroster': {
        const stp = setupState(g), side = t.dataset.side;
        const { players, bad } = parseRoster(stp.paste[side]);
        if (!players.length) { toast('No encontré peloteros en el texto. Escribe uno por línea.'); return; }
        const ids = S.addPlayers(g[side], players); stp.paste[side] = '';
        const cat = catOf(g);
        if (stp.lineups[side].every(x => !x.p)) {
          // Lineup vacío: se arma en el mismo orden en que se pegó (como lo anuncian por TV o radio)
          const hm = HIT(cat);
          const bats = players.map((pl, i) => ({ pl, id: ids[i] })).filter(x => x.pl.pos !== 'P');
          const order = bats.slice(0, hm === 'none' ? 8 : 9).map(x => ({ p: x.id, pos: (x.pl.lpos === 'BA' || x.pl.lpos === 'DH') ? XTRA(cat) : (POS_LIST.includes(x.pl.pos) && x.pl.pos !== 'P' ? x.pl.pos : 'UT') }));
          const sp = players.findIndex(pl => pl.pos === 'P');
          if (sp >= 0) stp.pitchers[side] = ids[sp];
          if (hm !== 'dh' && stp.pitchers[side]) order.push({ p: stp.pitchers[side], pos: 'P' });
          if (order.length >= 9) stp.lineups[side] = order;
          else { const sug = suggestLineup(S.team(g[side]), cat); stp.lineups[side] = sug.lineup; if (!stp.pitchers[side]) stp.pitchers[side] = sug.pitcher; }
        } else {
          // completa los turnos vacíos con el roster nuevo
          const sug = suggestLineup(S.team(g[side]), cat);
          stp.lineups[side] = stp.lineups[side].map(x => (x.p ? x : (sug.lineup.find(y => y.pos === x.pos && !stp.lineups[side].some(z => z.p === y.p)) || x)));
          if (!stp.pitchers[side]) stp.pitchers[side] = sug.pitcher;
        }
        rerender(); toast(players.length + ' peloteros agregados' + (bad.length ? ' · ' + bad.length + ' líneas no se entendieron' : '') + '.'); return;
      }
      case 'saveinfo': { const stp = setupState(g); save({ ...g, date: stp.info.date || g.date, time: stp.info.time || g.time, stadium: stp.info.stadium || g.stadium }, 'Cambió fecha, hora o estadio del juego.'); toast('Datos del juego guardados.'); rerender(); return; }
      case 'newgame-open': sc.newGame = { away: '', home: '', date: S.today, time: '19:00', stadium: '' }; rerender(); return;
      case 'newgame-cancel': sc.newGame = null; rerender(); return;
      case 'newgame-save': {
        const [cid, kid] = sc.deskCat.split('|'); const ng = sc.newGame;
        if (!ng.away || !ng.home || ng.away === ng.home) { toast('Escoge dos equipos distintos.'); return; }
        const id = S.createGame({ champ: cid, cat: kid, away: ng.away, home: ng.home, date: ng.date || S.today, time: ng.time || '19:00', stadium: ng.stadium || '' });
        sc.newGame = null; go('#/anotar/' + id + '/preparar'); return;
      }
      case 'newplayer': {
        const team = document.getElementById('npTeam').value, name = document.getElementById('npName').value.trim();
        if (name.length < 3) { toast('Escribe el nombre del pelotero.'); return; }
        S.addPlayers(team, [{ num: document.getElementById('npNum').value.trim(), name, pos: document.getElementById('npPos').value, bats: document.getElementById('npBats').value, throws: document.getElementById('npThrows').value }]);
        toast(name + ' agregado al roster.'); rerender(); return;
      }
      case 'pitch': pitch(g, t.dataset.k); return;
      case 'undopitch': { const last = g.events[g.events.length - 1]; if (last && last.t === 'p') { save({ ...g, events: g.events.slice(0, -1) }); d.showResults = false; rerender(); } return; }
      case 'results': d.showResults = true; d.mode = 'pa'; rerender(); return;
      case 'code': chooseCode(g, t.dataset.v); rerender(); return;
      case 'changecode': d.code = null; d.showResults = true; rerender(); return;
      case 'dir': d.dir = t.dataset.v; rerender(); return;
      case 'padmode': d.padMode = t.dataset.v; rerender(); return;
      case 'pad': {
        const n = +t.dataset.v;
        const wantsSeq = seqWanted(d);
        const mode = wantsSeq && d.padMode !== 'err' ? 'seq' : 'err';
        if (mode === 'seq') { if (d.seq.length < 5) d.seq.push(n); }
        else { d.ef = d.ef.includes(n) ? d.ef.filter(x => x !== n) : d.ef.concat([n]); if (d.mode === 'pa' && !NEED_ERR.includes(d.code) && d.mv) { /* error adicional: los avances quedan a criterio del anotador */ } }
        rerender(); return;
      }
      case 'drop3': d.drop3 = !d.drop3; d.seq = []; d.padMode = d.drop3 ? 'seq' : d.padMode; rerender(); return;
      case 'padback': { const wantsSeq = seqWanted(d); if (wantsSeq && d.padMode !== 'err') d.seq.pop(); else d.ef.pop(); rerender(); return; }
      case 'mv': { const m = d.mv[+t.dataset.i]; m.to = +t.dataset.to; if (d.mode === 'pa') d.rbiTouched = false; rerender(); return; }
      case 'mvflag': { const m = d.mv[+t.dataset.i]; const f = t.dataset.f; m[f] = !m[f] || undefined; if (d.mode === 'pa') d.rbiTouched = false; rerender(); return; }
      case 'rbi': d.rbi = Math.max(0, Math.min(4, (d.rbi || 0) + +t.dataset.v)); d.rbiTouched = true; rerender(); return;
      case 'cancel': sc.draft[g.id] = newDraft(); if (sc.edit[g.id] != null) delete sc.edit[g.id]; rerender(); return;
      case 'canceledit': delete sc.edit[g.id]; sc.draft[g.id] = newDraft(); rerender(); return;
      case 'rnkind': chooseRunnerKind(g, t.dataset.v); rerender(); return;
      case 'rnrunner': chooseRunner(g, +t.dataset.v); rerender(); return;
      case 'commit': {
        const st = workState(g);
        if (readyProblem(d)) return;
        const pv = preview(g, st, d);
        if (pv.issues.length) { toast(pv.issues[0]); return; }
        commitEvent(g, pv.ev, pv.text || 'Anotó una jugada.');
        return;
      }
      case 'undo': {
        if (g.events.length <= 1) return;
        let evs = g.events.slice(); const popped = evs.pop(); if (popped.t === 'tie' && evs.length > 1) evs.pop();
        save({ ...g, events: evs }, 'Deshizo la última jugada.'); sc.draft[g.id] = newDraft(); rerender(); toast('Se deshizo la última jugada.'); return;
      }
      case 'tab': sc.tab[g.id] = t.dataset.v; rerender(); return;
      case 'fix': startEdit(g, +t.dataset.i); rerender(); return;
      case 'delev': { const i = +t.dataset.i; const evs = g.events.slice(); evs.splice(i, 1); delete sc.edit[g.id]; sc.draft[g.id] = newDraft(); save({ ...g, events: evs }, 'Eliminó una jugada.'); rerender(); toast('Jugada eliminada. Revisa que las siguientes sigan cuadrando.'); return; }
      case 'subpit': { const st = st0(g); const p = document.getElementById('chPit').value; if (!p) return; commitEvent(g, { t: 'sub', k: 'pit', team: st.defense, p }, 'Cambio de lanzador: entra ' + S.names(p) + '.'); toast('Entra ' + S.short(p) + ' a lanzar.'); return; }
      case 'subbat': { const st = st0(g); const p = document.getElementById('chBat').value; if (!p) return; const slot = +document.getElementById('chBatSlot').value; commitEvent(g, { t: 'sub', k: 'bat', team: st.offense, slot, p }, 'Bateador emergente: ' + S.names(p) + '.'); return; }
      case 'subrun': { const st = st0(g); const p = document.getElementById('chRun').value; if (!p) return; const b = +document.getElementById('chRunBase').value; const old = st.bases[b - 1].p; const slot = st.lineup[st.offense].findIndex(x => x.p === old); if (slot < 0) { toast('Ese corredor no está en el orden al bate.'); return; } commitEvent(g, { t: 'sub', k: 'run', team: st.offense, slot, p }, 'Corredor emergente: ' + S.names(p) + '.'); return; }
      case 'subdef': { const team = document.getElementById('chDefTeam').value; const slot = +document.getElementById('chDefSlot').value; const pos = document.getElementById('chDefPos').value; const p = document.getElementById('chDefP').value || undefined; commitEvent(g, { t: 'sub', k: 'def', team, slot, pos, p }, 'Cambio defensivo.'); return; }
      case 'finish': {
        const cs = closeState(g), cat = catOf(g);
        const stF = E.replay({ ...g, status: 'final' }, S.names, cat);
        const auto = cs.auto || {}; const ov = {};
        ['W', 'L', 'S'].forEach(k => { if ((cs[k] || null) !== (auto[k] || null)) ov[k] = cs[k] || null; });
        const ng = { ...g, status: 'final', endReason: E.gameOver(stF, cat) || 'manual', decOverride: Object.keys(ov).length ? ov : undefined, news: cs.news, meta: { ...(g.meta || {}), end: cs.end, duration: duration(cs.start, cs.end) } };
        save(ng, 'Finalizó el juego.'); delete sc.close[g.id]; sc.tab[g.id] = 'box'; go('#/anotar/' + g.id); toast('Juego finalizado y publicado.'); return;
      }
      case 'reopen': save({ ...g, status: 'live' }, 'Reabrió el juego para corregir.'); sc.tab[g.id] = 'jugadas'; rerender(); return;
      case 'newsedit': sc.newsEdit = true; rerender(); return;
      case 'newscancel': sc.newsEdit = false; rerender(); return;
      case 'savenews': { const v = document.getElementById('newsEdit').value; save({ ...g, news: v }, 'Editó la crónica.'); sc.newsEdit = false; rerender(); return; }
    }
  }
  function onChange(e) {
    const t = e.target, r = U().route(), g = r.id ? S.game(r.id) : null;
    if (t.dataset.ls) { const [side, i, f] = t.dataset.ls.split('|'); setupState(g).lineups[side][+i][f] = t.value; rerender(); return; }
    if (t.dataset.pitcher) { setupState(g).pitchers[t.dataset.pitcher] = t.value; rerender(); return; }
    if (t.dataset.meta) { setupState(g).meta[t.dataset.meta] = t.value; return; }
    if (t.dataset.info) { setupState(g).info[t.dataset.info] = t.value; return; }
    if (t.dataset.ng && sc.newGame) { sc.newGame[t.dataset.ng] = t.value; return; }
    if (t.dataset.close) { closeState(g)[t.dataset.close] = t.value; if (t.dataset.close === 'end') rerender(); return; }
    if (t.id === 'chDefTeam') { const st = st0(g); const side = t.value; const sel = document.getElementById('chDefSlot'); sel.innerHTML = st.lineup[side].map((x, i) => `<option value="${i}">${i + 1}. ${esc(S.names(x.p))} (${esc(x.pos)})</option>`).join(''); }
  }
  function onInput(e) {
    const t = e.target;
    if (t.dataset && t.dataset.close === 'news') closeState(S.game(U().route().id)).news = t.value;
    if (t.dataset && t.dataset.paste) setupState(S.game(U().route().id)).paste[t.dataset.paste] = t.value;
    if (t.dataset && t.dataset.ng && sc.newGame) sc.newGame[t.dataset.ng] = t.value;
    if (t.dataset && t.dataset.info) setupState(S.game(U().route().id)).info[t.dataset.info] = t.value;
    if (t.id === 'deskSearch') { const q = t.value.trim(); document.querySelectorAll('#deskTable tbody tr').forEach(tr => { tr.hidden = q && !String(tr.dataset.num).startsWith(q); }); }
  }
  function onSubmit(e) {
    if (e.target.id === 'scForgot') {
      e.preventDefault();
      const email = document.getElementById('fgEmail').value.trim(), er = document.getElementById('fgErr'), ok = document.getElementById('fgOk');
      er.hidden = true; ok.hidden = true;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { er.textContent = 'Escribe un correo válido.'; er.hidden = false; return; }
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true; sc.forgotOpen = true;
      S.resetPassword(email).then(r => {
        btn.disabled = false;
        if (!r.ok) { er.textContent = r.error; er.hidden = false; return; }
        ok.textContent = 'Listo. Si ' + email + ' tiene una cuenta, en unos minutos te llega un correo con el enlace. Ábrelo y escribe tu nueva contraseña.'; ok.hidden = false;
      });
      return;
    }
    if (e.target.id === 'scNewPass') {
      e.preventDefault();
      const p1 = document.getElementById('npPass').value, p2 = document.getElementById('npPass2').value, er = document.getElementById('npErr');
      const fail = m => { er.textContent = m; er.hidden = false; };
      if (p1.length < 8) return fail('La contraseña debe tener al menos 8 caracteres.');
      if (p1 !== p2) return fail('Las dos contraseñas no son iguales.');
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
      S.updatePassword(p1).then(r => { btn.disabled = false; if (!r.ok) return fail(r.error); toast('Contraseña cambiada.'); go('#/anotador'); rerender(); });
      return;
    }
    if (e.target.id === 'scSignup') {
      e.preventDefault();
      const name = document.getElementById('suName').value.trim(), email = document.getElementById('suEmail').value.trim(), pass = document.getElementById('suPass').value;
      const er = document.getElementById('suErr');
      const fail = m => { er.textContent = m; er.hidden = false; };
      if (name.length < 3) return fail('Escribe tu nombre y apellido.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Escribe un correo válido.');
      if (pass.length < 8) return fail('La contraseña debe tener al menos 8 caracteres.');
      sc.signupOpen = true;
      Promise.resolve(S.signUp(name, email, pass)).then(r => {
        if (!r.ok) return fail(r.error);
        sc.signupOpen = false;
        if (r.needsConfirm) toast('Cuenta creada. Revisa tu correo para confirmarla y luego entra.'); else toast('Cuenta creada. Falta que el administrador te dé acceso.');
        rerender();
      });
      return;
    }
    if (e.target.id !== 'scLogin') return;
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
    Promise.resolve(S.login(document.getElementById('lgUser').value, document.getElementById('lgPass').value)).then(u => {
      if (btn) btn.disabled = false;
      if (!u) { const er = document.getElementById('lgErr'); er.textContent = S.online ? ((S.authError && S.authError()) || 'Correo o contraseña incorrectos, o sin conexión. Revisa e intenta de nuevo.') : 'Usuario o contraseña incorrectos. Revisa e intenta de nuevo.'; er.hidden = false; return; }
      if (S.clearAuthNotice) S.clearAuthNotice();
      setSession(u);
      if (S.online && (u.role === 'pending' || u.role === 'disabled')) { rerender(); return; }
      go('#/anotador');
    });
  }
  // El indicador de conexión se actualiza solo, sin redibujar la pantalla del anotador
  S.onChange(() => { const el = document.querySelector('.sync-chip'); if (el) { const t = document.createElement('span'); t.innerHTML = syncChip(); if (t.firstChild) el.replaceWith(t.firstChild); } });
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('change', e => { const ids = e.target.dataset && e.target.dataset.showpass; if (!ids) return; ids.split(',').forEach(id => { const el = document.getElementById(id); if (el) el.type = e.target.checked ? 'text' : 'password'; }); });

  function afterRender(route) {
    if (route.view === 'score' || route.view === 'desk') { try { document.title = 'Anotador · La Pizarra'; } catch (e) {} }
  }

  window.LP.scorer = { viewLogin, viewDesk, viewScore, afterRender, user: () => sc.user, parseRoster };
})();
