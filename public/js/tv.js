/* La Pizarra — gráficos para transmisión (OBS, Streamlabs, vMix).
   Página con fondo transparente para usar como "fuente de navegador" a 1920 × 1080.
   Se actualiza sola con cada jugada que sube el anotador. */
(function () {
  'use strict';
  const E = window.LP.engine, S = window.LP.store;
  const U = () => window.LP.ui;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tv = { id: null, mode: 'todo', lastBatter: null, lastPlay: null, lastSum: null, timers: {}, unsub: null };

  function view() {
    const r = U().route();
    const g = S.game(r.id);
    if (!g) return '<div class="tv-stage"></div>';
    return `<div class="tv-stage" id="tvStage" data-mode="${esc(r.mode)}">
      <div class="tv-bug" id="tvBug"></div>
      <div class="tv-pitch" id="tvPitch"></div>
      <div class="tv-batter" id="tvBatter" hidden></div>
      <div class="tv-play" id="tvPlay" hidden></div>
      <div class="tv-line" id="tvLine" hidden></div>
    </div>`;
  }
  function team(g, side) { return S.team(g[side]) || { abbr: '—', name: '', color: '#333' }; }
  function basesSVG(st) {
    const on = i => (st.bases[i] ? 'on' : '');
    return `<svg viewBox="0 0 60 46" class="tv-bases"><rect class="${on(1)}" x="22" y="3" width="15" height="15" transform="rotate(45 29.5 10.5)"/><rect class="${on(0)}" x="38" y="19" width="15" height="15" transform="rotate(45 45.5 26.5)"/><rect class="${on(2)}" x="6" y="19" width="15" height="15" transform="rotate(45 13.5 26.5)"/></svg>`;
  }
  function bug(g, st) {
    const A = team(g, 'away'), H = team(g, 'home');
    const final = g.status === 'final' || (g.status === 'live' && E.gameOver(st, S.cat(g.champ, g.cat))); // terminó aunque falte darle a «Finalizar»
    const row = (T, sc, side) => `<div class="tv-row"><span class="tv-chip" style="background:${esc(T.color)}"></span><span class="tv-abbr">${esc(T.abbr)}</span><span class="tv-score">${sc}</span>${!final && st.offense === side ? '<span class="tv-bat">●</span>' : '<span class="tv-bat"></span>'}</div>`;
    const right = final ? `<div class="tv-final">FINAL${playedNote(g, st)}</div>`
      : g.status === 'scheduled' ? `<div class="tv-final">${esc(U().fmtTime(g.time))}</div>`
      : `<div class="tv-inn"><span>${st.half === 0 ? '▲' : '▼'}</span><b>${st.inning}</b></div><div class="tv-sit">${basesSVG(st)}<div class="tv-outs">${[0, 1, 2].map(i => `<i class="${i < st.outs ? 'on' : ''}"></i>`).join('')}</div></div><div class="tv-count">${st.balls}-${st.strikes}</div>`;
    return `<div class="tv-teams">${row(A, st.score.away, 'away')}${row(H, st.score.home, 'home')}</div><div class="tv-right">${right}</div><div class="tv-brand">LA PIZARRA</div>`;
  }
  function playedNote(g, st) { const N = S.cat(g.champ, g.cat).innings; const n = Math.max(st.line.away.length, st.line.home.length); const inn = st.half === 0 && st.outs === 0 && !st.bases.some(Boolean) ? n - 1 : n; return inn !== N && inn > 0 ? ' · ' + inn : ''; }
  function lineTable(g, st, title) {
    const cat = S.cat(g.champ, g.cat);
    const N = E.boardInnings(st, g.status === 'final', cat);
    const A = team(g, 'away'), H = team(g, 'home');
    let hd = ''; for (let i = 1; i <= N; i++) hd += `<th>${i}</th>`;
    const cells = side => { let c = ''; for (let i = 0; i < N; i++) { const v = st.line[side][i]; c += `<td>${v == null ? '' : v}</td>`; } return c; };
    const d = st.decisions || {};
    const dec = g.status === 'final' && (d.W || d.L) ? `<div class="tv-dec">${d.W ? 'G: ' + esc(S.names(d.W)) : ''}${d.L ? ' &nbsp;·&nbsp; P: ' + esc(S.names(d.L)) : ''}${d.S ? ' &nbsp;·&nbsp; S: ' + esc(S.names(d.S)) : ''}</div>` : '';
    return `<div class="tv-line-title">${esc(title)}</div><table><thead><tr><th></th>${hd}<th class="t">C</th><th class="t">H</th><th class="t">E</th></tr></thead><tbody>
      <tr><td class="tm"><span class="tv-chip" style="background:${esc(A.color)}"></span>${esc(A.abbr)}</td>${cells('away')}<td class="t">${st.score.away}</td><td class="t">${st.hits.away}</td><td class="t">${st.errors.away}</td></tr>
      <tr><td class="tm"><span class="tv-chip" style="background:${esc(H.color)}"></span>${esc(H.abbr)}</td>${cells('home')}<td class="t">${st.score.home}</td><td class="t">${st.hits.home}</td><td class="t">${st.errors.home}</td></tr></tbody></table>${dec}`;
  }
  function batterCard(g, st) {
    const p = st.batter; if (!p) return '';
    const pl = S.player(p), T = team(g, st.offense);
    const b = st.bat[p]; const ss = S.season ? S.season(p) : null;
    const today = b && b.PA ? `Hoy ${b.H}-${b.AB}${b.HR ? ', ' + b.HR + ' HR' : ''}${b.RBI ? ', ' + b.RBI + ' CI' : ''}${b.BB ? ', ' + b.BB + ' BB' : ''}` : 'Primer turno del juego';
    const season = ss && ss.AB ? `AVE ${ss.AVE} · HR ${ss.HR} · CI ${ss.RBI}` : '';
    return `<div class="tv-tab" style="background:${esc(T.color)}">AL BATE</div><div class="tv-bbody"><div class="tv-bname"><span class="tv-num">${esc(pl.num)}</span>${esc(pl.name)}</div><div class="tv-bline">${esc(pl.pos)} · Batea ${esc(U().HANDS[pl.bats].toLowerCase())} · ${esc(today)}${season ? ' · ' + esc(season) : ''}</div></div>`;
  }
  function pitchStrip(g, st) {
    const p = st.curPitcher; if (!p || g.status !== 'live') return '';
    const x = st.pit[p];
    const ss = S.season ? S.season(p) : null;
    return `<span class="tv-plab">P</span><b>${esc(S.lastName(p))}</b><span>${x ? x.NP : 0} lanz.</span><span>${x ? E.fmtIP(x.OUTS) : '0.0'} IP</span><span>${x ? x.SO : 0} K</span>${ss && ss.OUTS ? `<span>EFE ${esc(ss.ERA)}</span>` : ''}`;
  }

  function show(id, html, ms) {
    const el = document.getElementById(id); if (!el) return;
    el.innerHTML = html; el.hidden = false; el.classList.remove('out'); void el.offsetWidth; el.classList.add('in');
    clearTimeout(tv.timers[id]);
    if (ms) tv.timers[id] = setTimeout(() => { el.classList.remove('in'); el.classList.add('out'); tv.timers[id] = setTimeout(() => { el.hidden = true; }, 600); }, ms);
  }
  function update() {
    const r = U().route();
    if (r.view !== 'tv') return;
    const g = S.game(r.id); if (!g) return;
    const st = g.status === 'scheduled' ? E.replay({ ...g, events: [] }, S.names, S.cat(g.champ, g.cat)) : S.state(g);
    const bugEl = document.getElementById('tvBug'); if (!bugEl) return;
    bugEl.innerHTML = bug(g, st);
    const ps = document.getElementById('tvPitch'); if (ps) { const h = pitchStrip(g, st); ps.innerHTML = h; ps.hidden = !h || r.mode === 'marcador'; }
    if (r.mode === 'marcador') return;
    // Pizarra por innings: siempre en modo "pizarra"; al terminar cada mitad y al final, en modo "todo"
    const sums = st.log.filter(l => l.sum);
    const lastSum = sums.length ? sums[sums.length - 1] : null;
    if (g.status === 'final') show('tvLine', lineTable(g, st, 'Final'), 0);
    else if (r.mode === 'pizarra') show('tvLine', lineTable(g, st, (st.half === 0 ? 'Alto' : 'Bajo') + ' del ' + st.inning + '°'), 0);
    else if (lastSum && tv.lastSum !== null && sums.length > tv.lastSum) show('tvLine', lineTable(g, st, lastSum.text.replace(/:.*/, '')), 10000);
    tv.lastSum = sums.length;
    // Tarjeta del bateador cuando cambia
    if (g.status === 'live' && st.batter && st.batter !== tv.lastBatter) { if (tv.lastBatter !== null || st.seq.length === 0) show('tvBatter', batterCard(g, st), 9000); tv.lastBatter = st.batter; }
    if (g.status !== 'live') { const b = document.getElementById('tvBatter'); if (b) b.hidden = true; }
    // Última jugada
    const plays = st.log.filter(l => !l.sum && !l.info);
    if (plays.length && tv.lastPlay !== null && plays.length !== tv.lastPlay) { const l = plays[plays.length - 1]; show('tvPlay', `<span class="tv-ptag">${l.runs ? '+' + l.runs + ' C' : 'JUGADA'}</span><span>${esc(l.text)}</span>`, 7000); }
    tv.lastPlay = plays.length;
  }
  function mount(route) {
    if (route.view !== 'tv') return;
    if (tv.id !== route.id) { tv.id = route.id; tv.lastBatter = null; tv.lastPlay = null; tv.lastSum = null; }
    tv.lastPlay = null; tv.lastSum = null; tv.lastBatter = null;
    update();
    if (!tv.unsub) tv.unsub = S.onChange(() => update());
  }
  window.LP.tv = { view, mount, update };
})();
