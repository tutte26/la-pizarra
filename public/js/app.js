/* La Pizarra — aplicación pública (etapa 1). */
(function () {
  'use strict';
  const E = window.LP.engine;
  const S = window.LP.store;
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const fmtDate = s => { const d = dt(s); return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MESES[d.getUTCMonth()]; };
  const fmtDateLong = s => { const d = dt(s); return ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES_L[d.getUTCMonth()]; };
  const fmtTime = t => { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12; return h + ':' + String(m).padStart(2, '0') + ' ' + ap; };
  const HANDS = { D: 'Derecha', Z: 'Zurda', A: 'Ambas' };

  const ui = { statsKind: 'bat', statsTeam: 'all', qual: true, sort: { bat: ['AVG', -1], pit: ['ERA', 1], fld: ['FPCT', -1] }, gameTab: {}, openInn: {}, playerCat: null };

  // ---------- Router ----------
  function parse() {
    let h = '';
    try { h = decodeURIComponent((location.hash || '').replace(/^#\/?/, '')); } catch (e) { h = ''; }
    const p = h.split('/').filter(Boolean);
    if (p[0] === 'c' && S.champ(p[1])) { const ch = S.champ(p[1]); const cat = ch.categories.find(c => c.id === p[2]) || ch.categories[0]; return { view: 'champ', champ: ch.id, cat: cat.id, tab: p[3] || 'resultados' }; }
    if (p[0] === 'j' && S.game(p.slice(1).join('/'))) return { view: 'game', id: p.slice(1).join('/') };
    if (p[0] === 'e' && S.team(p.slice(1).join('/'))) return { view: 'team', id: p.slice(1).join('/') };
    if (p[0] === 'p' && S.player(p[1])) return { view: 'player', id: p[1] };
    if (p[0] === 'envivo') return { view: 'live' };
    if (p[0] === 'campeonatos') return { view: 'champs' };
    if (p[0] === 'acceso') return { view: 'login' };
    if (p[0] === 'anotador') return { view: 'desk' };
    if (p[0] === 'admin') return { view: 'admin', tab: p[1] || 'campeonatos' };
    if (p[0] === 'tv' && S.game(p[1])) return { view: 'tv', id: p[1], mode: ['todo', 'marcador', 'pizarra'].includes(p[2]) ? p[2] : 'todo' };
    if (p[0] === 'transmision' && S.game(p[1])) return { view: 'cast', id: p[1] };
    if (p[0] === 'anotar' && S.game(p[1])) return { view: 'score', id: p[1], sub: p[2] || '' };
    return { view: 'home' };
  }
  let route = parse();
  const href = {
    champ: (c, cat, tab) => '#/c/' + c + '/' + cat + (tab ? '/' + tab : ''),
    game: id => '#/j/' + id, team: id => '#/e/' + id, player: id => '#/p/' + id,
  };
  window.addEventListener('hashchange', () => { route = parse(); render(); window.scrollTo(0, 0); });

  // ---------- Piezas comunes ----------
  const initials = name => name.replace(/\b(de|del|la|las|los|el)\b/gi, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const crest = (t, size) => `<span class="crest ${size || ''}" style="background:${esc(t.color)}" aria-hidden="true">${esc(t.abbr ? t.abbr.slice(0, 3) : initials(t.name))}</span>`;
  const champCrest = (c, size) => { const w = (c.short || '').split(' ')[0], t = /^[A-ZÁÉÍÓÚÑ]{2,5}$/.test(w) ? w : initials(c.short); return `<span class="crest ${size || ''}" style="background:${esc(c.color)}${t.length > 3 ? ';font-size:.78em;letter-spacing:-.02em' : ''}" aria-hidden="true">${esc(t)}</span>`; };
  const pLink = p => `<a href="${href.player(p)}">${esc(S.names(p))}</a>`;
  const catName = (champ, cat) => (S.cat(champ, cat) || {}).name || cat;
  const recordOf = teamId => { const r = S.teamRecord(teamId); return r ? r.JG + '-' + r.JP + (r.JE ? '-' + r.JE : '') : '0-0'; };

  function miniBases(st) {
    const on = i => (st.bases[i] ? ' class="on"' : '');
    return `<svg class="mini-bases" viewBox="0 0 30 22" aria-label="Corredores en base"><rect${on(1)} x="11" y="1" width="8" height="8" transform="rotate(45 15 5)"/><rect${on(0)} x="19" y="9" width="8" height="8" transform="rotate(45 23 13)"/><rect${on(2)} x="3" y="9" width="8" height="8" transform="rotate(45 7 13)"/></svg>`;
  }
  const outsDots = n => `<span class="outs" aria-label="${n} outs">${[0, 1, 2].map(i => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
  function statusChip(g, st) {
    if (g.status === 'live') return `<span class="chip live"><span class="live-dot"></span>En vivo · ${E.gameOver(st, S.cat(g.champ, g.cat)) ? 'terminado' : (st.half === 0 ? '▲' : '▼') + st.inning}</span>`;
    if (g.status === 'final') { const inn = playedInnings(g, st); const N = S.cat(g.champ, g.cat).innings; return `<span class="chip final">Final${inn !== N ? ' · ' + inn + ' inn' : ''}</span>`; }
    return `<span class="chip">${esc(fmtTime(g.time))}</span>`;
  }
  function playedInnings(g, st) {
    // innings jugados: si el home club no necesitó batear en el último, se cuenta igual
    const a = st.line.away.length, h = st.line.home.length;
    return Math.max(st.half === 0 && st.outs === 0 && !st.bases.some(Boolean) ? a - 1 : a, h);
  }

  function gameCard(g) {
    const A = S.team(g.away), H = S.team(g.home);
    const st = g.status !== 'scheduled' ? S.state(g) : null;
    const lost = side => st && g.status === 'final' && st.score[side] < st.score[side === 'away' ? 'home' : 'away'] ? ' lost' : '';
    return `<a class="card gcard${g.status === 'live' ? ' live' : ''}" href="${href.game(g.id)}">
      <div class="meta"><span>Juego ${g.num} · ${esc(catName(g.champ, g.cat))} · ${esc(fmtDate(g.date))}</span>${st ? statusChip(g, st) : `<span class="chip">${esc(fmtTime(g.time))}</span>`}</div>
      <div class="gteam${lost('away')}">${crest(A, 'sm')}<span class="nm">${esc(A.name)}</span><span class="sc">${st ? st.score.away : ''}</span></div>
      <div class="gteam${lost('home')}">${crest(H, 'sm')}<span class="nm">${esc(H.name)}</span><span class="sc">${st ? st.score.home : ''}</span></div>
      ${g.status === 'live' ? `<div class="mini-situ">${miniBases(st)}${outsDots(st.outs)}<span>Batea ${esc(S.short(st.batter))} · Cuenta ${st.balls}-${st.strikes}</span></div>` : g.status === 'scheduled' ? `<div class="mini-situ">${esc(g.stadium)}</div>` : ''}
    </a>`;
  }

  function resultRow(g) {
    const A = S.team(g.away), H = S.team(g.home);
    const st = g.status !== 'scheduled' ? S.state(g) : null;
    const lost = side => st && g.status === 'final' && st.score[side] < st.score[side === 'away' ? 'home' : 'away'] ? ' lost' : '';
    return `<a class="res-row" href="${href.game(g.id)}">
      <span class="n">N° ${g.num}</span>
      <span class="t a">${crest(A, 'xs')}<span>${esc(A.name)}</span></span>
      <span class="s a${lost('away')}">${st ? st.score.away : '–'}</span>
      <span class="s h${lost('home')}">${st ? st.score.home : '–'}</span>
      <span class="t h r"><span>${esc(H.name)}</span>${crest(H, 'xs')}</span>
      <span class="st">${st ? statusChip(g, st) : `<span class="chip">${esc(fmtTime(g.time))}</span>`}</span>
    </a>`;
  }

  // ---------- Inicio ----------
  function viewHome() {
    const champs = S.champs();
    const live = S.games({ status: 'live' });
    const finals = S.games({ status: 'final' }).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 6);
    const today = S.games().filter(g => g.date === S.today && g.status === 'scheduled').slice(0, 6);
    const nTeams = champs.reduce((n, c) => n + S.teams(c.id).length, 0);
    const nGames = S.games().filter(g => g.status !== 'scheduled').length;
    const nPlayers = champs.reduce((n, c) => n + S.teams(c.id).reduce((m, t) => m + (t.players || []).length, 0), 0);
    const fc = champs.find(c => S.games({ champ: c.id, status: 'final' }).length) || champs[0], fcat = fc && fc.categories[0];
    let h = `<section class="hero">
      <div><div class="eyebrow">Estadísticas de béisbol en vivo</div>
        <h1>Tu liga, <em>jugada</em> por jugada</h1>
        <p>Resultados, posiciones y estadísticas de cada pelotero, actualizadas en el momento en que el anotador sube la jugada.</p>
        <div class="row"><a class="btn primary" href="#/campeonatos">Ver campeonatos</a>${live.length ? `<a class="btn" href="#/envivo"><span class="live-dot"></span>Juego en vivo</a>` : ''}</div>
        <div class="hero-stats"><div>${champs.length}<span>Campeonatos</span></div><div>${nTeams}<span>Equipos</span></div><div>${nPlayers}<span>Peloteros</span></div><div>${nGames}<span>Juegos anotados</span></div></div>
      </div>
      <img class="logo" src="img/logo.png" alt="La Pizarra">
    </section>`;
    if (live.length) h += `<section class="stack"><div class="section-head"><h2><span class="live-dot"></span>En vivo ahora</h2></div><div class="grid game-grid">${live.map(gameCard).join('')}</div></section>`;
    h += champs.length ? `<section class="stack"><div class="section-head"><h2>Campeonatos activos</h2><a class="link" href="#/campeonatos">Ver todos</a></div><div class="grid champ-grid">${champs.map(champCard).join('')}</div></section>`
      : `<section class="card empty"><h3>Muy pronto</h3><p>Aquí aparecerán los campeonatos, los juegos en vivo y las estadísticas en cuanto se carguen.</p></section>`;
    if (today.length) h += `<section class="stack"><div class="section-head"><h2>Más tarde hoy</h2></div><div class="grid game-grid">${today.map(gameCard).join('')}</div></section>`;
    if (finals.length) h += `<section class="stack"><div class="section-head"><h2>Resultados recientes</h2></div><div class="grid game-grid">${finals.map(gameCard).join('')}</div></section>`;
    if (fc && fcat && finals.length) h += `<section class="stack"><div class="section-head"><div><div class="eyebrow">${esc(fc.short)} · ${esc(fcat.name)}</div><h2>Líderes</h2></div><a class="link" href="${href.champ(fc.id, fcat.id, 'lideres')}">Todos los líderes</a></div>${leadersGrid(fc.id, fcat.id, 4)}</section>`;
    return h;
  }
  function champCard(c) {
    const teams = S.teams(c.id).length;
    const played = S.games({ champ: c.id }).filter(g => g.status !== 'scheduled').length;
    const total = S.games({ champ: c.id }).length;
    return `<a class="card champ-card" href="${href.champ(c.id, c.categories[0].id)}">
      <header>${champCrest(c)}<div><h3>${esc(c.name)}</h3><span class="muted" style="font-size:13px">${esc(c.org)}</span></div></header>
      <div class="cats">${c.categories.map(k => `<span class="chip">${esc(k.name)}</span>`).join('')}</div>
      <div class="muted" style="font-size:13px">${teams} equipos · ${played} de ${total} juegos jugados · ${esc(c.phase)}</div>
    </a>`;
  }
  function viewChamps() {
    return `<div class="section-head"><h2>Campeonatos</h2></div>` + (S.champs().length ? `<div class="grid champ-grid">${S.champs().map(champCard).join('')}</div>` : `<div class="card empty"><h3>Todavía no hay campeonatos</h3><p>Muy pronto aparecerán aquí.</p></div>`);
  }
  function viewLive() {
    const live = S.games({ status: 'live' });
    const today = S.games().filter(g => g.date === S.today && g.status !== 'live').sort((a, b) => a.time.localeCompare(b.time));
    let h = `<div class="section-head"><div><div class="eyebrow">${esc(fmtDateLong(S.today))}</div><h2>Juegos de hoy</h2></div></div>`;
    if (live.length) h += `<section class="stack"><h3 class="date-head"><span class="live-dot"></span>En vivo</h3><div class="grid game-grid">${live.map(gameCard).join('')}</div></section>`;
    else h += `<div class="card empty"><h3>No hay juegos en vivo en este momento</h3><p>Cuando un anotador empiece un juego, aparecerá aquí con el marcador al instante.</p></div>`;
    if (today.length) h += `<section class="stack"><h3 class="date-head">Resto de la jornada</h3><div class="grid game-grid">${today.map(gameCard).join('')}</div></section>`;
    return h;
  }

  // ---------- Campeonato ----------
  const TABS = [['resultados', 'Resultados'], ['calendario', 'Calendario'], ['posiciones', 'Posiciones'], ['estadisticas', 'Estadísticas'], ['lideres', 'Líderes'], ['equipos', 'Equipos']];
  function rulesLine(cat) {
    const m = cat.mercy.map(x => `${x.diff} carreras después del ${x.after}°`).join(' o ');
    const ex = cat.extra.bases.map(b => ['', '1B', '2B', '3B'][b]).join(' y ');
    return `${cat.innings} innings${m ? ' · Nocaut: ' + m : ' · Sin nocaut'} · Extra innings: corredor${cat.extra.bases.length > 1 ? 'es' : ''} en ${ex} desde el ${cat.extra.from}°${{ dh: ' · Con bateador designado (DH)', ba: ' · Con bateador asignado (BA)', none: ' · Sin bateador extra' }[E.hitter(cat)]}${cat.pitchLimit ? ' · Límite de ' + cat.pitchLimit + ' lanzamientos' : ''}`;
  }
  function viewChamp() {
    const c = S.champ(route.champ), cat = S.cat(route.champ, route.cat);
    let h = `<section class="champ-head">
      <div class="title">${champCrest(c)}<div><div class="eyebrow">${esc(c.org)} · ${esc(c.phase)}</div><h1>${esc(c.name)}</h1></div></div>
      <div class="seg" role="tablist" aria-label="Categoría">${c.categories.map(k => `<a href="${href.champ(c.id, k.id, route.tab)}" aria-current="${k.id === cat.id}">${esc(k.name)}</a>`).join('')}</div>
      <div class="muted" style="font-size:13px"><b style="color:var(--heading)">${esc(cat.name)}</b> (${esc(cat.ages)}) · ${esc(rulesLine(cat))}</div>
      <nav class="tabs" aria-label="Secciones">${TABS.map(([k, l]) => `<a href="${href.champ(c.id, cat.id, k)}" aria-current="${route.tab === k}">${l}</a>`).join('')}</nav>
    </section>`;
    const fn = { resultados: tabResults, calendario: tabSchedule, posiciones: tabStandings, estadisticas: tabStats, lideres: tabLeaders, equipos: tabTeams }[route.tab] || tabResults;
    return h + fn(c, cat);
  }
  function groupByDate(games) {
    const m = new Map(); games.forEach(g => { if (!m.has(g.date)) m.set(g.date, []); m.get(g.date).push(g); }); return [...m.entries()];
  }
  function tabResults(c, cat) {
    const gs = S.games({ champ: c.id, cat: cat.id }).filter(g => g.status !== 'scheduled').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.num - a.num);
    if (!gs.length) return `<div class="card empty"><h3>Todavía no hay resultados</h3><p>Los juegos aparecerán aquí apenas el anotador los empiece.</p></div>`;
    return groupByDate(gs).map(([d, list]) => `<h3 class="date-head">${esc(fmtDateLong(d))}</h3><div class="card results" style="padding:0">${list.map(resultRow).join('')}</div>`).join('');
  }
  function tabSchedule(c, cat) {
    const gs = S.games({ champ: c.id, cat: cat.id }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return groupByDate(gs).map(([d, list]) => `<h3 class="date-head">Semana ${list[0].week} · ${esc(fmtDateLong(d))}</h3>
      <div class="tbl"><table class="data"><thead><tr><th class="l">N°</th><th class="l">Hora</th><th class="l">Visitante</th><th class="l">Home club</th><th class="l">Estadio</th><th>Estado</th></tr></thead><tbody>
      ${list.map(g => { const st = g.status !== 'scheduled' ? S.state(g) : null; const A = S.team(g.away), H = S.team(g.home);
        return `<tr><td class="l"><a href="${href.game(g.id)}">${g.num}</a></td><td class="l">${esc(fmtTime(g.time))}</td><td class="l"><span class="team-cell">${crest(A, 'xs')}<a href="${href.team(A.id)}">${esc(A.name)}</a></span></td><td class="l"><span class="team-cell">${crest(H, 'xs')}<a href="${href.team(H.id)}">${esc(H.name)}</a></span></td><td class="l muted">${esc(g.stadium)}</td>
        <td><a href="${href.game(g.id)}" style="text-decoration:none">${st ? statusChip(g, st) + ` <b class="num">${st.score.away}-${st.score.home}</b>` : '<span class="chip">Por jugar</span>'}</a></td></tr>`; }).join('')}
      </tbody></table></div>`).join('');
  }
  function tabStandings(c, cat) {
    return cat.groups.map(gr => {
      const rows = S.standings(c.id, cat.id, gr);
      return `<div class="stack">${cat.groups.length > 1 ? `<h3 class="date-head">Grupo ${esc(gr)}</h3>` : ''}
      <div class="tbl"><table class="data"><thead><tr><th class="l sticky">Equipo</th><th>JJ</th><th>JG</th><th>JP</th><th>JE</th><th>AVE</th><th>DIF</th><th>CA</th><th>CP</th><th>+/-</th><th>Racha</th><th>Últ. 10</th><th>Casa</th><th>Ruta</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr><td class="l sticky"><span class="team-cell"><span class="rk">${i + 1}</span>${crest(r.team, 'xs')}<a href="${href.team(r.team.id)}">${esc(r.team.name)}</a></span></td><td>${r.JJ}</td><td>${r.JG}</td><td>${r.JP}</td><td>${r.JE}</td><td><b>${E.fmtAvg(r.AVE)}</b></td><td>${r.DIF ? r.DIF.toFixed(1).replace('.0', '') : '—'}</td><td>${r.CA}</td><td>${r.CP}</td><td style="color:${r.DIFR > 0 ? 'var(--ok)' : r.DIFR < 0 ? 'var(--red)' : 'inherit'}">${r.DIFR > 0 ? '+' : ''}${r.DIFR}</td><td>${esc(r.RACHA || '—')}</td><td>${esc(r.U10)}</td><td>${r.casa[0]}-${r.casa[1]}</td><td>${r.ruta[0]}-${r.ruta[1]}</td></tr>`).join('')}
      </tbody></table></div></div>`;
    }).join('') + `<p class="legend">JJ jugados · JG ganados · JP perdidos · JE empatados · AVE promedio de ganados · DIF juegos detrás del líder · CA carreras anotadas · CP carreras permitidas · Racha G ganados / P perdidos seguidos. Desempate: average, ganados y diferencia de carreras.</p>`;
  }

  const BAT_COLS = [['JJ', 'G'], ['VB', 'AB'], ['CA', 'R'], ['HC', 'H'], ['H2', 'D'], ['H3', 'T'], ['HR', 'HR'], ['CI', 'RBI'], ['BB', 'BB'], ['GP', 'HBP'], ['SO', 'SO'], ['BR', 'SB'], ['OR', 'CS'], ['SH', 'SH'], ['SF', 'SF'], ['AL', 'PA'], ['AVE', 'AVG', E.fmtAvg], ['OBP', 'OBP', E.fmtAvg], ['SLG', 'SLG', E.fmtAvg], ['OPS', 'OPS', E.fmtAvg]];
  const PIT_COLS = [['JJ', 'G'], ['JI', 'GS'], ['JG', 'W'], ['JP', 'L'], ['JS', 'S'], ['IP', 'OUTS', E.fmtIP], ['VBC', 'AB'], ['HP', 'H'], ['CP', 'R'], ['CL', 'ER'], ['HR', 'HR'], ['BB', 'BB'], ['SO', 'SO'], ['GP', 'HBP'], ['WP', 'WP'], ['NL', 'NP'], ['AVE', 'OAVG', E.fmtAvg], ['EFE', 'ERA', E.fmt2], ['WHIP', 'WHIP', E.fmt2]];
  const FLD_COLS = [['JJ', 'G'], ['IJ', 'OUTSF', E.fmtIP], ['O', 'PO'], ['A', 'A'], ['E', 'E'], ['TL', 'TC'], ['DP', 'DP'], ['DPI', 'DPI'], ['PB', 'PB'], ['OR', 'CSD'], ['AVE', 'FPCT', E.fmtAvg]];
  const LOW_GOOD = ['ERA', 'WHIP', 'OAVG', 'E', 'R', 'ER', 'BB', 'H', 'L'];

  function statRows(c, cat, kind) {
    const agg = S.agg(c.id, cat.id);
    const src = kind === 'bat' ? agg.bat : kind === 'pit' ? agg.pit : agg.fld;
    const teamGames = {}; S.games({ champ: c.id, cat: cat.id }).filter(g => g.status !== 'scheduled').forEach(g => { teamGames[g.away] = (teamGames[g.away] || 0) + 1; teamGames[g.home] = (teamGames[g.home] || 0) + 1; });
    return Object.entries(src).map(([p, st]) => {
      const pl = S.player(p); const tg = teamGames[pl.team] || 0;
      const rates = kind === 'bat' ? E.batRates(st) : kind === 'pit' ? E.pitRates(st, cat.eraBase) : E.fldRates(st);
      const q = kind === 'bat' ? st.PA >= Math.round(tg * cat.qual.pa) && st.PA > 0 : kind === 'pit' ? st.OUTS >= Math.round(tg * cat.qual.ip * 3) && st.OUTS > 0 : st.G >= Math.ceil(tg * 0.67) && (st.PO + st.A + st.E) > 0;
      return { p, pl, team: S.team(pl.team), q, tg, ...st, ...rates };
    });
  }
  function tabStats(c, cat) {
    const kind = ui.statsKind;
    let rows = statRows(c, cat, kind);
    if (ui.statsTeam !== 'all') rows = rows.filter(r => r.team.id === ui.statsTeam);
    if (ui.qual) rows = rows.filter(r => r.q);
    const [key, dir] = ui.sort[kind];
    rows.sort((a, b) => { const x = a[key], y = b[key]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x - y) * dir || (b.PA || b.OUTS || 0) - (a.PA || a.OUTS || 0); });
    const cols = kind === 'bat' ? BAT_COLS : kind === 'pit' ? PIT_COLS : FLD_COLS;
    const teams = S.teams(c.id, cat.id).sort((a, b) => a.name.localeCompare(b.name));
    const crit = kind === 'bat' ? `${String(cat.qual.pa).replace('.', ',')} apariciones legales por juego de su equipo` : kind === 'pit' ? `${String(cat.qual.ip).replace('.', ',')} inning lanzado por juego de su equipo` : 'haber jugado el 67% de los juegos de su equipo';
    let h = `<div class="filters"><div class="seg" role="group" aria-label="Tipo de estadística">${[['bat', 'Bateo'], ['pit', 'Pitcheo'], ['fld', 'Fildeo']].map(([k, l]) => `<button data-kind="${k}" aria-pressed="${kind === k}">${l}</button>`).join('')}</div>
      <div class="row"><select class="input" id="statsTeam" aria-label="Equipo"><option value="all">Todos los equipos</option>${teams.map(t => `<option value="${esc(t.id)}" ${ui.statsTeam === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="Filtro"><button data-qual="1" aria-pressed="${ui.qual}">Clasificados</button><button data-qual="0" aria-pressed="${!ui.qual}">Todos</button></div></div></div>`;
    if (!rows.length) h += `<div class="card empty"><h3>Nadie cumple el mínimo todavía</h3><p>Toca «Todos» para ver a cada pelotero.</p></div>`;
    else h += `<div class="tbl"><table class="data"><thead><tr><th class="l sticky">${kind === 'pit' ? 'Lanzador' : 'Pelotero'}</th>${kind === 'fld' ? '<th class="l">Pos</th>' : ''}${cols.map(([l, k]) => `<th class="${key === k ? 'sorted' : ''}"><button data-sort="${k}" aria-label="Ordenar por ${l}">${l}${key === k ? (dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr><td class="l sticky">${pLink(r.p)}<span class="tm">${esc(r.team.abbr)}</span></td>${kind === 'fld' ? `<td class="l">${esc(r.pl.pos)}</td>` : ''}${cols.map(([l, k, f]) => `<td>${f ? f(r[k]) : (r[k] == null ? '—' : r[k])}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>`;
    h += `<p class="legend">Clasificados: ${crit}. ${kind === 'bat' ? 'JJ juegos · VB veces al bate · CA carreras anotadas · HC hits · H2 dobles · H3 triples · CI carreras impulsadas · GP golpeado · SO ponches · BR bases robadas · OR out robando · SH toque de sacrificio · SF elevado de sacrificio · AL apariciones legales.' : kind === 'pit' ? `JI juegos iniciados · JG/JP/JS ganados, perdidos y salvados · IP innings lanzados · VBC veces al bate en contra · HP hits permitidos · CP carreras permitidas · CL carreras limpias · NL número de lanzamientos · AVE promedio de los bateadores en contra · EFE carreras limpias por ${cat.eraBase} innings.` : 'IJ innings jugados · O outs · A asistencias · E errores · TL total de lances · DP doble plays · DPI doble plays iniciados · PB passed balls · OR outs robando (catcher).'}</p>`;
    return h;
  }
  const LEADERS = [
    ['bat', 'AVG', 'Average', E.fmtAvg, -1, true], ['bat', 'HR', 'Jonrones', null, -1], ['bat', 'RBI', 'Impulsadas', null, -1], ['bat', 'H', 'Hits', null, -1],
    ['bat', 'R', 'Carreras anotadas', null, -1], ['bat', 'SB', 'Bases robadas', null, -1], ['bat', 'OBP', 'En base (OBP)', E.fmtAvg, -1, true], ['bat', 'OPS', 'OPS', E.fmtAvg, -1, true],
    ['pit', 'ERA', 'Efectividad', E.fmt2, 1, true], ['pit', 'W', 'Ganados', null, -1], ['pit', 'SO', 'Ponches', null, -1], ['pit', 'S', 'Salvados', null, -1],
  ];
  function leadersGrid(champ, catId, limit) {
    const c = S.champ(champ), cat = S.cat(champ, catId);
    const rowsB = statRows(c, cat, 'bat'), rowsP = statRows(c, cat, 'pit');
    const list = LEADERS.slice(0, limit ? limit : LEADERS.length);
    return `<div class="grid leaders">${list.map(([kind, key, label, f, dir, needQual]) => {
      let rows = (kind === 'bat' ? rowsB : rowsP).filter(r => (!needQual || r.q) && r[key] != null && (dir > 0 || r[key] > 0));
      rows.sort((a, b) => (a[key] - b[key]) * dir);
      rows = rows.slice(0, 5);
      return `<div class="card leader-card"><h4>${label}</h4>${rows.length ? `<ol>${rows.map((r, i) => `<li><span class="pos">${i + 1}</span><span>${pLink(r.p)}<span class="tm">${esc(r.team.abbr)}</span></span><span class="v">${f ? f(r[key]) : r[key]}</span></li>`).join('')}</ol>` : '<p class="muted">Sin datos todavía.</p>'}</div>`;
    }).join('')}</div>`;
  }
  function tabLeaders(c, cat) { return leadersGrid(c.id, cat.id) + `<p class="legend">Average, OBP, OPS y efectividad solo incluyen a los clasificados.</p>`; }
  function tabTeams(c, cat) {
    const teams = S.teams(c.id, cat.id).sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="grid champ-grid">${teams.map(t => `<a class="card champ-card" href="${href.team(t.id)}"><header>${crest(t)}<div><h3>${esc(t.name)}</h3><span class="muted" style="font-size:13px">Grupo ${esc(t.group)} · Manager: ${esc(t.manager)}</span></div></header><div class="muted" style="font-size:13px">Récord <b style="color:var(--heading)">${recordOf(t.id)}</b> · ${t.players.length} peloteros</div></a>`).join('')}</div>`;
  }

  // ---------- Juego ----------
  function lineScore(g, st, cat) {
    const N = E.boardInnings(st, g.status === 'final', cat);
    const live = g.status === 'live';
    const last = st.log[st.log.length - 1];
    const xBottom = (g.status === 'final' || E.gameOver(st, cat)) && st.half === 1 && st.outs === 0 && !st.bases.some(Boolean) && last && last.sum;
    const cells = side => { let c = ''; for (let i = 0; i < N; i++) {
      let v = st.line[side][i]; const now = live && i === st.inning - 1 && side === st.offense;
      if (v === undefined) v = '';
      if (side === 'home' && xBottom && i === st.inning - 1) v = 'X';
      c += `<td${now ? ' class="now"' : ''}>${v}</td>`; } return c; };
    const A = S.team(g.away), H = S.team(g.home);
    let hd = ''; for (let i = 1; i <= N; i++) hd += `<th>${i}</th>`;
    return `<div class="linescore"><table><thead><tr><th></th>${hd}<th></th><th>C</th><th>H</th><th>E</th><th>QB</th></tr></thead><tbody>
      <tr><td class="tm">${esc(A.abbr)}</td>${cells('away')}<td class="gap"></td><td class="tot">${st.score.away}</td><td class="tot">${st.hits.away}</td><td class="tot">${st.errors.away}</td><td class="tot">${st.lob.away}</td></tr>
      <tr><td class="tm">${esc(H.abbr)}</td>${cells('home')}<td class="gap"></td><td class="tot">${st.score.home}</td><td class="tot">${st.hits.home}</td><td class="tot">${st.errors.home}</td><td class="tot">${st.lob.home}</td></tr>
    </tbody></table></div>`;
  }
  function fieldSVG(g, st) {
    const map = st.defMap[st.defense];
    const P = { 1: [180, 226], 2: [180, 292], 3: [258, 188], 4: [216, 148], 5: [102, 188], 6: [144, 148], 7: [76, 92], 8: [180, 58], 9: [284, 92] };
    const pill = (x, y, txt, cls) => { const w = Math.max(30, txt.length * 6 + 12); return `<g class="${cls}"><rect x="${x - w / 2}" y="${y - 9}" width="${w}" height="17" rx="8.5"/><text x="${x}" y="${y + 3.6}" text-anchor="middle">${esc(txt)}</text></g>`; };
    let labels = '';
    Object.entries(P).forEach(([n, [x, y]]) => { const p = map[n]; if (p) labels += pill(x, y, (S.player(p).num + ' ' + S.lastName(p).split(' ')[0]), 'fl'); });
    const R = [[262, 230], [180, 128], [98, 230]];
    st.bases.forEach((r, i) => { if (r) labels += pill(R[i][0], R[i][1], S.lastName(r.p).split(' ')[0], 'rn'); });
    if (st.batter) labels += pill(116, 268, '▶ ' + S.lastName(st.batter).split(' ')[0], 'rn bt');
    const on = i => (st.bases[i] ? ' on' : '');
    return `<svg class="field" viewBox="0 0 360 306" role="img" aria-label="Defensa en el campo y corredores">
      <path class="grass" d="M180 300 L18 138 A 230 230 0 0 1 342 138 Z"/>
      <path class="dirt" d="M180 286 L100 206 Q180 104 260 206 Z"/>
      <path class="grass2" d="M180 252 L224 208 L180 164 L136 208 Z"/>
      <path class="chalk" d="M180 262 L24 106 M180 262 L336 106"/>
      <circle class="dirt" cx="180" cy="208" r="9"/>
      <rect class="bag${on(0)}" x="225" y="201" width="12" height="12" transform="rotate(45 231 207)"/>
      <rect class="bag${on(1)}" x="174" y="152" width="12" height="12" transform="rotate(45 180 158)"/>
      <rect class="bag${on(2)}" x="123" y="201" width="12" height="12" transform="rotate(45 129 207)"/>
      <path class="bag" d="M174 258 h12 v5 l-6 6 l-6 -6 z"/>
      ${labels}
    </svg>`;
  }
  function batLine(st, p) { const b = st.bat[p]; if (!b || !b.PA) return 'primer turno del juego'; const x = [b.H + '-' + b.AB]; if (b.HR) x.push(b.HR + ' HR'); if (b.RBI) x.push(b.RBI + ' CI'); if (b.BB) x.push(b.BB + ' BB'); if (b.SO) x.push(b.SO + ' SO'); return 'Hoy: ' + x.join(', '); }
  function pitLine(st, p) { const x = st.pit[p]; if (!x) return ''; return `${E.fmtIP(x.OUTS)} IP · ${x.H} HP · ${x.R} CP · ${x.SO} SO · ${x.BB} BB · ${x.NP} lanzamientos (${x.STR} strikes)`; }
  function seasonBat(g, p) { const a = S.agg(g.champ, g.cat).bat[p]; if (!a) return ''; const r = E.batRates(a); return `AVE ${E.fmtAvg(r.AVG)} · OPS ${E.fmtAvg(r.OPS)} · HR ${a.HR}`; }
  function seasonPit(g, p) { const a = S.agg(g.champ, g.cat).pit[p]; if (!a) return ''; const r = E.pitRates(a, S.cat(g.champ, g.cat).eraBase); return `EFE ${E.fmt2(r.ERA)} · WHIP ${E.fmt2(r.WHIP)}`; }

  function viewGame() {
    const g = S.game(route.id), cat = S.cat(g.champ, g.cat), c = S.champ(g.champ);
    const A = S.team(g.away), H = S.team(g.home);
    const st = g.status !== 'scheduled' ? S.state(g) : null;
    const tab = ui.gameTab[g.id] || (g.status === 'scheduled' ? 'prev' : 'pbp');
    const lost = side => st && g.status === 'final' && st.score[side] < st.score[side === 'away' ? 'home' : 'away'] ? 'lost' : '';
    let h = `<div class="row" style="justify-content:space-between"><a class="link" href="${href.champ(c.id, cat.id, 'resultados')}">← ${esc(c.short)} · ${esc(cat.name)}</a></div>
    <section class="board">
      <div class="board-top"><span>Juego N° ${g.num} · ${esc(fmtDateLong(g.date))} · ${esc(fmtTime(g.time))} · ${esc(g.stadium)}</span>${st ? statusChip(g, st) : '<span class="chip">Por jugar</span>'}</div>
      <div class="board-teams">
        <a class="board-team" href="${href.team(A.id)}" style="text-decoration:none">${crest(A)}<div class="nm">${esc(A.name)}<div class="rec">Visitante · ${recordOf(A.id)}</div></div></a>
        <div class="board-score">${st ? `<span class="${lost('away')}">${st.score.away}</span><span class="dash">–</span><span class="${lost('home')}">${st.score.home}</span>` : '<span class="dash">vs</span>'}</div>
        <a class="board-team h" href="${href.team(H.id)}" style="text-decoration:none">${crest(H)}<div class="nm">${esc(H.name)}<div class="rec">Home club · ${recordOf(H.id)}</div></div></a>
      </div>
      ${st ? lineScore(g, st, cat) : ''}
      ${st && g.status === 'final' && st.decisions ? decisionsLine(g, st) : ''}
    </section>`;
    if (g.status === 'live') h += gameday(g, st);
    const tabs = g.status === 'scheduled' ? [['prev', 'Previa']] : [['pbp', 'Jugada a jugada'], ['box', 'Box score']].concat(g.news && g.status === 'final' ? [['news', 'Crónica']] : []);
    h += `<div class="row" style="justify-content:flex-end"><a class="link" href="#/transmision/${esc(g.id)}">Gráficos para la transmisión →</a></div>`;
    h += `<nav class="tabs" aria-label="Vista del juego">${tabs.map(([k, l]) => `<button data-gtab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</nav>`;
    if (tab === 'pbp' && st) h += pbp(g, st);
    else if (tab === 'box' && st) h += boxScore(g, st, cat);
    else if (tab === 'news') h += `<article class="card"><p class="news">${esc(g.news)}</p></article>`;
    else h += preview(g, cat);
    return h;
  }
  function decisionsLine(g, st) {
    const d = st.decisions; const agg = S.agg(g.champ, g.cat).pit;
    const rec = p => { const a = agg[p]; return a ? ` (${a.W}-${a.L})` : ''; };
    const parts = [];
    if (d.W) parts.push(`<b>G:</b> ${esc(S.names(d.W))}${rec(d.W)}`);
    if (d.L) parts.push(`<b>P:</b> ${esc(S.names(d.L))}${rec(d.L)}`);
    if (d.S) parts.push(`<b>S:</b> ${esc(S.names(d.S))} (${agg[d.S] ? agg[d.S].S : 1})`);
    const why = g.endReason === 'mercy' ? 'Terminó por nocaut.' : g.endReason === 'walkoff' ? 'Dejado en el terreno.' : '';
    return `<div style="font-size:14px;color:#dfe6f5;text-align:center">${parts.join(' &nbsp;·&nbsp; ')}${why ? ' &nbsp;·&nbsp; ' + why : ''}</div>`;
  }
  function gameday(g, st) {
    const last = [...st.log].reverse().find(l => !l.sum && !l.info);
    const offT = S.team(g[st.offense]);
    return `<section class="gameday">
      <div class="card field-card stack">${fieldSVG(g, st)}${last ? `<div class="last-play"><span class="eyebrow" style="display:block;margin-bottom:2px">Última jugada</span>${esc(last.text)}</div>` : ''}</div>
      <div class="card duel">
        <div class="count-row"><span class="inn">${E.gameOver(st, S.cat(g.champ, g.cat)) ? 'Juego terminado' : (st.half === 0 ? '▲ Alto' : '▼ Bajo') + ' del ' + st.inning + '°'}</span>
          <div class="count"><span class="b">B ${[0, 1, 2].map(i => `<i class="${i < st.balls ? 'on' : ''}"></i>`).join('')}</span><span class="s">S ${[0, 1].map(i => `<i class="${i < st.strikes ? 'on' : ''}"></i>`).join('')}</span><span class="o">O ${[0, 1].map(i => `<i class="${i < st.outs ? 'on' : ''}"></i>`).join('')}</span></div></div>
        <div class="pcard"><span class="lab">Lanza</span><span class="who">${st.curPitcher ? pLink(st.curPitcher) : '—'} <span class="muted" style="font-weight:500;font-size:13px">#${st.curPitcher ? S.player(st.curPitcher).num : ''} · ${st.curPitcher ? HANDS[S.player(st.curPitcher).throws] : ''}</span></span><span class="line">${esc(pitLine(st, st.curPitcher))}<br>${esc(seasonPit(g, st.curPitcher))}</span></div>
        <div class="pcard"><span class="lab red">Al bate</span><span class="who">${st.batter ? pLink(st.batter) : '—'} <span class="muted" style="font-weight:500;font-size:13px">${esc(offT.abbr)} · #${st.batter ? S.player(st.batter).num : ''} · batea ${st.batter ? HANDS[S.player(st.batter).bats].toLowerCase() : ''}</span></span><span class="line">${esc(batLine(st, st.batter))}<br>${esc(seasonBat(g, st.batter))}</span></div>
        <div><div class="eyebrow" style="margin-bottom:6px">Secuencia de lanzamientos</div><div class="pitches">${st.seq.length ? st.seq.map(k => `<span class="pitch ${k}">${E.PITCH[k]}</span>`).join('') : '<span class="muted" style="font-size:13px">Esperando el primer lanzamiento.</span>'}</div></div>
        <div class="next-up"><div><span class="muted">En el círculo de espera</span><b>${st.onDeck ? esc(S.names(st.onDeck)) : '—'}</b>${st.onDeck ? esc(seasonBat(g, st.onDeck)) : ''}</div><div><span class="muted">Siguiente bateador</span><b>${st.inHole ? esc(S.names(st.inHole)) : '—'}</b>${st.inHole ? esc(seasonBat(g, st.inHole)) : ''}</div></div>
      </div>
    </section>`;
  }
  function pbp(g, st) {
    const byInn = new Map();
    st.log.forEach(l => { const k = l.inning; if (!byInn.has(k)) byInn.set(k, [[], []]); byInn.get(k)[l.half].push(l); });
    let inns = [...byInn.keys()].sort((a, b) => a - b);
    if (g.status === 'live') inns = inns.reverse();
    const open = ui.openInn[g.id] || (ui.openInn[g.id] = new Set([g.status === 'live' ? st.inning : 1]));
    const A = S.team(g.away), H = S.team(g.home);
    const sumOf = (inn, side) => { const v = st.line[side][inn - 1]; return v == null ? '' : v; };
    if (!inns.length) return `<div class="card empty"><h3>El juego está por empezar</h3><p>Las jugadas aparecerán aquí una por una.</p></div>`;
    return `<div class="stack">${inns.map(inn => {
      const [top, bot] = byInn.get(inn);
      const half = (list, team, label) => list.length ? `<div class="pbp-half"><h5>${label} · ${esc(team.name)}</h5><ul class="pbp-list">${(g.status === 'live' ? list.slice().reverse() : list).map(l => `<li class="${l.sum ? 'sum' : l.info ? 'info' : ''}"><span>${esc(l.text)}${l.pitches && l.pitches.length ? `<span class="seqs">${l.pitches.map(k => `<span>${{ B: 'B', S: 'S', C: 'C', F: 'F', X: 'X', H: 'GP' }[k]}</span>`).join('')}</span>` : ''}</span><span class="runs">${l.runs ? '+' + l.runs : ''}</span></li>`).join('')}</ul></div>` : '';
      return `<details class="pbp-inning" data-inn="${inn}" ${open.has(inn) ? 'open' : ''}><summary>Inning ${inn}<span class="sumline">${esc(A.abbr)} ${sumOf(inn, 'away')} · ${esc(H.abbr)} ${sumOf(inn, 'home')}</span></summary>${g.status === 'live' ? half(bot, H, 'Bajo') + half(top, A, 'Alto') : half(top, A, 'Alto') + half(bot, H, 'Bajo')}</details>`;
    }).join('')}<p class="legend">Lanzamientos: B bola · S strike tirándole · C strike cantado · F foul · X en juego · GP golpeado.</p></div>`;
  }
  function boxScore(g, st, cat) {
    const agg = S.agg(g.champ, g.cat);
    const sides = ['away', 'home'];
    let h = '';
    sides.forEach(side => {
      const T = S.team(g[side]);
      const starters = (g.lineups[side] || []).map(x => x.p);
      const order = st.appeared[side].slice().sort((a, b) => {
        const sa = st.subsOf[a] ? st.subsOf[a].slot : starters.indexOf(a), sb = st.subsOf[b] ? st.subsOf[b].slot : starters.indexOf(b);
        return sa - sb || (st.subsOf[a] ? 1 : 0) - (st.subsOf[b] ? 1 : 0);
      });
      const tot = { AB: 0, R: 0, H: 0, RBI: 0, BB: 0, SO: 0 };
      const posOf = p => { const s0 = (g.lineups[side] || []).find(x => x.p === p); const cur = st.lineup[side].find(x => x.p === p); return E.posLabel((s0 && s0.pos) || (cur && cur.pos), cat) || (st.subsOf[p] ? (st.subsOf[p].k === 'bat' ? 'BE' : st.subsOf[p].k === 'run' ? 'CE' : '') : ''); };
      h += `<div class="box-team">${crest(T, 'sm')}<h3>${esc(T.name)}</h3></div>
      <div class="tbl"><table class="data"><thead><tr><th class="l sticky">Bateador</th><th class="l">Pos</th><th>VB</th><th>CA</th><th>HC</th><th>CI</th><th>BB</th><th>SO</th><th>AVE</th></tr></thead><tbody>
      ${order.map(p => { const b = st.bat[p] || E.emptyBat(); Object.keys(tot).forEach(k => tot[k] += b[k]); const s0 = agg.bat[p]; const sub = st.subsOf[p];
        return `<tr><td class="l sticky">${sub ? '&nbsp;&nbsp;' : ''}${pLink(p)}</td><td class="l">${esc(posOf(p))}</td><td>${b.AB}</td><td>${b.R}</td><td>${b.H}</td><td>${b.RBI}</td><td>${b.BB}</td><td>${b.SO}</td><td>${s0 ? E.fmtAvg(E.batRates(s0).AVG) : '—'}</td></tr>`; }).join('')}
      <tr class="total"><td class="l sticky">Totales</td><td></td><td>${tot.AB}</td><td>${tot.R}</td><td>${tot.H}</td><td>${tot.RBI}</td><td>${tot.BB}</td><td>${tot.SO}</td><td></td></tr></tbody></table></div>
      <div class="tbl" style="margin-top:10px"><table class="data"><thead><tr><th class="l sticky">Lanzador</th><th>IP</th><th>HP</th><th>CP</th><th>CL</th><th>BB</th><th>SO</th><th>HR</th><th>NL</th><th>EFE</th></tr></thead><tbody>
      ${st.pitchersUsed[side].map(p => { const x = st.pit[p] || E.emptyPit(); const d = st.decisions || {}; const tag = d.W === p ? '<span class="dec W">G</span>' : d.L === p ? '<span class="dec L">P</span>' : d.S === p ? '<span class="dec S">S</span>' : ''; const s0 = agg.pit[p];
        return `<tr><td class="l sticky">${pLink(p)}${tag}</td><td>${E.fmtIP(x.OUTS)}</td><td>${x.H}</td><td>${x.R}</td><td>${x.ER}</td><td>${x.BB}</td><td>${x.SO}</td><td>${x.HR}</td><td>${x.NP}</td><td>${s0 ? E.fmt2(E.pitRates(s0, cat.eraBase).ERA) : '—'}</td></tr>`; }).join('')}
      </tbody></table></div>`;
    });
    // sumario
    const list = (side, key, fmt) => st.appeared[side].concat(st.pitchersUsed[side]).filter((v, i, a) => a.indexOf(v) === i).map(p => ({ p, v: (fmt === 'pit' ? st.pit[p] : fmt === 'fld' ? st.fld[p] : st.bat[p]) })).filter(x => x.v && x.v[key]).map(x => S.lastName(x.p) + (x.v[key] > 1 ? ' ' + x.v[key] : '')).join(', ');
    const items = [['H2', 'D'], ['H3', 'T'], ['HR', 'HR'], ['CI', 'RBI'], ['SH', 'SH'], ['SF', 'SF'], ['BR', 'SB'], ['OR', 'CS'], ['GP', 'HBP'], ['BD', 'GIDP']];
    let sum = '';
    sides.forEach(side => {
      const T = S.team(g[side]);
      const parts = items.map(([lab, key]) => { const v = list(side, key, 'bat'); return v ? `<div><b>${lab}</b>${esc(v)}</div>` : ''; }).join('');
      const e = list(side, 'E', 'fld'), wp = list(side, 'WP', 'pit'), bk = list(side, 'BK', 'pit'), pb = list(side, 'PB', 'fld');
      sum += `<div class="stack" style="gap:6px"><h4 style="font-size:16px;font-weight:800;text-transform:uppercase">${esc(T.name)}</h4><div class="sumario">${parts}${e ? `<div><b>E</b>${esc(e)}</div>` : ''}${st.dps[side].length ? `<div><b>DP</b>${esc(st.dps[side].join(', '))}</div>` : ''}${wp ? `<div><b>WP</b>${esc(wp)}</div>` : ''}${bk ? `<div><b>BK</b>${esc(bk)}</div>` : ''}${pb ? `<div><b>PB</b>${esc(pb)}</div>` : ''}<div><b>QB</b>${st.lob[side]}</div>${st.tieRunners[side] ? `<div><b>Corredores colocados en extra innings</b>${st.tieRunners[side]}</div>` : ''}</div></div>`;
    });
    h += `<section class="card stack"><div class="eyebrow">Sumario</div>${sum}<p class="legend">H2 dobles · H3 triples · CI impulsadas · SH y SF sacrificios · BR bases robadas · OR out robando · GP golpeados · BD batea para doble play · E errores · DP doble plays · WP wild pitches · BK balks · PB passed balls · QB quedados en base.</p></section>`;
    const m = g.meta || {}; const u = m.umps || {}; const sc = m.scorers || {};
    h += `<section class="card stack"><div class="eyebrow">Datos técnicos</div><div class="tech">
      <div><span>Estadio</span><b>${esc(g.stadium)}</b></div><div><span>Inicio</span><b>${esc(fmtTime(m.start))}</b></div><div><span>Final</span><b>${m.end ? esc(fmtTime(m.end)) : 'En juego'}</b></div><div><span>Duración</span><b>${esc(m.duration || '—')}</b></div>
      <div><span>Árbitro principal</span><b>${esc(u.ppal || '—')}</b></div><div><span>Árbitro de 1B</span><b>${esc(u.b1 || '—')}</b></div><div><span>Árbitro de 2B</span><b>${esc(u.b2 || '—')}</b></div><div><span>Árbitro de 3B</span><b>${esc(u.b3 || '—')}</b></div>
      <div><span>Anotador oficial</span><b>${esc(sc.oficial || '—')}</b></div><div><span>Anotador auxiliar</span><b>${esc(sc.auxiliar || '—')}</b></div></div>`;
    if (g.status === 'final') { const pr = E.proof(st); const ok = pr.away.ok && pr.home.ok; h += `<div class="proof${ok ? '' : ' bad'}">${ok ? '✓' : '!'} <span>${ok ? 'Box score cuadrado según la Regla 9.03(c): las apariciones de cada equipo coinciden con sus carreras, quedados en base y outs de la defensa contraria.' : 'El box score no cuadra. El anotador debe revisar el juego.'}</span></div>`; }
    h += `</section>`;
    return h;
  }
  function preview(g, cat) {
    const A = S.team(g.away), H = S.team(g.home);
    const ra = S.teamRecord(A.id), rh = S.teamRecord(H.id);
    const line = (t, r) => `<div class="card stack"><div class="row">${crest(t)}<div><h3 style="font-size:22px">${esc(t.name)}</h3><span class="muted">Récord ${r ? r.JG + '-' + r.JP : '0-0'} · Racha ${r && r.RACHA ? r.RACHA : '—'} · Manager ${esc(t.manager)}</span></div></div><a class="link" href="${href.team(t.id)}">Ver roster y estadísticas →</a></div>`;
    return `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">${line(A, ra)}${line(H, rh)}</div>
    <div class="card"><div class="tech"><div><span>Fecha</span><b>${esc(fmtDateLong(g.date))}</b></div><div><span>Hora</span><b>${esc(fmtTime(g.time))}</b></div><div><span>Estadio</span><b>${esc(g.stadium)}</b></div><div><span>Reglas</span><b>${esc(cat.innings)} innings${{ dh: ', con bateador designado (DH)', ba: ', con bateador asignado (BA)', none: '' }[E.hitter(cat)]}</b></div></div></div>`;
  }

  // ---------- Gráficos para la transmisión ----------
  function viewCast() {
    const g = S.game(route.id), A = S.team(g.away), H = S.team(g.home);
    const base = location.href.split('#')[0];
    const modes = [['todo', 'Completo', 'Marcador, pitcher, tarjeta del bateador, última jugada y pizarra al final de cada inning.'], ['marcador', 'Solo marcador', 'El marcador compacto en la esquina, nada más.'], ['pizarra', 'Pizarra fija', 'Marcador y la pizarra por innings siempre visible abajo.']];
    return `<a class="link" href="${href.game(g.id)}">← Juego ${g.num}</a>
      <section class="card stack"><div class="eyebrow">Gráficos para la transmisión</div><h2 style="font-size:28px;font-weight:800;font-style:italic;text-transform:uppercase">${esc(A.name)} vs ${esc(H.name)}</h2>
      <p class="muted" style="margin:0">Pon estos gráficos encima del video en OBS, Streamlabs o vMix. Tienen el fondo transparente y se actualizan solos con cada jugada que sube el anotador.</p></section>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">${modes.map(([k, l, d]) => { const url = base + '#/tv/' + g.id + (k === 'todo' ? '' : '/' + k); return `<section class="card stack"><h3 style="font-size:20px;font-weight:800">${l}</h3><p class="muted" style="margin:0;font-size:14px">${d}</p><code class="url-box">${esc(url)}</code><div class="row"><button class="btn sm navy" data-copy="${esc(url)}">Copiar dirección</button><a class="btn sm" href="#/tv/${esc(g.id)}${k === 'todo' ? '' : '/' + k}" target="_blank" rel="noopener">Ver ↗</a></div></section>`; }).join('')}</div>
      <section class="card stack"><div class="eyebrow">Cómo ponerlo en OBS</div><ol class="steps"><li>En OBS, en «Fuentes», toca <b>+</b> y escoge <b>Navegador</b>.</li><li>Pega la dirección que copiaste. Si usas la carpeta en tu computadora, marca «Archivo local» y escoge <b>index.html</b>; después agrega al final <b>#/tv/${esc(g.id)}</b>.</li><li>Pon el ancho en <b>1920</b> y el alto en <b>1080</b>.</li><li>Acomoda la fuente encima de la cámara. El fondo ya es transparente.</li></ol>
      <p class="legend" style="margin:0">${S.online ? 'El marcador cambia al instante con cada jugada que sube el anotador desde su teléfono, aunque esté en otro lugar.' : 'Esta versión de demostración solo comparte datos entre pestañas del mismo navegador. En la versión en línea, el marcador del stream cambia con lo que anotas en el teléfono.'}</p></section>`;
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (!b) return; const txt = b.dataset.copy; const ok = () => toast('Dirección copiada.'); try { navigator.clipboard.writeText(txt).then(ok, () => { selectUrl(b); }); } catch (er) { selectUrl(b); } });
  function selectUrl(b) { const code = b.closest('.card').querySelector('.url-box'); if (!code) return; const r = document.createRange(); r.selectNodeContents(code); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); toast('Selecciona y copia la dirección.'); }

  // ---------- Equipo ----------
  function viewTeam() {
    const t = S.team(route.id), c = S.champ(t.champ), cat = S.cat(t.champ, t.cat);
    const r = S.teamRecord(t.id);
    const agg = S.agg(t.champ, t.cat);
    const games = S.games({ team: t.id }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const players = t.players.map(id => S.player(id)).filter(p => p && !p.inactive).sort((a, b) => (a.pos === 'P') - (b.pos === 'P') || a.num - b.num);
    let h = `<a class="link" href="${href.champ(c.id, cat.id, 'equipos')}">← ${esc(c.short)} · ${esc(cat.name)}</a>
    <section class="profile">${crest(t)}<div style="flex:1;min-width:200px"><div class="eyebrow">${esc(cat.name)} · Grupo ${esc(t.group)}</div><h1>${esc(t.name)}</h1><div class="facts"><span>Récord <b>${r ? r.JG + '-' + r.JP : '0-0'}</b></span><span>AVE <b>${r ? E.fmtAvg(r.AVE) : '—'}</b></span><span>Carreras <b>${r ? r.CA + '-' + r.CP : '—'}</b></span><span>Manager <b>${esc(t.manager)}</b></span></div></div></section>
    <section class="stack"><div class="section-head"><h2>Roster</h2></div>
    ${E.rosterGroups(players).map(gr => { const pit = gr.key === 'p'; return `<h3 class="roster-sec">${esc(gr.label)} <span>${gr.list.length}</span></h3><div class="tbl"><table class="data"><thead><tr><th class="l">#</th><th class="l sticky">Pelotero</th>${pit ? '' : '<th class="l">Pos</th>'}<th class="c">B/L</th><th>JJ</th>${pit ? '<th>G-P</th><th>EFE</th><th>IP</th><th>SO</th><th>BB</th>' : '<th>VB</th><th>H</th><th>AVE</th><th>HR</th><th>CI</th>'}</tr></thead><tbody>
    ${gr.list.map(p => { const b = agg.bat[p.id], x = agg.pit[p.id]; const jj = Math.max(b ? b.G : 0, x ? x.G : 0); return pit
      ? `<tr><td class="l rk">${esc(p.num)}</td><td class="l sticky">${pLink(p.id)}</td><td class="c">${p.bats}/${p.throws}</td><td>${jj}</td><td>${x ? x.W + '-' + x.L : '—'}</td><td>${x ? E.fmt2(E.pitRates(x, cat.eraBase).ERA) : '—'}</td><td>${x ? E.fmtIP(x.OUTS) : '—'}</td><td>${x ? x.SO : '—'}</td><td>${x ? x.BB : '—'}</td></tr>`
      : `<tr><td class="l rk">${esc(p.num)}</td><td class="l sticky">${pLink(p.id)}</td><td class="l">${esc(p.pos)}</td><td class="c">${p.bats}/${p.throws}</td><td>${jj}</td><td>${b ? b.AB : '—'}</td><td>${b ? b.H : '—'}</td><td>${b ? E.fmtAvg(E.batRates(b).AVG) : '—'}</td><td>${b ? b.HR : '—'}</td><td>${b ? b.RBI : '—'}</td></tr>`; }).join('')}
    </tbody></table></div>`; }).join('')}
    <p class="legend">B/L: batea / lanza (D derecha, Z zurdo, A ambas manos).</p></section>
    <section class="stack"><div class="section-head"><h2>Juegos</h2></div><div class="card results" style="padding:0">${games.map(resultRow).join('')}</div></section>`;
    return h;
  }

  // ---------- Pelotero ----------
  function viewPlayer() {
    const p = S.player(route.id), t = S.team(p.team), c = S.champ(t.champ), cat = S.cat(t.champ, t.cat);
    const agg = S.agg(t.champ, t.cat);
    const b = agg.bat[p.id], x = agg.pit[p.id], f = agg.fld[p.id];
    let h = `<a class="link" href="${href.team(t.id)}">← ${esc(t.name)}</a>
    <section class="profile"><span class="jersey" style="background:${esc(t.color)}">${p.num}</span><div style="flex:1;min-width:200px"><div class="eyebrow">${esc(c.short)} · ${esc(cat.name)}</div><h1>${esc(p.name)}</h1>
    <div class="facts"><span>Equipo <b><a href="${href.team(t.id)}" style="text-decoration:none">${esc(t.name)}</a></b></span><span>Posición <b>${esc(p.pos)}</b></span><span>Batea <b>${HANDS[p.bats]}</b></span><span>Lanza <b>${HANDS[p.throws]}</b></span></div></div></section>`;
    if (b && b.PA) {
      const r = E.batRates(b);
      h += `<section class="stack"><div class="section-head"><h2>Bateo</h2></div><div class="statline">${[['AVE', E.fmtAvg(r.AVG)], ['OBP', E.fmtAvg(r.OBP)], ['SLG', E.fmtAvg(r.SLG)], ['OPS', E.fmtAvg(r.OPS)], ['HR', b.HR], ['CI', b.RBI], ['CA', b.R], ['BR', b.SB]].map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join('')}</div>
      <div class="tbl"><table class="data"><thead><tr>${BAT_COLS.map(([l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody><tr>${BAT_COLS.map(([l, k, fm]) => { const v = k in r ? r[k] : b[k]; return `<td>${fm ? fm(v) : v}</td>`; }).join('')}</tr></tbody></table></div></section>`;
    }
    if (x && (x.OUTS || x.BF)) {
      const r = E.pitRates(x, cat.eraBase);
      h += `<section class="stack"><div class="section-head"><h2>Pitcheo</h2></div><div class="statline">${[['EFE', E.fmt2(r.ERA)], ['G-P', x.W + '-' + x.L], ['JS', x.S], ['IP', E.fmtIP(x.OUTS)], ['SO', x.SO], ['WHIP', E.fmt2(r.WHIP)]].map(([l, v]) => `<div><span>${l}</span><b>${v}</b></div>`).join('')}</div>
      <div class="tbl"><table class="data"><thead><tr>${PIT_COLS.map(([l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody><tr>${PIT_COLS.map(([l, k, fm]) => { const v = k in r ? r[k] : x[k]; return `<td>${fm ? fm(v) : v}</td>`; }).join('')}</tr></tbody></table></div></section>`;
    }
    if (f && (f.PO + f.A + f.E)) {
      const r = E.fldRates(f);
      h += `<section class="stack"><div class="section-head"><h2>Fildeo</h2></div><div class="tbl"><table class="data"><thead><tr>${FLD_COLS.map(([l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody><tr>${FLD_COLS.map(([l, k, fm]) => { const v = k in r ? r[k] : f[k]; return `<td>${fm ? fm(v) : v}</td>`; }).join('')}</tr></tbody></table></div></section>`;
    }
    const logs = Object.values(agg.logs[p.id] || {}).sort((a, b2) => (b2.g.date + b2.g.time).localeCompare(a.g.date + a.g.time));
    if (logs.length) {
      h += `<section class="stack"><div class="section-head"><h2>Juego por juego</h2></div><div class="tbl"><table class="data"><thead><tr><th class="l">Fecha</th><th class="l">Rival</th><th class="l">Resultado</th><th class="l">Bateo</th><th class="l">Pitcheo</th></tr></thead><tbody>
      ${logs.map(l => { const g = l.g, st = S.state(g); const home = g.home === t.id; const opp = S.team(home ? g.away : g.home); const my = st.score[home ? 'home' : 'away'], ot = st.score[home ? 'away' : 'home'];
        const res = g.status === 'live' ? 'En vivo ' + my + '-' + ot : (my > ot ? 'G ' : my < ot ? 'P ' : 'E ') + my + '-' + ot;
        const bt = l.bat && l.bat.PA ? `${l.bat.H}-${l.bat.AB}${l.bat.HR ? ', ' + l.bat.HR + ' HR' : ''}${l.bat.RBI ? ', ' + l.bat.RBI + ' CI' : ''}${l.bat.BB ? ', ' + l.bat.BB + ' BB' : ''}${l.bat.SB ? ', ' + l.bat.SB + ' BR' : ''}` : '—';
        const pt = l.pit ? `${E.fmtIP(l.pit.OUTS)} IP, ${l.pit.H} HP, ${l.pit.ER} CL, ${l.pit.SO} SO, ${l.pit.NP} NL${l.pit.W ? ' · G' : l.pit.L ? ' · P' : l.pit.S ? ' · S' : ''}` : '—';
        return `<tr><td class="l"><a href="${href.game(g.id)}">${esc(fmtDate(g.date))}</a></td><td class="l">${home ? 'vs' : 'en'} ${esc(opp.abbr)}</td><td class="l">${res}</td><td class="l">${bt}</td><td class="l">${pt}</td></tr>`; }).join('')}
      </tbody></table></div></section>`;
    }
    if (!logs.length) h += `<div class="card empty"><h3>Todavía no ha jugado</h3><p>Sus números aparecerán aquí después de su primer juego.</p></div>`;
    return h;
  }

  // ---------- Acceso de anotadores ----------
  function viewLogin() {
    return `<section class="card login"><img src="img/emblem.png" alt=""><div><div class="eyebrow">Solo personal autorizado</div><h2 style="font-size:30px;font-weight:800;font-style:italic;text-transform:uppercase">Acceso de anotadores</h2></div>
      <form id="loginForm" novalidate>
        <div class="field-row"><label for="lgUser">Usuario</label><input id="lgUser" autocomplete="username" required></div>
        <div class="field-row"><label for="lgPass">Contraseña</label><input id="lgPass" type="password" autocomplete="current-password" required></div>
        <button class="btn primary" type="submit">Entrar</button>
      </form>
      <div class="note"><b>Demostración.</b> La sección del anotador llega en la etapa 2. Cada usuario verá solo los campeonatos y categorías que tiene asignados, por ejemplo <code>master</code> para la Liga Master y <code>menores</code> para el torneo de menores.</div>
    </section>`;
  }

  // ---------- Render ----------
  let tTimer;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tTimer); tTimer = setTimeout(() => (t.hidden = true), 3200); }
  function render() {
    const SC = window.LP.scorer || {};
    const views = { home: viewHome, champs: viewChamps, live: viewLive, champ: viewChamp, game: viewGame, team: viewTeam, player: viewPlayer, login: SC.viewLogin || viewLogin, desk: SC.viewDesk, score: SC.viewScore, admin: (window.LP.admin || {}).view, tv: (window.LP.tv || {}).view, cast: viewCast };
    document.body.classList.toggle('tv', route.view === 'tv');
    document.body.classList.toggle('scoring', route.view === 'score' || route.view === 'desk' || route.view === 'admin');
    if (S.ready && !S.ready()) { $('#view').innerHTML = '<div class="card empty"><h3>Abriendo La Pizarra…</h3><p>Cargando campeonatos y juegos.</p></div>'; return; }
    $('#view').innerHTML = (views[route.view] || viewHome)();
    if (SC.afterRender) SC.afterRender(route);
    if (route.view === 'tv' && window.LP.tv) window.LP.tv.mount(route);
    document.querySelectorAll('.main-nav a').forEach(a => a.setAttribute('aria-current', a.dataset.nav === navKey() ? 'page' : 'false'));
    const live = S.games({ status: 'live' }).length;
    const ln = document.querySelector('[data-nav="live"]'); if (ln) ln.innerHTML = (live ? '<span class="live-dot"></span>' : '') + 'En vivo';
    const titles = { home: 'La Pizarra', champs: 'Campeonatos · La Pizarra', live: 'En vivo · La Pizarra', login: 'Acceso de anotadores · La Pizarra' };
    try { document.title = titles[route.view] || (route.view === 'game' ? 'Juego ' + S.game(route.id).num + ' · La Pizarra' : route.view === 'champ' ? S.champ(route.champ).short + ' · La Pizarra' : route.view === 'team' ? S.team(route.id).name + ' · La Pizarra' : route.view === 'player' ? S.player(route.id).name + ' · La Pizarra' : 'La Pizarra'); } catch (e) {}
  }
  const navKey = () => ({ home: 'home', champs: 'champs', champ: 'champs', team: 'champs', player: 'champs', live: 'live', game: 'live', cast: 'live', login: 'login', desk: 'login', score: 'login', admin: 'login' }[route.view]);

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-kind],[data-qual],[data-sort],[data-gtab]');
    if (!t) return;
    if (t.dataset.kind) { ui.statsKind = t.dataset.kind; render(); }
    else if (t.dataset.qual) { ui.qual = t.dataset.qual === '1'; render(); }
    else if (t.dataset.sort) { const k = t.dataset.sort, cur = ui.sort[ui.statsKind]; if (cur[0] === k) cur[1] *= -1; else ui.sort[ui.statsKind] = [k, LOW_GOOD.includes(k) ? 1 : -1]; render(); }
    else if (t.dataset.gtab) { ui.gameTab[route.id] = t.dataset.gtab; render(); }
  });
  document.addEventListener('change', e => { if (e.target.id === 'statsTeam') { ui.statsTeam = e.target.value; render(); } });
  document.addEventListener('toggle', e => { const d = e.target; if (d.classList && d.classList.contains('pbp-inning') && route.view === 'game') { const set = ui.openInn[route.id] || (ui.openInn[route.id] = new Set()); const n = +d.dataset.inn; if (d.open) set.add(n); else set.delete(n); } }, true);
  document.addEventListener('submit', e => { if (e.target.id === 'loginForm') { e.preventDefault(); toast('La sección del anotador llega en la etapa 2.'); } });

  // Re-dibuja solo las vistas que dependen del juego en vivo
  let wasReady = !S.ready || S.ready();
  S.onChange(remote => {
    if (!wasReady && S.ready && S.ready()) { wasReady = true; route = parse(); return render(); }
    const v = route.view;
    if (v === 'tv') return; // la vista de transmisión se actualiza sola, sin redibujar
    if (v === 'score' || v === 'desk' || v === 'login' || v === 'admin') {
      // Cambios que llegan de otro dispositivo: se redibuja si el anotador no está escribiendo
      const a = document.activeElement;
      if (remote && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) render();
      return;
    }
    if (v === 'home' || v === 'live') return render();
    if (v === 'game') { const g = S.game(route.id); if (g && (g.status === 'live' || g.pending)) render(); return; }
    if (v === 'champ' && S.games({ champ: route.champ, cat: route.cat }).some(g => g.status === 'live' || (g.pending && !g.pending.length))) render();
  });
  // al cambiar de campeonato se reinicia el filtro de equipo
  let lastChamp = '';
  const _render = render;
  render = function () { const key = route.champ + route.cat; if (route.view === 'champ' && key !== lastChamp) { ui.statsTeam = 'all'; lastChamp = key; } _render(); };

  // ---------- Tema claro / oscuro ----------
  const THEME_LABEL = { auto: 'Automático', dark: 'Oscuro', light: 'Claro' };
  const THEME_ICON = { auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>', dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>', light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' };
  let theme = 'auto';
  try { theme = localStorage.getItem('lp-theme') || 'auto'; } catch (e) {}
  function applyTheme(t, fromUser) {
    theme = t;
    const r = document.documentElement;
    if (t === 'auto') { if (fromUser) r.removeAttribute('data-theme'); } else r.setAttribute('data-theme', t);
    const b = document.getElementById('themeBtn');
    if (b) { b.innerHTML = THEME_ICON[t] + '<span>' + THEME_LABEL[t] + '</span>'; b.setAttribute('aria-label', 'Tema: ' + THEME_LABEL[t] + '. Toca para cambiar.'); }
    try { localStorage.setItem('lp-theme', t); } catch (e) {}
  }
  document.addEventListener('click', e => { if (e.target.closest('#themeBtn')) { const order = ['auto', 'dark', 'light']; applyTheme(order[(order.indexOf(theme) + 1) % 3], true); } });
  applyTheme(theme, false);

  window.LP.ui = { esc, crest, champCrest, fmtDate, fmtDateLong, fmtTime, href, pLink, catName, lineScore, fieldSVG, boxScore, pbp, statusChip, miniBases, outsDots, toast, HANDS, render: () => render(), route: () => route, ui };
  render();
  S.startLive(4000);
})();
