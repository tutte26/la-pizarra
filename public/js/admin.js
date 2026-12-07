/* La Pizarra — administración (etapa 3).
   Campeonatos y reglas por categoría, equipos y rosters, calendario y usuarios con permisos. */
(function () {
  const E = window.LP.engine;
  'use strict';
  const S = window.LP.store;
  const U = () => window.LP.ui;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'IF', 'OF', 'UT'];
  const ad = { champ: null, cat: null, edit: null, team: null, teamEdit: null, playerEdit: null, gameEdit: null, gen: null, userEdit: null, armed: null, paste: '' };
  const rerender = () => U().render();
  const toast = m => U().toast(m);
  const user = () => (window.LP.scorer && window.LP.scorer.user ? window.LP.scorer.user() : null);
  const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'cat';
  const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const num = (id, d) => { const v = parseFloat(String(val(id)).replace(',', '.')); return isNaN(v) ? d : v; };
  const checked = id => { const el = document.getElementById(id); return !!(el && el.checked); };
  const gamesOf = (champ, cat) => S.games({ champ, cat });
  const playedIn = (champ, cat) => gamesOf(champ, cat).some(g => g.status !== 'scheduled');

  function pickChampCat() {
    const champs = S.champs();
    if (!ad.champ || !S.champ(ad.champ)) ad.champ = champs[0] ? champs[0].id : null;
    const c = S.champ(ad.champ);
    if (c && (!ad.cat || !c.categories.some(k => k.id === ad.cat))) ad.cat = c.categories[0] ? c.categories[0].id : null;
    return { champs, c, k: c ? c.categories.find(x => x.id === ad.cat) : null };
  }
  function selector() {
    const { champs, c } = pickChampCat();
    if (!c) return '<p class="muted">Primero crea un campeonato.</p>';
    return `<div class="card stack"><div class="row"><label class="muted" for="adChamp" style="font-weight:700;font-size:14px">Campeonato</label><select class="input" id="adChamp" data-adsel="champ">${champs.map(x => `<option value="${esc(x.id)}" ${x.id === ad.champ ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="seg">${c.categories.map(k => `<button data-ad="cat" data-v="${esc(k.id)}" aria-pressed="${k.id === ad.cat}">${esc(k.name)}</button>`).join('')}</div></div>`;
  }

  // ---------- Vista principal ----------
  function view() {
    const u = user();
    if (!u) return `<section class="card empty"><h3>Necesitas entrar como administrador</h3><a class="btn primary" href="#/acceso">Entrar</a></section>`;
    if (u.role !== 'admin') return `<section class="card empty"><h3>Solo los administradores pueden entrar aquí</h3><p>Tu usuario es de anotador.</p><a class="btn" href="#/anotador">Mis juegos</a></section>`;
    const tab = U().route().tab || 'campeonatos';
    const TABS = [['campeonatos', 'Campeonatos'], ['equipos', 'Equipos y rosters'], ['calendario', 'Calendario'], ['usuarios', 'Usuarios'], ['respaldo', 'Respaldo']];
    let h = `<div class="sc-head"><div><div class="eyebrow">La Pizarra</div><h2 class="sc-title">Administración</h2></div><div class="row"><a class="btn sm" href="#/anotador">Mis juegos</a><span class="chip">${esc(u.name)}</span></div></div>
      <nav class="tabs">${TABS.map(([k, l]) => `<a href="#/admin/${k}" aria-current="${tab === k}">${l}</a>`).join('')}</nav>`;
    h += ({ campeonatos: tabChamps, equipos: tabTeams, calendario: tabCalendar, usuarios: tabUsers, respaldo: tabBackup }[tab] || tabChamps)();
    return h;
  }

  // ---------- Campeonatos ----------
  const newCat = () => ({ id: 'cat-' + Date.now().toString(36), name: '', ages: '', innings: 9, hitter: 'dh', dh: true, mercy: [], extra: { from: 10, bases: [2] }, qual: { pa: 2.7, ip: 1.0 }, eraBase: 9, pitchLimit: 0, groups: ['A'] });
  function tabChamps() {
    if (ad.edit) return champEditor();
    const champs = S.champs();
    return `<div class="row" style="justify-content:space-between"><p class="muted" style="margin:0">Cada campeonato tiene sus categorías, y cada categoría sus reglas: innings, nocaut, extra innings, bateador asignado y límite de lanzamientos.</p><button class="btn primary" data-ad="champ-new">+ Nuevo campeonato</button></div>
      <div class="grid champ-grid">${champs.map(c => `<div class="card champ-card"><header>${U().champCrest(c)}<div><h3>${esc(c.name)}</h3><span class="muted" style="font-size:13px">${esc(c.org || '')} · ${esc(c.season || '')} · ${c.status === 'finalizado' ? 'Finalizado' : 'Activo'}</span></div></header>
        <div class="cats">${c.categories.map(k => `<span class="chip">${esc(k.name)} · ${k.innings} inn</span>`).join('')}</div>
        <div class="row"><button class="btn sm" data-ad="champ-edit" data-v="${esc(c.id)}">Editar</button><span class="muted" style="font-size:13px">${S.teams(c.id).length} equipos · ${S.games({ champ: c.id }).length} juegos</span></div></div>`).join('')}</div>`;
  }
  function champEditor() {
    const c = ad.edit;
    const isNew = !S.champ(c.id);
    const catCard = (k, i) => {
      const used = !isNew && gamesOf(c.id, k.id).length > 0;
      const m = k.mercy || [];
      return `<section class="card stack cat-card"><div class="row" style="justify-content:space-between"><h4 class="ch-h">Categoría ${i + 1}</h4>${used ? '<span class="muted" style="font-size:12.5px">Tiene juegos: no se puede quitar</span>' : `<button class="linkbtn" data-ad="cat-del" data-i="${i}">Quitar categoría</button>`}</div>
        <div class="grid tech-form">
          <div class="field-row"><label for="k${i}name">Nombre</label><input class="input" id="k${i}name" value="${esc(k.name)}" placeholder="Ej.: Infantil"></div>
          <div class="field-row"><label for="k${i}ages">Edades o descripción</label><input class="input" id="k${i}ages" value="${esc(k.ages)}" placeholder="Ej.: 11 y 12 años"></div>
          <div class="field-row"><label for="k${i}inn">Innings reglamentarios</label><select class="input" id="k${i}inn">${[5, 6, 7, 9].map(n => `<option ${k.innings === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="field-row"><label for="k${i}groups">Grupos (separados por coma)</label><input class="input" id="k${i}groups" value="${esc((k.groups || ['A']).join(', '))}"></div>
          <div class="field-row"><label for="k${i}pl">Límite de lanzamientos (0 = sin límite)</label><input class="input" id="k${i}pl" inputmode="numeric" value="${esc(k.pitchLimit || 0)}"></div>
          <div class="field-row"><label for="k${i}era">Efectividad calculada sobre</label><select class="input" id="k${i}era">${[9, 7, 6].map(n => `<option value="${n}" ${k.eraBase === n ? 'selected' : ''}>${n} innings</option>`).join('')}</select></div>
          <div class="field-row"><label for="k${i}pa">Apariciones por juego para clasificar</label><input class="input" id="k${i}pa" inputmode="decimal" value="${esc(String(k.qual.pa).replace('.', ','))}"></div>
          <div class="field-row"><label for="k${i}ip">Innings por juego para clasificar (pitchers)</label><input class="input" id="k${i}ip" inputmode="decimal" value="${esc(String(k.qual.ip).replace('.', ','))}"></div>
        </div>
        <div class="field-row"><label for="k${i}hit">Bateador extra</label><select class="input" id="k${i}hit">${[['dh', 'Bateador designado (DH): batea por el lanzador, el lanzador no batea · 9 en el orden'], ['ba', 'Bateador asignado (BA): un bateador más y el lanzador también batea · 10 en el orden'], ['none', 'Ninguno: el lanzador batea · 9 en el orden']].map(([v, l]) => `<option value="${v}" ${LP.engine.hitter(k) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="stack" style="gap:6px"><b style="font-size:14px">Nocaut (regla de carreras)</b>${[0, 1].map(j => `<div class="row"><span class="muted" style="font-size:14px">Diferencia de</span><input class="input sm-input" id="k${i}md${j}" inputmode="numeric" value="${esc(m[j] ? m[j].diff : '')}" placeholder="—"><span class="muted" style="font-size:14px">carreras después del inning</span><input class="input sm-input" id="k${i}ma${j}" inputmode="numeric" value="${esc(m[j] ? m[j].after : '')}" placeholder="—"></div>`).join('')}<span class="legend">Deja en blanco si la categoría no tiene nocaut.</span></div>
        <div class="stack" style="gap:6px"><b style="font-size:14px">Extra innings</b><div class="row"><span class="muted" style="font-size:14px">Desde el inning</span><input class="input sm-input" id="k${i}xf" inputmode="numeric" value="${esc(k.extra.from)}"><span class="muted" style="font-size:14px">colocar corredor en</span>${[1, 2, 3].map(b => `<label class="check"><input type="checkbox" id="k${i}xb${b}" ${k.extra.bases.includes(b) ? 'checked' : ''}> ${['', '1B', '2B', '3B'][b]}</label>`).join('')}</div><span class="legend">Sin bases marcadas, los extra innings se juegan sin corredores colocados.</span></div>
      </section>`;
    };
    return `<a class="link" href="#/admin/campeonatos" data-ad="champ-cancel">← Campeonatos</a>
      <section class="card stack"><div class="eyebrow">${isNew ? 'Nuevo campeonato' : 'Editar campeonato'}</div><div class="grid tech-form">
        <div class="field-row"><label for="cName">Nombre completo</label><input class="input" id="cName" value="${esc(c.name)}" placeholder="Ej.: Liga Criollitos de Catia 2027"></div>
        <div class="field-row"><label for="cShort">Nombre corto</label><input class="input" id="cShort" value="${esc(c.short)}" placeholder="Ej.: Criollitos Catia"></div>
        <div class="field-row"><label for="cSeason">Temporada</label><input class="input" id="cSeason" value="${esc(c.season)}" placeholder="2027"></div>
        <div class="field-row"><label for="cPhase">Fase</label><input class="input" id="cPhase" value="${esc(c.phase)}" placeholder="Temporada regular"></div>
        <div class="field-row"><label for="cOrg">Organizador</label><input class="input" id="cOrg" value="${esc(c.org)}"></div>
        <div class="field-row"><label for="cColor">Color</label><input class="input" id="cColor" type="color" value="${esc(c.color || '#0b1d42')}"></div>
        <div class="field-row"><label for="cStatus">Estado</label><select class="input" id="cStatus"><option value="activo" ${c.status !== 'finalizado' ? 'selected' : ''}>Activo</option><option value="finalizado" ${c.status === 'finalizado' ? 'selected' : ''}>Finalizado</option></select></div>
      </div></section>
      ${c.categories.map(catCard).join('')}
      <div class="row" style="justify-content:space-between"><button class="btn" data-ad="cat-add">+ Agregar categoría</button><div class="row">${!isNew && !S.games({ champ: c.id }).some(g => g.status !== 'scheduled') ? `<button class="btn sm ${ad.armed === 'champ' ? 'primary' : ''}" data-ad="champ-del">${ad.armed === 'champ' ? 'Toca otra vez para eliminar' : 'Eliminar campeonato'}</button>` : ''}<button class="btn" data-ad="champ-cancel">Cancelar</button><button class="btn primary" data-ad="champ-save">Guardar campeonato</button></div></div>`;
  }
  function readChampForm() {
    const c = ad.edit;
    c.name = val('cName'); c.short = val('cShort') || c.name; c.season = val('cSeason'); c.phase = val('cPhase'); c.org = val('cOrg'); c.color = val('cColor') || '#0b1d42'; c.status = val('cStatus');
    c.categories = c.categories.map((k, i) => {
      const mercy = [0, 1].map(j => ({ diff: parseInt(val(`k${i}md${j}`), 10), after: parseInt(val(`k${i}ma${j}`), 10) })).filter(x => x.diff > 0 && x.after > 0);
      return { ...k, name: val(`k${i}name`), ages: val(`k${i}ages`), innings: parseInt(val(`k${i}inn`), 10) || 9, groups: val(`k${i}groups`).split(',').map(x => x.trim().toUpperCase()).filter(Boolean), pitchLimit: parseInt(val(`k${i}pl`), 10) || 0, eraBase: parseInt(val(`k${i}era`), 10) || 9, qual: { pa: num(`k${i}pa`, 2.7), ip: num(`k${i}ip`, 1) }, hitter: val(`k${i}hit`) || 'dh', dh: (val(`k${i}hit`) || 'dh') === 'dh', mercy, extra: { from: parseInt(val(`k${i}xf`), 10) || 10, bases: [1, 2, 3].filter(b => checked(`k${i}xb${b}`)) } };
    });
    c.categories.forEach(k => { if (!k.groups.length) k.groups = ['A']; });
  }

  // ---------- Equipos y rosters ----------
  function tabTeams() {
    const { c, k } = pickChampCat();
    let h = selector();
    if (!c || !k) return h;
    const teams = S.teams(c.id, k.id).sort((a, b) => a.name.localeCompare(b.name));
    if (ad.teamEdit) return h + teamEditor(c, k);
    h += `<div class="row" style="justify-content:space-between"><p class="muted" style="margin:0">${teams.length} equipos en ${esc(k.name)}.</p><button class="btn primary" data-ad="team-new">+ Nuevo equipo</button></div>`;
    h += `<div class="grid champ-grid">${teams.map(t => `<div class="card champ-card"><header>${U().crest(t)}<div><h3>${esc(t.name)}</h3><span class="muted" style="font-size:13px">Grupo ${esc(t.group)} · ${t.players.filter(p => S.player(p) && !S.player(p).inactive).length} peloteros${t.manager ? ' · Manager ' + esc(t.manager) : ''}</span></div></header><div><button class="btn sm" data-ad="team-edit" data-v="${esc(t.id)}">Editar equipo y roster</button></div></div>`).join('') || '<div class="card empty"><p>Todavía no hay equipos en esta categoría.</p></div>'}</div>`;
    return h;
  }
  function teamEditor(c, k) {
    const t = ad.teamEdit;
    const isNew = !S.team(t.id);
    const roster = isNew ? [] : S.team(t.id).players.map(id => S.player(id)).filter(Boolean).sort((a, b) => (a.inactive ? 1 : 0) - (b.inactive ? 1 : 0) || (a.pos === 'P') - (b.pos === 'P') || (+a.num || 0) - (+b.num || 0));
    const pe = ad.playerEdit;
    const prow = p => (pe && pe.id === p.id) ? `<tr><td colspan="7"><div class="row"><input class="input sm-input" id="peNum" value="${esc(p.num)}" placeholder="#"><input class="input" id="peName" value="${esc(p.name)}" style="min-width:180px;flex:1"><select class="input" id="pePos">${POS.map(x => `<option ${x === p.pos ? 'selected' : ''}>${x}</option>`).join('')}</select><select class="input" id="peBats">${['D', 'Z', 'A'].map(x => `<option value="${x}" ${x === p.bats ? 'selected' : ''}>Batea ${x}</option>`).join('')}</select><select class="input" id="peThrows">${['D', 'Z'].map(x => `<option value="${x}" ${x === p.throws ? 'selected' : ''}>Lanza ${x}</option>`).join('')}</select><label class="check"><input type="checkbox" id="peActive" ${p.inactive ? '' : 'checked'}> Activo</label><button class="btn sm" data-ad="pe-cancel">Cancelar</button><button class="btn sm primary" data-ad="pe-save">Guardar</button></div></td></tr>`
      : `<tr class="${p.inactive ? 'inactive' : ''}"><td class="l rk">${esc(p.num)}</td><td class="l">${esc(p.name)}${p.inactive ? ' <span class="chip">De baja</span>' : ''}${p.provisional ? ' <span class="chip live">Provisional</span>' : ''}</td><td class="l">${esc(p.pos)}</td><td class="c">${esc(p.bats)}/${esc(p.throws)}</td><td class="l"><button class="linkbtn" data-ad="pe-edit" data-v="${esc(p.id)}">Editar</button></td></tr>`;
    return `<a class="link" href="#/admin/equipos" data-ad="team-cancel">← Equipos</a>
      <section class="card stack"><div class="eyebrow">${isNew ? 'Nuevo equipo' : 'Editar equipo'} · ${esc(k.name)}</div><div class="grid tech-form">
        <div class="field-row"><label for="tName">Nombre</label><input class="input" id="tName" value="${esc(t.name)}" placeholder="Ej.: Tigritos de Guarenas"></div>
        <div class="field-row"><label for="tAbbr">Abreviatura (3 letras)</label><input class="input" id="tAbbr" maxlength="4" value="${esc(t.abbr)}"></div>
        <div class="field-row"><label for="tColor">Color</label><input class="input" id="tColor" type="color" value="${esc(t.color || '#0b1d42')}"></div>
        <div class="field-row"><label for="tGroup">Grupo</label><select class="input" id="tGroup">${k.groups.map(gr => `<option ${gr === t.group ? 'selected' : ''}>${esc(gr)}</option>`).join('')}</select></div>
        <div class="field-row"><label for="tMgr">Manager</label><input class="input" id="tMgr" value="${esc(t.manager || '')}"></div>
      </div><div class="row" style="justify-content:flex-end">${!isNew && !gamesOf(c.id, k.id).some(g => g.away === t.id || g.home === t.id) ? `<button class="btn sm ${ad.armed === 'team' ? 'primary' : ''}" data-ad="team-del">${ad.armed === 'team' ? 'Toca otra vez para eliminar' : 'Eliminar equipo'}</button>` : ''}<button class="btn" data-ad="team-cancel">Volver</button><button class="btn primary" data-ad="team-save">Guardar equipo</button></div></section>
      ${isNew ? '<p class="muted">Guarda el equipo para agregar su roster.</p>' : `<section class="card stack"><div class="eyebrow">Roster (${roster.filter(p => !p.inactive).length} activos)</div>
        ${roster.some(p => p.provisional) ? `<div class="notice-bar"><span><b>${roster.filter(p => p.provisional).length} peloteros provisionales</b> (de prueba).</span><button class="btn sm ${ad.armed === 'prov' ? 'primary' : ''}" data-ad="prov-del">${ad.armed === 'prov' ? 'Toca otra vez para borrarlos' : 'Quitar provisionales'}</button></div>` : ''}
        ${roster.length ? `<div class="tbl"><table class="data"><thead><tr><th class="l">#</th><th class="l">Nombre</th><th class="l">Pos</th><th class="c">B/L</th><th class="l"></th></tr></thead><tbody>${E.rosterGroups(roster.filter(p => !p.inactive)).concat(roster.some(p => p.inactive) ? [{ key: 'baja', label: 'De baja', list: roster.filter(p => p.inactive) }] : []).map(gr => `<tr class="grp-row"><td colspan="5">${esc(gr.label)} · ${gr.list.length}</td></tr>` + gr.list.map(prow).join('')).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Sin peloteros todavía.</p>'}
        <details class="roster-box" ${roster.length ? '' : 'open'}><summary>Agregar peloteros (pegar lista)</summary><p class="legend" style="margin:6px 0">Una línea por pelotero: número, nombre, posición y batea/lanza. Ej.: <b>13 Salvador Pérez C D/D</b>.</p><textarea class="input" rows="6" id="adPaste" data-adpaste="1">${esc(ad.paste)}</textarea><div class="row" style="margin-top:8px"><button class="btn sm navy" data-ad="roster-add">Agregar al roster</button></div></details>
        <p class="legend" style="margin:0">Un pelotero que ya jugó no se borra: se marca «de baja» para que no aparezca en los lineups, y sus estadísticas se conservan.</p></section>`}`;
  }

  // ---------- Calendario ----------
  function tabCalendar() {
    const { c, k } = pickChampCat();
    let h = selector();
    if (!c || !k) return h;
    const teams = S.teams(c.id, k.id).sort((a, b) => a.name.localeCompare(b.name));
    const games = gamesOf(c.id, k.id).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.num - b.num);
    const tOpts = sel => `<option value="">— Escoge —</option>` + teams.map(t => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
    const ge = ad.gameEdit;
    h += `<div class="row" style="justify-content:space-between"><p class="muted" style="margin:0">${games.length} juegos en ${esc(k.name)} · ${games.filter(g => g.status === 'final').length} finalizados.</p><div class="row"><button class="btn" data-ad="gen-open">Generar jornadas</button><button class="btn primary" data-ad="game-new">+ Nuevo juego</button></div></div>`;
    if (ad.gen) {
      const gn = ad.gen;
      const n = teams.length; const groups = k.groups;
      const perRound = teams.length ? groups.reduce((acc, gr) => { const m = teams.filter(t => t.group === gr).length; return acc + Math.floor(m / 2); }, 0) : 0;
      const rounds = groups.reduce((mx, gr) => { const m = teams.filter(t => t.group === gr).length; return Math.max(mx, m % 2 ? m : m - 1); }, 0) * (gn.legs || 1);
      h += `<section class="card stack"><div class="eyebrow">Generar jornadas todos contra todos</div><p class="muted" style="margin:0">Crea el calendario completo de la categoría: cada equipo juega contra todos los de su grupo${(gn.legs || 1) > 1 ? ', ida y vuelta' : ''}. Una jornada por fecha.</p>
        <div class="grid tech-form"><div class="field-row"><label for="gnLegs">Vueltas</label><select class="input" id="gnLegs" data-gen="legs"><option value="1" ${gn.legs == 1 ? 'selected' : ''}>Una vuelta</option><option value="2" ${gn.legs == 2 ? 'selected' : ''}>Ida y vuelta</option></select></div>
        <div class="field-row"><label for="gnStart">Primera fecha</label><input class="input" id="gnStart" type="date" data-gen="start" value="${esc(gn.start)}"></div>
        <div class="field-row"><label for="gnEvery">Días entre jornadas</label><input class="input" id="gnEvery" inputmode="numeric" data-gen="every" value="${esc(gn.every)}"></div>
        <div class="field-row"><label for="gnTime">Hora del primer juego</label><input class="input" id="gnTime" type="time" data-gen="time" value="${esc(gn.time)}"></div>
        <div class="field-row"><label for="gnGap">Minutos entre juegos del mismo día</label><input class="input" id="gnGap" inputmode="numeric" data-gen="gap" value="${esc(gn.gap)}"></div>
        <div class="field-row"><label for="gnStadium">Estadio</label><input class="input" id="gnStadium" data-gen="stadium" value="${esc(gn.stadium)}"></div></div>
        <p class="muted" style="margin:0">${n < 2 ? 'Necesitas al menos dos equipos.' : `Se crearán ${rounds} jornadas con ${perRound} juego${perRound === 1 ? '' : 's'} cada una (${rounds * perRound} juegos).`}</p>
        <div class="row" style="justify-content:flex-end"><button class="btn" data-ad="gen-cancel">Cancelar</button><button class="btn primary" data-ad="gen-save" ${n < 2 ? 'disabled' : ''}>Crear jornadas</button></div></section>`;
    }
    if (ge && ge.isNew) h += gameForm(ge, tOpts);
    h += `<div class="tbl"><table class="data"><thead><tr><th class="l">N°</th><th class="l">Fecha</th><th class="l">Hora</th><th class="l">Visitante</th><th class="l">Home club</th><th class="l">Estadio</th><th class="l">Estado</th><th class="l"></th></tr></thead><tbody>
      ${games.map(g => ge && ge.id === g.id && !ge.isNew ? `<tr><td colspan="8">${gameForm(ge, tOpts)}</td></tr>` : `<tr><td class="l"><b>${g.num}</b></td><td class="l">${esc(U().fmtDate(g.date))}</td><td class="l">${esc(U().fmtTime(g.time))}</td><td class="l">${esc((S.team(g.away) || {}).name || '—')}</td><td class="l">${esc((S.team(g.home) || {}).name || '—')}</td><td class="l muted">${esc(g.stadium || '')}</td><td class="l">${g.status === 'final' ? '<span class="chip final">Final</span>' : g.status === 'live' ? '<span class="chip live">Jugando</span>' : '<span class="chip">Por jugar</span>'}</td>
        <td class="l">${g.status === 'scheduled' ? `<button class="linkbtn" data-ad="game-edit" data-v="${esc(g.id)}">Editar</button><button class="linkbtn" data-ad="game-del" data-v="${esc(g.id)}">${ad.armed === 'g:' + g.id ? '¿Seguro? Toca otra vez' : 'Eliminar'}</button>` : ''}${g.status !== 'scheduled' || (g.events || []).length || g.lineups ? `<button class="linkbtn" data-ad="game-reset" data-v="${esc(g.id)}">${ad.armed === 'r:' + g.id ? '¿Borrar todas sus jugadas? Toca otra vez' : 'Reiniciar juego'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="l muted">Sin juegos todavía.</td></tr>'}
      </tbody></table></div>`;
    return h;
  }
  function gameForm(ge, tOpts) {
    return `<section class="card stack"><div class="eyebrow">${ge.isNew ? 'Nuevo juego' : 'Editar juego ' + ge.num}</div><div class="grid tech-form">
      <div class="field-row"><label for="geA">Visitante</label><select class="input" id="geA">${tOpts(ge.away)}</select></div>
      <div class="field-row"><label for="geH">Home club</label><select class="input" id="geH">${tOpts(ge.home)}</select></div>
      <div class="field-row"><label for="geD">Fecha</label><input class="input" id="geD" type="date" value="${esc(ge.date)}"></div>
      <div class="field-row"><label for="geT">Hora</label><input class="input" id="geT" type="time" value="${esc(ge.time)}"></div>
      <div class="field-row"><label for="geS">Estadio</label><input class="input" id="geS" value="${esc(ge.stadium || '')}"></div>
      <div class="field-row"><label for="geI">Innings</label><input class="input sm-input" id="geI" inputmode="numeric" placeholder="${esc(String((S.cat(ad.champ, ad.cat) || {}).innings || 9))}" value="${esc(ge.innings ? String(ge.innings) : '')}"><span class="legend">Vacío = los de la categoría. Ej.: 7 en un doble juego.</span></div></div>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-ad="game-cancel">Cancelar</button><button class="btn primary" data-ad="game-save">Guardar juego</button></div></section>`;
  }
  function roundRobin(ids) {
    const a = ids.slice(); if (a.length % 2) a.push(null);
    const out = [];
    for (let r = 0; r < a.length - 1; r++) {
      const pairs = [];
      for (let i = 0; i < a.length / 2; i++) { const x = a[i], y = a[a.length - 1 - i]; if (x && y) pairs.push(r % 2 ? [y, x] : [x, y]); }
      out.push(pairs); a.splice(1, 0, a.pop());
    }
    return out;
  }
  const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const addMin = (hm, n) => { const [h, m] = hm.split(':').map(Number); const t = h * 60 + m + n; return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };

  // ---------- Respaldo ----------
  function tabBackup() {
    const d = S.exportData();
    return `<section class="card stack"><div class="eyebrow">Descargar respaldo</div><p class="muted" style="margin:0">Guarda en tu computadora una copia de todo: ${d.champs.length} campeonatos, ${d.teams.length} equipos, ${d.players.length} peloteros y ${d.games.length} juegos con todas sus jugadas. ${S.online ? 'En el plan gratis de la base de datos no hay respaldos automáticos: descárgalo después de cada jornada.' : ''}</p><div><button class="btn primary" data-ad="backup">Descargar respaldo</button></div></section>
      <section class="card stack"><div class="eyebrow">Restaurar un respaldo</div><p class="muted" style="margin:0">Carga un respaldo descargado antes. Los datos del archivo se agregan o reemplazan a los actuales con el mismo nombre; no se borra nada más. También sirve para pasar a la versión en línea lo que anotaste en la versión de prueba.</p>
      <div class="row"><label class="btn">${ad.restoreFile ? 'Cambiar archivo' : 'Escoger archivo'}<input type="file" id="restoreFile" accept=".json,application/json" hidden></label>${ad.restoreFile ? `<span class="muted">${esc(ad.restoreFile.name)}</span>` : ''}<button class="btn ${ad.armed === 'restore' ? 'primary' : ''}" data-ad="restore">${ad.armed === 'restore' ? 'Toca otra vez para restaurar' : 'Restaurar'}</button></div><p class="err" id="restoreErr" hidden></p></section>`;
  }

  // ---------- Usuarios ----------
  function tabUsers() {
    if (S.online) return tabUsersOnline();
    const users = S.users();
    const access = u => u.role === 'admin' || u.access === 'all' ? 'Todos los campeonatos' : (u.access || []).map(a => { const c = S.champ(a.champ); return c ? c.short + ' (' + a.cats.map(id => (c.categories.find(k => k.id === id) || {}).name || id).join(', ') + ')' : ''; }).filter(Boolean).join(' · ') || 'Sin campeonatos';
    let h = `<div class="row" style="justify-content:space-between"><p class="muted" style="margin:0">Cada anotador ve y anota solo los campeonatos y categorías que le asignes.</p><button class="btn primary" data-ad="user-new">+ Nuevo usuario</button></div>`;
    if (ad.userEdit) h += userForm(ad.userEdit);
    h += `<div class="tbl"><table class="data"><thead><tr><th class="l">Usuario</th><th class="l">Nombre</th><th class="l">Rol</th><th class="l">Puede anotar</th><th class="l"></th></tr></thead><tbody>
      ${users.map(u => `<tr><td class="l"><b>${esc(u.user)}</b></td><td class="l">${esc(u.name)}</td><td class="l">${u.role === 'admin' ? 'Administrador' : 'Anotador'}</td><td class="l" style="white-space:normal">${esc(access(u))}</td><td class="l"><button class="linkbtn" data-ad="user-edit" data-v="${esc(u.user)}">Editar</button>${user() && user().user !== u.user ? `<button class="linkbtn" data-ad="user-del" data-v="${esc(u.user)}">${ad.armed === 'u:' + u.user ? '¿Seguro? Toca otra vez' : 'Eliminar'}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div><p class="legend">En la versión en línea, el inicio de sesión lo maneja la base de datos y las contraseñas viajan cifradas. En esta demostración se guardan en el navegador solo para probar.</p>`;
    return h;
  }
  // En línea: cada anotador crea su cuenta con su correo y aquí se le asignan permisos
  function tabUsersOnline() {
    if (S.refreshUsers && Date.now() - (ad.usersAt || 0) > 5000) { ad.usersAt = Date.now(); S.refreshUsers().then(rerender).catch(() => {}); }
    const users = S.users();
    const ROLE = { admin: 'Administrador', scorer: 'Anotador', pending: 'Sin acceso', disabled: 'Sin acceso' };
    const access = u => u.role === 'admin' ? 'Todos los campeonatos' : u.role !== 'scorer' ? '—' : (u.access || []).map(a => { const c = S.champ(a.champ); return c ? c.short + ' (' + a.cats.map(id => (c.categories.find(k => k.id === id) || {}).name || id).join(', ') + ')' : ''; }).filter(Boolean).join(' · ') || 'Sin campeonatos';
    const pend = users.filter(u => u.role === 'pending').length;
    let h = `<div class="note"><b>Cómo se agrega un anotador:</b> el anotador entra a «Anotadores», toca «Créala aquí» y crea su cuenta con su correo. Después aparece en esta lista como «Sin acceso» y tú le asignas los campeonatos que va a anotar.</div><div class="row" style="justify-content:flex-end"><button class="btn sm" data-ad="users-refresh">Actualizar lista</button></div>`;
    if (pend) h += `<div class="notice-bar"><span><b>${pend} cuenta${pend === 1 ? '' : 's'} esperando acceso.</b></span></div>`;
    if (ad.userEdit) h += userForm(ad.userEdit);
    h += `<div class="tbl"><table class="data"><thead><tr><th class="l">Correo</th><th class="l">Nombre</th><th class="l">Rol</th><th class="l">Puede anotar</th><th class="l"></th></tr></thead><tbody>
      ${users.map(u => `<tr><td class="l"><b>${esc(u.user)}</b></td><td class="l">${esc(u.name)}</td><td class="l">${u.role === 'pending' ? '<span class="chip live">Sin acceso</span>' : ROLE[u.role] || u.role}</td><td class="l" style="white-space:normal">${esc(access(u))}</td><td class="l"><button class="linkbtn" data-ad="user-edit" data-v="${esc(u.user)}">${u.role === 'pending' ? 'Dar acceso' : 'Editar'}</button>${user() && user().user !== u.user && u.role !== 'pending' ? `<button class="linkbtn" data-ad="user-del" data-v="${esc(u.user)}">${ad.armed === 'u:' + u.user ? '¿Seguro? Toca otra vez' : 'Quitar acceso'}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="l muted">Todavía no hay cuentas.</td></tr>'}
      </tbody></table></div>`;
    return h;
  }
  function userForm(ue) {
    const has = (cid, kid) => ue.access !== 'all' && (ue.access || []).some(a => a.champ === cid && a.cats.includes(kid));
    return `<section class="card stack"><div class="eyebrow">${ue.isNew ? 'Nuevo usuario' : 'Editar usuario'}</div><div class="grid tech-form">
      <div class="field-row"><label for="uUser">Usuario</label><input class="input" id="uUser" value="${esc(ue.user)}" ${ue.isNew ? '' : 'disabled'} autocapitalize="none" placeholder="Ej.: pedro"></div>
      <div class="field-row"><label for="uName">Nombre</label><input class="input" id="uName" value="${esc(ue.name)}"></div>
      ${S.online ? '' : `<div class="field-row"><label for="uPass">${ue.isNew ? 'Contraseña' : 'Nueva contraseña (opcional)'}</label><input class="input" id="uPass" type="password" autocomplete="new-password"></div>`}
      <div class="field-row"><label for="uRole">Rol</label><select class="input" id="uRole" data-adrole="1"><option value="scorer" ${ue.role !== 'admin' && ue.role !== 'pending' ? 'selected' : ''}>Anotador</option><option value="admin" ${ue.role === 'admin' ? 'selected' : ''}>Administrador</option>${S.online ? `<option value="pending" ${ue.role === 'pending' ? 'selected' : ''}>Sin acceso</option>` : ''}</select></div></div>
      ${ue.role === 'admin' ? '<p class="muted" style="margin:0">Los administradores pueden anotar todos los campeonatos y entrar a la administración.</p>' : `<div class="stack" style="gap:8px"><b style="font-size:14px">Campeonatos y categorías que puede anotar</b>${S.champs().map(c => `<div class="access-row"><span>${esc(c.short)}</span><div class="row">${c.categories.map(k => `<label class="check"><input type="checkbox" data-acc="${esc(c.id)}|${esc(k.id)}" ${has(c.id, k.id) ? 'checked' : ''}> ${esc(k.name)}</label>`).join('')}</div></div>`).join('')}</div>`}
      <div class="row" style="justify-content:flex-end"><button class="btn" data-ad="user-cancel">Cancelar</button><button class="btn primary" data-ad="user-save">Guardar usuario</button></div></section>`;
  }

  // ---------- Acciones ----------
  function arm(key) { if (ad.armed === key) { ad.armed = null; return true; } ad.armed = key; rerender(); setTimeout(() => { if (ad.armed === key) { ad.armed = null; } }, 6000); return false; }
  function onClick(e) {
    const t = e.target.closest('[data-ad]'); if (!t) return;
    const a = t.dataset.ad, v = t.dataset.v;
    switch (a) {
      case 'cat': ad.cat = v; ad.teamEdit = null; ad.gameEdit = null; ad.gen = null; rerender(); return;
      case 'champ-new': ad.edit = { id: S.newId('C'), name: '', short: '', season: String(new Date().getFullYear()), phase: 'Temporada regular', org: '', color: '#0b1d42', accent: '#c50a2b', status: 'activo', categories: [newCat()] }; rerender(); return;
      case 'champ-edit': ad.edit = JSON.parse(JSON.stringify(S.champ(v))); rerender(); return;
      case 'champ-cancel': e.preventDefault(); ad.edit = null; rerender(); return;
      case 'cat-add': readChampForm(); ad.edit.categories.push(newCat()); rerender(); return;
      case 'cat-del': readChampForm(); ad.edit.categories.splice(+t.dataset.i, 1); rerender(); return;
      case 'champ-save': {
        readChampForm(); const c = ad.edit;
        if (!c.name) { toast('Escribe el nombre del campeonato.'); return; }
        if (!c.categories.length || c.categories.some(k => !k.name)) { toast('Cada categoría necesita un nombre.'); return; }
        c.categories.forEach(k => { if (k.id.startsWith('cat-')) { let base = slug(k.name), id = base, n = 2; while (c.categories.some(x => x !== k && x.id === id)) id = base + '-' + n++; k.id = id; } });
        S.saveChamp(c); ad.champ = c.id; ad.edit = null; rerender(); toast('Campeonato guardado.'); return;
      }
      case 'champ-del': if (!arm('champ')) return; S.deleteChamp(ad.edit.id); ad.edit = null; ad.champ = null; rerender(); toast('Campeonato eliminado.'); return;
      case 'team-new': { const k = S.cat(ad.champ, ad.cat); ad.teamEdit = { id: ad.champ + '-' + ad.cat + '-' + S.newId('T'), champ: ad.champ, cat: ad.cat, group: k.groups[0], name: '', abbr: '', color: '#0b1d42', manager: '', players: [] }; rerender(); return; }
      case 'team-edit': ad.teamEdit = { ...S.team(v) }; ad.playerEdit = null; rerender(); return;
      case 'team-cancel': e.preventDefault(); ad.teamEdit = null; ad.playerEdit = null; rerender(); return;
      case 'team-save': {
        const tm = ad.teamEdit; tm.name = val('tName'); tm.abbr = (val('tAbbr') || tm.name.replace(/\b(de|del|la|las|los|el)\b/gi, '').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 3)).toUpperCase(); tm.color = val('tColor'); tm.group = val('tGroup'); tm.manager = val('tMgr');
        if (!tm.name) { toast('Escribe el nombre del equipo.'); return; }
        S.saveTeam(tm); ad.teamEdit = { ...S.team(tm.id) }; rerender(); toast('Equipo guardado.'); return;
      }
      case 'team-del': if (!arm('team')) return; S.deleteTeam(ad.teamEdit.id); ad.teamEdit = null; rerender(); toast('Equipo eliminado.'); return;
      case 'pe-edit': ad.playerEdit = { ...S.player(v) }; rerender(); return;
      case 'pe-cancel': ad.playerEdit = null; rerender(); return;
      case 'pe-save': { const p = ad.playerEdit; const name = val('peName'); if (name.length < 3) { toast('Escribe el nombre.'); return; } S.savePlayer({ ...p, num: val('peNum'), name, pos: val('pePos'), bats: val('peBats'), throws: val('peThrows'), inactive: !checked('peActive') || undefined, autoBaja: !checked('peActive') === !!p.inactive ? p.autoBaja : undefined }); ad.playerEdit = null; rerender(); toast('Pelotero guardado.'); return; }
      case 'roster-add': {
        const parse = window.LP.scorer && window.LP.scorer.parseRoster; if (!parse) return;
        const { players, bad } = parse(ad.paste);
        if (!players.length) { toast('No encontré peloteros en el texto.'); return; }
        S.addPlayers(ad.teamEdit.id, players); ad.paste = ''; rerender(); toast(players.length + ' peloteros agregados' + (bad.length ? ' · ' + bad.length + ' líneas no se entendieron' : '') + '.'); return;
      }
      case 'game-new': ad.gameEdit = { isNew: true, away: '', home: '', date: S.today, time: '19:00', stadium: '' }; rerender(); return;
      case 'game-edit': { const g = S.game(v); ad.gameEdit = { id: g.id, num: g.num, away: g.away, home: g.home, date: g.date, time: g.time, stadium: g.stadium, innings: g.innings }; rerender(); return; }
      case 'game-cancel': ad.gameEdit = null; rerender(); return;
      case 'game-save': {
        const ge = ad.gameEdit; const away = val('geA'), home = val('geH');
        if (!away || !home || away === home) { toast('Escoge dos equipos distintos.'); return; }
        if (ge.isNew) { S.createGame({ champ: ad.champ, cat: ad.cat, away, home, date: val('geD') || S.today, time: val('geT') || '19:00', stadium: val('geS') }); }
        else {
          const g = S.game(ge.id), inn = parseInt(val('geI'), 10), ng = { ...g, away, home, date: val('geD') || g.date, time: val('geT') || g.time, stadium: val('geS') };
          if (inn >= 3 && inn <= 12 && inn !== ((S.cat(g.champ, g.cat) || {}).innings || 9)) ng.innings = inn; else delete ng.innings;
          S.saveGame(ng, { user: user().name, text: 'Editó el juego desde la administración.' });
        }
        ad.gameEdit = null; rerender(); toast('Juego guardado.'); return;
      }
      case 'game-reset': {
        if (!arm('r:' + v)) return;
        const g = S.game(v); if (!g) return;
        const keep = ['id', 'champ', 'cat', 'group', 'num', 'week', 'date', 'time', 'stadium', 'away', 'home', 'innings', 'mlbPk', 'postponed'];
        const fresh = { status: 'scheduled', events: [] }; keep.forEach(k => { if (g[k] !== undefined) fresh[k] = g[k]; });
        S.saveGame(fresh);
        rerender(); toast('Juego ' + g.num + ' reiniciado: vuelve a estar por jugar.'); return;
      }
      case 'prov-del': {
        if (!arm('prov')) return;
        const tm = S.team(ad.teamEdit.id); const ids = tm.players.filter(id => (S.player(id) || {}).provisional);
        const used = ids.filter(id => S.playerUsed(id));
        if (used.length) { toast('Primero reinicia el juego de prueba: ' + used.length + ' provisionales tienen jugadas anotadas.'); return; }
        S.deletePlayers(ids); ad.teamEdit = { ...S.team(tm.id) }; rerender(); toast(ids.length + ' peloteros provisionales borrados.'); return;
      }
      case 'game-del': if (!arm('g:' + v)) return; S.removeGame(v); rerender(); toast('Juego eliminado del calendario.'); return;
      case 'gen-open': ad.gen = { legs: 1, start: S.today, every: 7, time: '09:00', gap: 150, stadium: '' }; rerender(); return;
      case 'gen-cancel': ad.gen = null; rerender(); return;
      case 'gen-save': {
        const gn = ad.gen, k = S.cat(ad.champ, ad.cat);
        const teams = S.teams(ad.champ, ad.cat);
        const rounds = [];
        k.groups.forEach(gr => { const ids = teams.filter(t => t.group === gr).map(t => t.id); if (ids.length < 2) return; let rr = roundRobin(ids); if (+gn.legs === 2) rr = rr.concat(rr.map(p => p.map(([x, y]) => [y, x]))); rr.forEach((p, i) => { rounds[i] = (rounds[i] || []).concat(p); }); });
        const nums = S.games({ champ: ad.champ }).map(g => g.num); let n = (nums.length ? Math.max(...nums) : 0) + 1;
        const list = [];
        rounds.forEach((pairs, w) => { const date = addDays(gn.start || S.today, w * (parseInt(gn.every, 10) || 7)); pairs.forEach(([away, home], j) => { list.push({ id: ad.champ + '-' + n, champ: ad.champ, cat: ad.cat, group: S.team(away).group, num: n, week: w + 1, date, time: addMin(gn.time || '09:00', j * (parseInt(gn.gap, 10) || 0)), stadium: gn.stadium || '', away, home, status: 'scheduled', events: [] }); n++; }); });
        S.createGames(list); ad.gen = null; rerender(); toast(list.length + ' juegos creados.'); return;
      }
      case 'user-new': ad.userEdit = { isNew: true, user: '', name: '', role: 'scorer', access: [] }; rerender(); return;
      case 'user-edit': { const u = S.users().find(x => x.user === v); ad.userEdit = { ...JSON.parse(JSON.stringify(u)), isNew: false }; rerender(); return; }
      case 'user-cancel': ad.userEdit = null; rerender(); return;
      case 'user-save': {
        const ue = ad.userEdit;
        if (S.online) {
          const role = val('uRole');
          const access = role === 'scorer' ? (() => { const m = {}; document.querySelectorAll('[data-acc]').forEach(cb => { if (cb.checked) { const [c, k] = cb.dataset.acc.split('|'); (m[c] = m[c] || []).push(k); } }); return Object.entries(m).map(([champ, cats]) => ({ champ, cats })); })() : [];
          Promise.resolve(S.saveUser({ id: ue.id, user: ue.user, name: val('uName') || ue.user, role, access })).then(() => { ad.userEdit = null; rerender(); toast('Usuario guardado.'); });
          return;
        }
        const uname = ue.isNew ? val('uUser').toLowerCase().replace(/\s+/g, '') : ue.user;
        const pass = document.getElementById('uPass').value;
        if (!/^[a-z0-9._-]{3,30}$/.test(uname)) { toast('El usuario debe tener de 3 a 30 letras o números, sin espacios.'); return; }
        if (ue.isNew && S.users().some(x => x.user === uname)) { toast('Ese usuario ya existe.'); return; }
        if (ue.isNew && pass.length < 6) { toast('La contraseña debe tener al menos 6 caracteres.'); return; }
        if (pass && pass.length < 6) { toast('La contraseña debe tener al menos 6 caracteres.'); return; }
        const role = val('uRole');
        const access = role === 'admin' ? 'all' : (() => { const m = {}; document.querySelectorAll('[data-acc]').forEach(cb => { if (cb.checked) { const [c, k] = cb.dataset.acc.split('|'); (m[c] = m[c] || []).push(k); } }); return Object.entries(m).map(([champ, cats]) => ({ champ, cats })); })();
        S.saveUser({ user: uname, name: val('uName') || uname, role, access }, pass || null);
        ad.userEdit = null; rerender(); toast('Usuario guardado.'); return;
      }
      case 'users-refresh': ad.usersAt = 0; rerender(); return;
      case 'user-del': if (!arm('u:' + v)) return; Promise.resolve(S.deleteUser(v)).then(() => { rerender(); toast(S.online ? 'Acceso quitado.' : 'Usuario eliminado.'); }); return;
      case 'backup': {
        const data = S.exportData(); const txt = JSON.stringify(data);
        const name = 'la-pizarra-respaldo-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json';
        try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast('Respaldo descargado: ' + name); }
        catch (e) { toast('No se pudo descargar el respaldo en este navegador.'); }
        return;
      }
      case 'restore': {
        const er = document.getElementById('restoreErr');
        if (!ad.restoreFile) { er.textContent = 'Escoge primero el archivo del respaldo.'; er.hidden = false; return; }
        if (!arm('restore')) return;
        const file = ad.restoreFile; t.disabled = true; t.textContent = 'Restaurando…';
        file.text().then(txt => { let data; try { data = JSON.parse(txt); } catch (e) { throw new Error('El archivo no es un respaldo de La Pizarra.'); } if (data.app !== 'La Pizarra') throw new Error('El archivo no es un respaldo de La Pizarra.'); return S.importData(data).then(() => data); })
          .then(data => { ad.restoreFile = null; rerender(); toast('Restaurado: ' + [[(data.champs || []).length, 'campeonato', 'campeonatos'], [(data.teams || []).length, 'equipo', 'equipos'], [(data.players || []).length, 'pelotero', 'peloteros'], [(data.games || []).length, 'juego', 'juegos']].filter(x => x[0]).map(x => x[0] + ' ' + (x[0] === 1 ? x[1] : x[2])).join(', ') + '.'); })
          .catch(e => { rerender(); const er2 = document.getElementById('restoreErr'); if (er2) { er2.textContent = e.message; er2.hidden = false; } });
        return;
      }
    }
  }
  function onChange(e) {
    const t = e.target;
    if (t.dataset.adsel === 'champ') { ad.champ = t.value; ad.cat = null; ad.teamEdit = null; ad.gameEdit = null; ad.gen = null; rerender(); }
    if (t.dataset.gen && ad.gen) { ad.gen[t.dataset.gen] = t.value; if (t.dataset.gen === 'legs') rerender(); }
    if (t.id === 'restoreFile') { ad.restoreFile = t.files && t.files[0] || null; ad.armed = null; rerender(); }
    if (t.dataset.adrole && ad.userEdit) { ad.userEdit.role = t.value; ad.userEdit.name = val('uName'); if (ad.userEdit.isNew) ad.userEdit.user = val('uUser'); rerender(); }
  }
  function onInput(e) { const t = e.target; if (t.dataset && t.dataset.adpaste) ad.paste = t.value; if (t.dataset && t.dataset.gen && ad.gen) ad.gen[t.dataset.gen] = t.value; }
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);

  window.LP.admin = { view };
})();
