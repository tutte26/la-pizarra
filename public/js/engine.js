/* La Pizarra — motor de anotación y estadísticas.
   Basado en las Reglas Oficiales de Béisbol 2026 (Regla 5.08, 7.01 y Regla 9).
   Puro: no toca el DOM. Funciona en navegador (window.LP.engine) y en Node. */
(function (root) {
  'use strict';

  // ---------- Catálogos ----------
  const POS = ['', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  // Bateador extra de la categoría:
  //  'dh'   bateador designado (DH): batea por el lanzador; el lanzador no batea (béisbol profesional).
  //  'ba'   bateador asignado (BA): un bateador más en el orden; el lanzador también batea (10 en el orden).
  //  'none' sin bateador extra: el lanzador batea.
  const hitter = cat => (cat && cat.hitter) || (cat && cat.dh ? 'dh' : 'none');
  // Posición para mostrar: en categorías con DH, los juegos viejos guardaron 'BA' para el designado
  const posLabel = (pos, cat) => (pos === 'BA' && hitter(cat) === 'dh' ? 'DH' : pos);
  const POS_NUM = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9 };
  const BASE = ['', '1B', '2B', '3B', 'home'];
  const DIR = { LF: 'el left field', CF: 'el center field', RF: 'el right field', IF: 'el cuadro' };

  /* Resultados del turno (vocabulario del anotador venezolano).
     ab: cuenta vez al bate · h/tb: hit y bases · bo: bateador out por defecto
     force: jugada de fuerza (rolling) · fly: elevado · gidp: batea para doble play
     reachErr: se embasa por error (no es carrera limpia y es una oportunidad de out perdida) */
  const RESULTS = {
    GO:   { l: 'Rolling', g: 'out', ab: 1, bo: 1, force: 1 },
    FO:   { l: 'Fly', g: 'out', ab: 1, bo: 1, fly: 1 },
    LO:   { l: 'Línea', g: 'out', ab: 1, bo: 1, fly: 1 },
    PF:   { l: 'Foul fly', g: 'out', ab: 1, bo: 1, fly: 1 },
    DP:   { l: 'Batea para doble play', g: 'out', ab: 1, bo: 1, force: 1, gidp: 1 },
    DPR:  { l: 'Doble play, el bateador se embasa', g: 'out', ab: 1, force: 1, gidp: 1 },
    TP:   { l: 'Batea para triple play', g: 'out', ab: 1, bo: 1, force: 1 },
    TPR:  { l: 'Triple play, el bateador se embasa', g: 'out', ab: 1, force: 1 },
    '1B': { l: 'Hit', g: 'hit', ab: 1, h: 1, tb: 1 },
    '2B': { l: 'Doble', g: 'hit', ab: 1, h: 1, tb: 2 },
    '3B': { l: 'Triple', g: 'hit', ab: 1, h: 1, tb: 3 },
    HR:   { l: 'Jonrón', g: 'hit', ab: 1, h: 1, tb: 4 },
    BB:   { l: 'Base por bolas', g: 'walk', bb: 1 },
    IBB:  { l: 'Base por bolas intencional', g: 'walk', bb: 1, ibb: 1 },
    HBP:  { l: 'Golpeado por el pitcher', g: 'walk', hbp: 1 },
    INT:  { l: 'Interferencia del catcher', g: 'walk', intf: 1, reachUnearned: 1 },
    K:    { l: 'Ponche tirándole', g: 'k', ab: 1, bo: 1, k: 1 },
    KC:   { l: 'Ponche cantado', g: 'k', ab: 1, bo: 1, k: 1 },
    KWP:  { l: 'Ponche y se embasa por wild pitch', g: 'k', ab: 1, k: 1, wp: 1 },
    KPB:  { l: 'Ponche y se embasa por passed ball', g: 'k', ab: 1, k: 1, pb: 1, reachErr: 1 },
    KE:   { l: 'Ponche y se embasa por error', g: 'k', ab: 1, k: 1, reachErr: 1 },
    KFC:  { l: 'Ponche y se embasa por jugada de selección', g: 'k', ab: 1, k: 1 },
    FC:   { l: 'Jugada de selección', g: 'reach', ab: 1, force: 1 },
    E:    { l: 'Se embasa por error', g: 'reach', ab: 1, reachErr: 1 },
    SH:   { l: 'Toque de sacrificio', g: 'sac', sh: 1, bo: 1, force: 1 },
    SHFC: { l: 'Toque de sacrificio, se embasa en jugada', g: 'sac', sh: 1, force: 1 },
    SHE:  { l: 'Toque de sacrificio, se embasa por error', g: 'sac', sh: 1, reachErr: 1 },
    SF:   { l: 'Elevado de sacrificio', g: 'sac', sf: 1, bo: 1, fly: 1 },
    SFE:  { l: 'Elevado de sacrificio, se embasa por error', g: 'sac', sf: 1, reachErr: 1, fly: 1 },
  };
  const RUNNER_EVENTS = {
    SB: 'Base robada', CS: 'Out robando', WP: 'Wild pitch', PB: 'Passed ball', BK: 'Balk',
    PO: 'Out en pisicorre', DI: 'Avanza por indiferencia defensiva', E: 'Avanza por error', OUT: 'Out en jugada de fildeo', EF: 'Error en un foul',
  };
  const PITCH = { B: 'Bola', S: 'Strike tirándole', C: 'Strike cantado', F: 'Foul', X: 'En juego', H: 'Golpeado' };

  // ---------- Estructuras vacías ----------
  const emptyBat = () => ({ G: 0, PA: 0, AB: 0, R: 0, H: 0, D: 0, T: 0, HR: 0, TB: 0, RBI: 0, BB: 0, IBB: 0, HBP: 0, SO: 0, SB: 0, CS: 0, SH: 0, SF: 0, GIDP: 0, INT: 0 });
  const emptyPit = () => ({ G: 0, GS: 0, OUTS: 0, BF: 0, AB: 0, H: 0, D: 0, T: 0, HR: 0, R: 0, ER: 0, BB: 0, IBB: 0, HBP: 0, SO: 0, WP: 0, BK: 0, SH: 0, SF: 0, NP: 0, STR: 0, W: 0, L: 0, S: 0, CG: 0, SHO: 0 });
  const emptyFld = () => ({ G: 0, OUTSF: 0, PO: 0, A: 0, E: 0, DP: 0, DPI: 0, PB: 0, SBA: 0, CSD: 0 });

  // ---------- Utilidades ----------
  function parseSeq(fs) {
    if (!fs) return [];
    return String(fs).replace(/^[FLP]/i, '').split(/[-–]/).map(x => parseInt(x, 10)).filter(n => n >= 1 && n <= 9);
  }
  function otherTeam(t) { return t === 'away' ? 'home' : 'away'; }

  // ---------- Estado inicial del juego ----------
  function newState(game) {
    const L = game.lineups || { away: [], home: [] };
    const s = {
      inning: 1, half: 0, outs: 0, balls: 0, strikes: 0, seq: [],
      bases: [null, null, null],
      score: { away: 0, home: 0 }, hits: { away: 0, home: 0 }, errors: { away: 0, home: 0 }, lob: { away: 0, home: 0 },
      line: { away: [0], home: [] },
      slot: { away: 0, home: 0 },
      lineup: { away: L.away.map(x => ({ p: x.p, pos: x.pos })), home: L.home.map(x => ({ p: x.p, pos: x.pos })) },
      pitcher: { away: (game.pitchers || {}).away || null, home: (game.pitchers || {}).home || null },
      starter: { away: (game.pitchers || {}).away || null, home: (game.pitchers || {}).home || null },
      pitchersUsed: { away: [], home: [] },
      appeared: { away: [], home: [] }, // orden de aparición en el box score
      subsOf: {}, // p -> {slot, note}
      bat: {}, pit: {}, fld: {},
      missed: 0, // oportunidades de out perdidas en el inning (errores) para carreras limpias
      pitMissed: {}, // por lanzador desde que entró en este inning
      entry: {}, // condiciones de entrada de cada relevista (para salvado)
      leadLog: [], // cambios de ventaja
      log: [], // jugada a jugada
      halfSum: null,
      ended: false,
      dps: { away: [], home: [] },
      tieRunners: { away: 0, home: 0 }, // corredores colocados por la regla de extra innings
    };
    s.halfSum = { R: 0, H: 0, E: 0 };
    return s;
  }
  const B = (s, p) => s.bat[p] || (s.bat[p] = emptyBat());
  const P = (s, p) => s.pit[p] || (s.pit[p] = emptyPit());
  const F = (s, p) => s.fld[p] || (s.fld[p] = emptyFld());
  const offense = s => (s.half === 0 ? 'away' : 'home');
  const defense = s => (s.half === 0 ? 'home' : 'away');

  function addAppear(s, team, p) { if (p && !s.appeared[team].includes(p)) s.appeared[team].push(p); }
  function addPitcher(s, team, p) { if (p && !s.pitchersUsed[team].includes(p)) { s.pitchersUsed[team].push(p); P(s, p); } }

  // Mapa posición -> jugador de la defensa actual
  function defenseMap(s, team) {
    const m = {};
    s.lineup[team].forEach(x => { if (POS_NUM[x.pos]) m[POS_NUM[x.pos]] = x.p; });
    if (s.pitcher[team]) m[1] = s.pitcher[team];
    return m;
  }

  // Crédito de fildeo a partir de la secuencia (6-4-3, F8, L6-3...)
  function creditFielding(s, team, fs, outs, errs, isK, cr) {
    const map = defenseMap(s, team);
    const pid = n => map[n];
    // Créditos exactos (juegos importados): cr = { po: [posiciones], a: [posiciones] }
    if (cr && (cr.po || cr.a)) {
      (cr.po || []).forEach(n => { if (pid(n)) F(s, pid(n)).PO++; });
      [...new Set(cr.a || [])].forEach(n => { if (pid(n)) F(s, pid(n)).A++; });
      if (outs >= 2) {
        const all = [...new Set((cr.a || []).concat(cr.po || []))];
        all.forEach(n => { if (pid(n)) F(s, pid(n)).DP++; });
        const first = (cr.a && cr.a[0]) || (cr.po && cr.po[0]); if (pid(first)) F(s, pid(first)).DPI++;
        s.dps[team].push(parseSeq(fs).join('-') || all.join('-'));
      }
      (errs || []).forEach(n => { if (pid(n)) { F(s, pid(n)).E++; } s.errors[team]++; s.halfSum.E++; });
      return;
    }
    let L = parseSeq(fs);
    if (isK && !L.length && outs) L = [2];
    if (outs > 0 && L.length) {
      const po = [], as = [];
      if (outs === 1) { po.push(L[L.length - 1]); L.slice(0, -1).forEach(n => as.push(n)); }
      else if (L.length === 2) { po.push(L[0], L[1]); as.push(L[0]); }
      else { po.push(L[1], L[L.length - 1]); if (outs >= 3 && L.length > 3) po.push(L[2]); L.slice(0, -1).forEach(n => as.push(n)); }
      po.forEach(n => { if (pid(n)) F(s, pid(n)).PO++; });
      [...new Set(as)].forEach(n => { if (pid(n)) F(s, pid(n)).A++; });
      if (outs >= 2) {
        [...new Set(L)].forEach(n => { if (pid(n)) F(s, pid(n)).DP++; });
        if (pid(L[0])) F(s, pid(L[0])).DPI++;
        s.dps[team].push(L.join('-'));
      }
    }
    (errs || []).forEach(n => { if (pid(n)) { F(s, pid(n)).E++; } s.errors[team]++; s.halfSum.E++; });
  }

  function addFieldOuts(s, team, n) {
    if (!n) return;
    const map = defenseMap(s, team);
    Object.values(map).forEach(p => { F(s, p).OUTSF += n; });
  }

  // Registro de cambios de ventaja para ganador/perdedor
  function noteRun(s, scoringTeam, respPitcher) {
    const before = s.score[scoringTeam] - s.score[otherTeam(scoringTeam)];
    s.score[scoringTeam]++;
    const li = s.inning - 1;
    s.line[scoringTeam][li] = (s.line[scoringTeam][li] || 0) + 1;
    s.halfSum.R++;
    if (before === 0) { // toma la ventaja
      s.leadLog.push({ team: scoringTeam, pitcher: s.pitcher[scoringTeam], loser: respPitcher, inning: s.inning, half: s.half });
    }
  }

  function endHalf(s) {
    const team = offense(s);
    s.lob[team] += s.bases.filter(Boolean).length;
    const label = (s.half === 0 ? 'Alto' : 'Bajo') + ' del ' + s.inning + '°';
    s.log.push({ inning: s.inning, half: s.half, sum: true, text: `Fin del ${label.toLowerCase()}: ${s.halfSum.R} C, ${s.halfSum.H} H, ${s.halfSum.E} E, ${s.bases.filter(Boolean).length} QB.` });
    s.outs = 0; s.balls = 0; s.strikes = 0; s.seq = []; s.pitChange = null; s.batChange = null;
    s.bases = [null, null, null]; s.missed = 0; s.pitMissed = {};
    s.halfSum = { R: 0, H: 0, E: 0 };
    if (s.half === 0) { s.half = 1; s.line.home.push(0); }
    else { s.half = 0; s.inning++; s.line.away.push(0); }
  }

  // ---------- Aplicar movimientos de corredores ----------
  // mv: [{p, f, to, e}] f: 0 bateador, 1..3 base; to: 0 out, 1..3, 4 anota. e: avanzó por error/passed ball
  function applyMoves(s, ev, opts) {
    const team = offense(s), dteam = defense(s);
    const R0 = opts.result; // catálogo del resultado o null
    const old = s.bases.slice();
    const nb = s.bases.slice();
    ev.mv.forEach(m => { if (m.f > 0) nb[m.f - 1] = null; });
    // orden de outs: en flys el bateador sale primero; en rollings, los forzados primero
    const outsList = ev.mv.filter(m => m.to === 0);
    if (outsList.length && outsList.every(m => m.on)) outsList.sort((a, b) => a.on - b.on); // orden real de los outs (juegos importados)
    else outsList.sort((a, b) => (R0 && R0.fly) ? (a.f === 0 ? -1 : b.f === 0 ? 1 : 0) : (a.f === 0 ? 1 : b.f === 0 ? -1 : 0));
    const outsBefore = s.outs;
    let thirdOutBy = null;
    outsList.forEach((m, i) => { if (outsBefore + i + 1 === 3) thirdOutBy = m; });
    // Regla 5.08: no cuenta la carrera si el 3er out lo hace el bateador antes de primera o un corredor forzado
    let runsCount = true;
    if (thirdOutBy) {
      // el bateador-corredor que ya llegó a 1B (hit, base por bolas o marcado safe1) no anula la carrera: Regla 5.08(a)
      const reached = thirdOutBy.safe1 || (R0 && (R0.h || R0.g === 'walk'));
      if (thirdOutBy.f === 0 && !reached && opts.batterOutBeforeFirst !== false) runsCount = false;
      else if (thirdOutBy.f > 0 && R0 && R0.force && !(thirdOutBy.on && outsList.some(m => m.f === 0 && m.on && m.on < thirdOutBy.on))) runsCount = false; // si el bateador ya era out, ya no hay fuerza
      else if (opts.forceRunners) runsCount = false;
    }
    const scorers = [];
    const runnerInfo = f => (f === 0 ? opts.batterRunner : old[f - 1]);
    // cambios de responsabilidad: en una jugada de selección, el bateador hereda al lanzador del corredor puesto out
    if (opts.batterRunner && R0 && (R0.force || R0.k)) {
      const outRunner = ev.mv.find(m => m.f > 0 && m.to === 0);
      if (outRunner && old[outRunner.f - 1]) opts.batterRunner.resp = old[outRunner.f - 1].resp;
    }
    ev.mv.forEach(m => {
      const r = runnerInfo(m.f);
      if (!r) return;
      if (m.to >= 1 && m.to <= 3) nb[m.to - 1] = r;
      else if (m.to === 4) scorers.push({ r, e: !!m.e });
    });
    s.outs += outsList.length;
    addFieldOuts(s, dteam, outsList.length);
    if (s.pitcher[dteam]) P(s, s.pitcher[dteam]).OUTS += outsList.length;
    const counted = runsCount ? scorers : [];
    // Regla 9.16(g): a cada lanzador se le carga el NÚMERO de corredores que dejó en base, no corredores en particular.
    // Si anota un corredor de un lanzador posterior mientras queda en base uno de un lanzador anterior, la carrera es del anterior
    // y el que queda en base pasa a ser del posterior.
    const order = s.pitchersUsed[dteam] || [];
    counted.forEach(sc => {
      const ri = order.indexOf(sc.r.resp); if (ri < 0) return;
      let best = null, bi = ri;
      nb.forEach(r => { if (r && r.resp && order.indexOf(r.resp) >= 0 && order.indexOf(r.resp) < bi) { best = r; bi = order.indexOf(r.resp); } });
      if (best) { const t = best.resp; best.resp = sc.r.resp; sc.r = { ...sc.r, resp: t }; }
    });
    // carreras
    const chancesNow = s.outs - outsList.length + s.missed; // al momento de la jugada
    counted.forEach(sc => {
      const resp = sc.r.resp;
      B(s, sc.r.p).R++;
      // oportunidades de out perdidas que favorecen al lanzador responsable: las de él y las de los relevistas que vinieron después
      // (Regla 9.16(i): un relevista no se beneficia de las de antes de entrar; el anterior sí se beneficia de las posteriores)
      const ri = order.indexOf(resp);
      const respMissed = ri < 0 ? (s.pitMissed[resp] || 0) : order.slice(ri).reduce((n, q) => n + (s.pitMissed[q] || 0), 0);
      const earnedPit = sc.r.earned && !sc.e && (chancesNow < 3 || (s.outs - outsList.length) + respMissed < 3);
      if (resp) { P(s, resp).R++; if (earnedPit) P(s, resp).ER++; }
      noteRun(s, team, resp || s.pitcher[dteam]);
    });
    s.bases = nb;
    return { scorers: counted, allScorers: scorers, outs: outsList.length, runsCount };
  }

  // ---------- Narración ----------
  function moveText(ev, names, counted) {
    const nm = p => names(p);
    const parts = [];
    ev.mv.filter(m => m.f > 0).sort((a, b) => b.f - a.f).forEach(m => {
      if (m.to === 4) parts.push(nm(m.p) + (counted ? (m.pc ? ' pisa y anota' : ' anota') : ' llega a home pero la carrera no cuenta'));
      else if (m.to === 0) parts.push(nm(m.p) + ' es out en ' + BASE[m.f + 1]);
      else if (m.to !== m.f) parts.push(nm(m.p) + (m.pc ? ' pisa y avanza a ' : ' avanza a ') + BASE[m.to] + (m.e ? ' por error' : ''));
    });
    return parts;
  }

  // ---------- Aplicar un evento ----------
  function apply(s, ev, names, cfg) {
    names = names || (p => p);
    const team = offense(s), dteam = defense(s);
    const pit = s.pitcher[dteam];
    const tag = { inning: s.inning, half: s.half, ev: s._i };
    if (ev.t === 'note') { s.log.push({ ...tag, info: true, text: ev.text }); return; }
    if (ev.t !== 'tie' && ev.t !== 'sub') s.tieFresh = false; // ya se lanzó o se jugó en el inning
    if (ev.t === 'p') {
      if (pit) { const ps = P(s, pit); ps.NP++; if (ev.k === 'S' || ev.k === 'C' || ev.k === 'F' || ev.k === 'X') ps.STR++; }
      s.seq.push(ev.k);
      if (ev.k === 'B') s.balls = Math.min(3, s.balls + 1);
      else if (ev.k === 'S' || ev.k === 'C') s.strikes = Math.min(2, s.strikes + 1);
      else if (ev.k === 'F' && s.strikes < 2) s.strikes++;
      return;
    }
    if (ev.t === 'tie') { // corredores colocados en extra innings (Regla 7.01 b)
      ev.bases.forEach((p, i) => { if (p) { s.bases[i] = { p, resp: s.pitcher[dteam] || null, earned: false, tie: true }; s.tieRunners[team]++; } }); // la carrera se le carga al lanzador, sucia (Regla 7.01 b)
      s.tieFresh = true;
      s.log.push({ ...tag, info: true, text: 'Regla de extra innings: ' + ev.bases.map((p, i) => p ? names(p) + ' en ' + BASE[i + 1] : null).filter(Boolean).join(', ') + '.' });
      return;
    }
    if (ev.t === 'sub') {
      if (ev.k === 'pit') {
        const tm = ev.team;
        const lead = s.score[tm] - s.score[otherTeam(tm)];
        // cambio a mitad de turno: se guarda el conteo para la Regla 9.16(h)
        if (tm === defense(s) && s.seq.length && s.pitcher[tm] && s.pitcher[tm] !== ev.p) s.pitChange = s.pitChange || { prev: s.pitcher[tm], balls: s.balls, strikes: s.strikes };
        s.pitcher[tm] = ev.p; addPitcher(s, tm, ev.p); P(s, ev.p).G = 1;
        s.entry[ev.p] = { lead, onBase: tm === defense(s) ? s.bases.filter(Boolean).length : 0, outs: s.outs };
        s.pitMissed[ev.p] = 0;
        // relevo al empezar un extra inning, antes del primer lanzamiento: el corredor de la regla es del lanzador nuevo
        if (s.tieFresh && tm === defense(s)) { s.bases.forEach(r => { if (r && r.tie) r.resp = ev.p; }); s.entry[ev.p].onBase = 0; }
        // si el lanzador entra a la alineación (sin bateador asignado), toma el turno del anterior
        const sl = s.lineup[tm].find(x => x.pos === 'P'); if (sl) { sl.p = ev.p; }
        s.log.push({ ...tag, info: true, text: 'Cambio de lanzador: entra ' + names(ev.p) + '.' });
      } else if (ev.k === 'bat' || ev.k === 'run') {
        const tm = ev.team, slot = s.lineup[tm][ev.slot]; const old = slot.p;
        if (ev.k === 'bat' && tm === offense(s) && s.seq.length && ev.slot === s.slot[tm]) s.batChange = s.batChange || { prev: old, strikes: s.strikes };
        slot.p = ev.p; if (ev.pos) slot.pos = ev.pos;
        s.subsOf[ev.p] = { slot: ev.slot, for: old, k: ev.k, inning: s.inning };
        addAppear(s, tm, ev.p); B(s, ev.p);
        if (ev.k === 'run') { s.bases = s.bases.map(r => r && r.p === old ? { ...r, p: ev.p } : r); }
        s.log.push({ ...tag, info: true, text: (ev.k === 'bat' ? 'Bateador emergente: ' : 'Corredor emergente: ') + names(ev.p) + ' por ' + names(old) + '.' });
      } else if (ev.k === 'def') {
        const tm = ev.team, slot = s.lineup[tm][ev.slot];
        if (ev.p && ev.p !== slot.p) { s.subsOf[ev.p] = { slot: ev.slot, for: slot.p, k: 'def', inning: s.inning }; addAppear(s, tm, ev.p); slot.p = ev.p; }
        slot.pos = ev.pos;
        s.log.push({ ...tag, info: true, text: 'Cambio defensivo: ' + names(slot.p) + ' pasa a ' + ev.pos + '.' });
      }
      return;
    }
    if (ev.t === 'rn') {
      const outsBefore = s.outs;
      const res = applyMoves(s, ev, { result: null, forceRunners: false });
      const ps = pit ? P(s, pit) : null;
      if (ev.k === 'SB') ev.mv.forEach(m => { if (m.to > m.f) { B(s, m.p).SB++; const c = defenseMap(s, dteam)[2]; if (c) F(s, c).SBA++; } });
      if (ev.k === 'CS' || ev.k === 'PO') {
        ev.mv.forEach(m => { if (m.to === 0 && ev.k === 'CS') { B(s, m.p).CS++; const c = defenseMap(s, dteam)[2]; if (c) F(s, c).CSD++; } });
        creditFielding(s, dteam, ev.fs || (ev.k === 'CS' ? '2-6' : '1-3'), res.outs, ev.ef, false, ev.cr);
      } else if (ev.k === 'OUT') creditFielding(s, dteam, ev.fs, res.outs, ev.ef, false, ev.cr);
      else if (res.outs || ev.ef) creditFielding(s, dteam, ev.fs || '', res.outs, ev.ef, false, ev.cr); // p. ej. corredor out en un wild pitch o en un doble robo
      if (ev.k === 'WP' && ps) ps.WP++;
      if (ev.k === 'BK' && ps) ps.BK++;
      if (ev.k === 'PB') { const c = defenseMap(s, dteam)[2]; if (c) F(s, c).PB++; }
      const parts = ev.mv.filter(m => m.to !== m.f).map(m => names(m.p) + (m.to === 4 ? ' anota' : m.to === 0 ? ' es out' + (ev.fs ? ' (' + ev.fs + ')' : '') : ' a ' + BASE[m.to] + (m.e && ev.k !== 'E' && ev.k !== 'PB' ? ' por error' : '')));
      const lbl = (RUNNER_EVENTS[ev.k] || ev.k) + (ev.ef && ev.ef.length ? ' del ' + ev.ef.map(n => POS[n]).join(' y del ') : '');
      s.log.push({ ...tag, text: (parts.length ? lbl + ': ' + parts.join(', ') + '.' : lbl + '.') + (res.outs ? ` Out: ${s.outs}` : ''), runs: res.scorers.length, outsBefore });
      if (s.outs >= 3) endHalf(s);
      return;
    }
    if (ev.t === 'pa') {
      const R0 = RESULTS[ev.r];
      if (!R0) return;
      if (ev.ps) for (const k of ev.ps) apply(s, { t: 'p', k }, names, cfg); // lanzamientos guardados junto al turno
      const bat = ev.bat || s.lineup[team][s.slot[team]].p;
      // Regla 9.15(b): si el emergente entró con dos strikes y completa el ponche, el ponche y el VB son del bateador original
      const bc = s.batChange; s.batChange = null;
      const statBat = bc && bc.strikes === 2 && R0.k && bc.prev !== bat ? bc.prev : bat;
      const bs = B(s, statBat);
      addAppear(s, team, bat);
      if (pit) addPitcher(s, dteam, pit);
      // Regla 9.16(h): relevo con conteo de bolas (2-0, 2-1, 3-0, 3-1, 3-2) y base por bolas -> se le carga al lanzador anterior
      const pc = s.pitChange;
      const chargeTo = pc && R0.bb && (pc.balls === 3 || (pc.balls === 2 && pc.strikes <= 1)) ? pc.prev : pit;
      s.pitChange = null;
      const ps = chargeTo ? P(s, chargeTo) : null;
      const outsBefore = s.outs;
      const batterRunner = { p: bat, resp: chargeTo, earned: !(R0.reachErr || R0.reachUnearned) };
      // la interferencia del catcher también es una oportunidad de out perdida para las carreras limpias (es error, Regla 9.12 c)
      // también: una jugada de selección (u otra jugada de out) con error en la que no se sacó ningún out — el error evitó el out
      const errPreventedOut = !R0.reachErr && !R0.intf && R0.g !== 'hit' && R0.g !== 'walk' && (ev.ef || []).length > 0 && !(ev.mv || []).some(m => m.to === 0);
      if (R0.reachErr || R0.intf || errPreventedOut) { s.missed++; if (pit) s.pitMissed[pit] = (s.pitMissed[pit] || 0) + 1; }
      // estadísticas del bateador
      bs.PA++;
      if (R0.ab) bs.AB++;
      if (R0.h) { bs.H++; bs.TB += R0.tb; s.hits[team]++; s.halfSum.H++; if (ev.r === '2B') bs.D++; if (ev.r === '3B') bs.T++; if (ev.r === 'HR') bs.HR++; }
      if (R0.bb) bs.BB++; if (R0.ibb) bs.IBB++; if (R0.hbp) bs.HBP++; if (R0.k) bs.SO++;
      if (R0.sh) bs.SH++; if (R0.sf) bs.SF++; if (R0.intf) bs.INT++;
      if (R0.gidp && R0.bo) bs.GIDP++;
      // lanzador
      if (ps) {
        ps.BF++; if (R0.ab) ps.AB++;
        if (R0.h) { ps.H++; if (ev.r === '2B') ps.D++; if (ev.r === '3B') ps.T++; if (ev.r === 'HR') ps.HR++; }
        if (R0.bb) ps.BB++; if (R0.ibb) ps.IBB++; if (R0.hbp) ps.HBP++; if (R0.k) ps.SO++; if (R0.wp) ps.WP++;
        if (R0.sh) ps.SH++; if (R0.sf) ps.SF++;
      }
      if (R0.pb) { const c = defenseMap(s, dteam)[2]; if (c) F(s, c).PB++; }
      const res = applyMoves(s, ev, { result: R0, batterRunner });
      // fildeo
      // Regla 9.12(c): la interferencia del catcher siempre es error del catcher (si el anotador no marcó el error, se le pone)
      creditFielding(s, dteam, ev.fs, res.outs, R0.intf && !(ev.ef && ev.ef.length) ? [2] : ev.ef, R0.k && R0.bo, ev.cr);
      // impulsadas: las indica el anotador; por defecto se calculan con la Regla 9.04
      const rbi = ev.rbi != null ? ev.rbi : defaultRBI(ev, outsBefore, res.runsCount);
      bs.RBI += rbi;
      // texto
      const text = playText(ev, R0, bat, names, res.runsCount);
      let full = text;
      if (rbi) full += ` ${rbi} CI.`;
      if (res.outs) full += ` Out: ${s.outs}`;
      s.log.push({ ...tag, text: full, runs: res.scorers.length, code: ev.r, bat, pitches: s.seq.slice() });
      // siguiente bateador
      s.slot[team] = (s.slot[team] + 1) % Math.max(1, s.lineup[team].length);
      s.balls = 0; s.strikes = 0; s.seq = [];
      if (s.outs >= 3) endHalf(s);
      return;
    }
  }

  // Texto de la jugada al estilo del anotador: "Amaya falla con rolling al 2B (4-3)."
  function playText(ev, R0, bat, names, counted) {
    const n = names(bat);
    const L = parseSeq(ev.fs);
    const at = L.length ? ' al ' + POS[L[0]] : '';
    const seq = ev.fs ? ' (' + (String(ev.fs).match(/^[FLP]/i) ? String(ev.fs).toUpperCase() : (L.length === 1 ? ev.fs + 'U' : ev.fs)) + ')' : '';
    const dir = ev.dir ? (ev.dir === 'IF' ? ' dentro del cuadro' : ' por ' + DIR[ev.dir]) : '';
    const err = ev.ef && ev.ef.length ? ' del ' + POS[ev.ef[0]] : '';
    const T = {
      GO: `${n} falla con rolling${at}${seq}`, FO: `${n} falla con ${L.length && L[0] <= 6 ? 'elevado' : 'fly'}${at}${seq}`, LO: `${n} batea línea${at}${seq}`, PF: `${n} falla con foul fly${at}${seq}`,
      DP: `${n} batea para doble play${seq}`, DPR: `${n} batea para doble play${seq} y se embasa`, TP: `${n} batea para triple play${seq}`, TPR: `${n} batea para triple play${seq} y se embasa`,
      '1B': `${n} conecta hit${dir}`, '2B': `${n} conecta doble${dir}`, '3B': `${n} conecta triple${dir}`, HR: `${n} conecta jonrón${dir}`,
      BB: `${n} recibe base por bolas`, IBB: `${n} recibe base por bolas intencional`, HBP: `${n} es golpeado por el pitcher`, INT: `${n} llega a 1B por interferencia del catcher`,
      K: `${n} se poncha tirándole`, KC: `${n} se poncha cantado`, KWP: `${n} se poncha y llega a 1B por wild pitch`, KPB: `${n} se poncha y llega a 1B por passed ball`,
      KE: `${n} se poncha y llega a base por error${err}`, KFC: `${n} se poncha y llega a 1B por jugada de selección${seq}`,
      FC: `${n} se embasa por jugada de selección${seq}`, E: `${n} se embasa por error${err}`,
      SH: `${n} se sacrifica con toque${seq}`, SHFC: `${n} se sacrifica con toque y se embasa en jugada${seq}`, SHE: `${n} se sacrifica con toque y se embasa por error${err}`,
      SF: `${n} da elevado de sacrificio${at}${seq}`, SFE: `${n} da elevado de sacrificio y se embasa por error${err}`,
    };
    let text = T[ev.r] || (n + ': ' + R0.l.toLowerCase());
    // tercer strike no atrapado y out con tiro o toque del catcher (K 2-3 / K 2)
    if (R0.k && R0.bo && L.length && (ev.d3 || L.length > 1)) text += L.length > 1 ? `; tercer strike no atrapado, out en 1B (${L.join('-')})` : `; tercer strike no atrapado, lo toca el catcher (${L[0]}U)`;
    const parts = moveText(ev, names, counted);
    const bm = ev.mv.find(m => m.f === 0);
    if (bm && R0.g !== 'hit' && bm.to >= 2 && bm.to <= 3) parts.unshift('el bateador llega a ' + BASE[bm.to]);
    const errBy = ev.ef && ev.ef.length ? ' del ' + ev.ef.map(x => POS[x]).join(' y del ') : '';
    let errSaid = /error/.test(text);
    if (bm && R0.g === 'hit' && R0.tb < bm.to && bm.to <= 3) {
      if (errBy || bm.e) { parts.unshift('llega a ' + BASE[bm.to] + ' por error' + errBy); errSaid = true; }
      else parts.unshift('llega a ' + BASE[bm.to] + ' en el tiro');
    }
    if (errBy && !errSaid) text += ', con error' + errBy; // p. ej. jugada de selección o sencillo con error en el tiro a otra base
    text += '.';
    if (parts.length) { const p = parts.join(', '); text += ' ' + p.charAt(0).toUpperCase() + p.slice(1) + '.'; }
    return text;
  }

  function defaultRBI(ev, outsBefore, runsCount) {
    if (!runsCount) return 0;
    const R0 = RESULTS[ev.r];
    if (R0.gidp) return 0; // 9.04(b)(1)
    const scorers = ev.mv.filter(m => m.to === 4);
    if (R0.g === 'walk') return scorers.length; // bases llenas 9.04(a)(2)
    if (R0.g === 'k' && !R0.h) return 0;
    let n = 0;
    scorers.forEach(m => {
      if (!m.e) n++;
      else if (m.f === 3 && outsBefore < 2 && !R0.reachErr) n++; // 9.04(a)(3)
    });
    if (R0.reachErr) n = scorers.filter(m => m.f === 3 && outsBefore < 2 && !m.e).length;
    return n;
  }

  // ---------- Decisiones: ganador, perdedor, salvado (Regla 9.17, 9.19) ----------
  function decisions(s, game, cfg) {
    cfg = gameCfg(game, cfg);
    const out = { W: null, L: null, S: null };
    if (s.score.away === s.score.home) return out;
    const win = s.score.away > s.score.home ? 'away' : 'home', lose = otherTeam(win);
    const last = [...s.leadLog].reverse().find(x => x.team === win);
    if (!last) return out;
    let W = last.pitcher;
    const innings = (cfg && cfg.innings) || 9;
    const need = (innings >= 6 ? 5 : 4) * 3;
    if (W === s.starter[win] && (P(s, W).OUTS < need)) {
      const rel = s.pitchersUsed[win].filter(p => p !== s.starter[win]);
      if (rel.length) {
        // el relevista más efectivo: menos carreras, más outs
        W = rel.slice().sort((a, b) => (P(s, a).R - P(s, b).R) || (P(s, b).OUTS - P(s, a).OUTS))[0];
      }
    }
    out.W = W; out.L = last.loser || s.starter[lose];
    const fin = s.pitchersUsed[win][s.pitchersUsed[win].length - 1];
    if (fin && fin !== W && P(s, fin).OUTS >= 1) {
      const e = s.entry[fin];
      if (e && e.lead > 0) {
        const outs = P(s, fin).OUTS;
        if ((e.lead <= 3 && outs >= 3) || (e.lead <= e.onBase + 2) || outs >= 9) out.S = fin;
      }
    }
    return out;
  }

  // ---------- Reproducir un juego ----------
  /* Innings de un juego en particular (p. ej. dobles juegos a 7 innings): ajusta la categoría para ese juego.
     Los extra innings empiezan igual de seguido (si la categoría pone corredor desde el 10°, en un juego a 7 es desde el 8°). */
  function gameCfg(game, cfg) {
    const n = game && parseInt(game.innings, 10);
    if (!n || !cfg || n === (cfg.innings || 9)) return cfg;
    const base = cfg.innings || 9, ex = cfg.extra || { from: base + 1, bases: [] };
    return { ...cfg, innings: n, extra: { ...ex, from: Math.max(n + 1, (ex.from || base + 1) - (base - n)) } };
  }
  function replay(game, names, cfg) {
    cfg = gameCfg(game, cfg);
    const s = newState(game);
    s.cfg = cfg;
    ['away', 'home'].forEach(t => {
      s.lineup[t].forEach(x => addAppear(s, t, x.p));
      if (s.pitcher[t]) { addPitcher(s, t, s.pitcher[t]); P(s, s.pitcher[t]).GS = 1; P(s, s.pitcher[t]).G = 1; }
      if (s.pitcher[t] && !s.appeared[t].includes(s.pitcher[t])) { /* lanzador sin turno al bate (con bateador asignado) */ }
    });
    (game.events || []).forEach((ev, i) => { s._i = i; apply(s, ev, names, cfg); });
    // conteo oficial de lanzamientos (lo agrega el importador a los juegos anotados a mano; las jugadas no cambian)
    if (game.npOverride) Object.entries(game.npOverride).forEach(([p, v]) => { const ps = s.pit[p]; if (ps && v) { if (v.NP != null) ps.NP = v.NP; if (v.STR != null) ps.STR = v.STR; } });
    const t = offense(s);
    s.offense = t; s.defense = defense(s);
    const L = s.lineup[t];
    s.batter = L.length ? L[s.slot[t] % L.length].p : null;
    s.onDeck = L.length ? L[(s.slot[t] + 1) % L.length].p : null;
    s.inHole = L.length ? L[(s.slot[t] + 2) % L.length].p : null;
    s.curPitcher = s.pitcher[s.defense];
    s.defMap = { away: defenseMap(s, 'away'), home: defenseMap(s, 'home') };
    // juegos jugados
    ['away', 'home'].forEach(tm => s.appeared[tm].forEach(p => { B(s, p).G = 1; F(s, p).G = 1; }));
    s.pitchersUsed.away.concat(s.pitchersUsed.home).forEach(p => { P(s, p).G = 1; F(s, p).G = 1; });
    if (game.status === 'final') {
      const d = decisions(s, game, cfg);
      if (game.decOverride) ['W', 'L', 'S'].forEach(k => { if (k in game.decOverride) d[k] = game.decOverride[k] || null; });
      s.decisions = d;
      if (d.W) P(s, d.W).W = 1; if (d.L) P(s, d.L).L = 1; if (d.S) P(s, d.S).S = 1;
      ['away', 'home'].forEach(tm => {
        if (s.pitchersUsed[tm].length === 1) { const p = s.pitchersUsed[tm][0]; P(s, p).CG = 1; if (s.score[otherTeam(tm)] === 0) P(s, p).SHO = 1; }
      });
      // si el juego terminó a mitad de inning (dejado en el campo), cuenta los quedados en base
      if (s.outs > 0 || s.bases.some(Boolean)) s.lob[s.offense] += s.bases.filter(Boolean).length;
    } else s.decisions = { W: null, L: null, S: null };
    s.inningsPlayed = Math.max(s.line.away.filter((x, i) => i < s.inning).length, 1);
    return s;
  }

  /* Cuadre del box score (Regla 9.03 c):
     VB + BB + GP + SH + SF + interferencias (+ corredores colocados en extra innings, Regla 7.01 b)
     = carreras + quedados en base + outs de la defensa contraria */
  function proof(s) {
    const r = {};
    ['away', 'home'].forEach(t => {
      let left = s.tieRunners[t], right = 0;
      s.appeared[t].forEach(p => { const b = s.bat[p]; if (!b) return; left += b.AB + b.BB + b.HBP + b.SH + b.SF + b.INT; });
      let po = 0; s.appeared[otherTeam(t)].concat(s.pitchersUsed[otherTeam(t)]).filter((v, i, a) => a.indexOf(v) === i).forEach(p => { if (s.fld[p]) po += s.fld[p].PO; });
      right = s.score[t] + s.lob[t] + po;
      r[t] = { left, right, ok: left === right };
    });
    return r;
  }

  // ---------- Agregados de temporada ----------
  function aggregate(games, names, cfg) {
    const bat = {}, pit = {}, fld = {}, logs = {};
    const add = (dst, src) => { Object.keys(src).forEach(k => { dst[k] = (dst[k] || 0) + src[k]; }); };
    games.forEach(g => {
      if (g.status === 'scheduled') return;
      const s = replay(g, names, cfg);
      Object.entries(s.bat).forEach(([p, st]) => { add(bat[p] || (bat[p] = emptyBat()), st); (logs[p] || (logs[p] = {}))[g.id] = { g, bat: st }; });
      Object.entries(s.pit).forEach(([p, st]) => { if (!st.BF && !st.OUTS) return; add(pit[p] || (pit[p] = emptyPit()), st); const L = logs[p] || (logs[p] = {}); (L[g.id] || (L[g.id] = { g })).pit = st; });
      Object.entries(s.fld).forEach(([p, st]) => { add(fld[p] || (fld[p] = emptyFld()), st); });
    });
    return { bat, pit, fld, logs };
  }
  const rate = (n, d) => (d ? n / d : null);
  function batRates(b) {
    const avg = rate(b.H, b.AB), obp = rate(b.H + b.BB + b.HBP, b.AB + b.BB + b.HBP + b.SF), slg = rate(b.TB, b.AB);
    return { AVG: avg, OBP: obp, SLG: slg, OPS: (obp == null && slg == null) ? null : (obp || 0) + (slg || 0) };
  }
  function pitRates(p, eraBase) {
    const ip = p.OUTS / 3;
    return { IP: ip, ERA: ip ? (p.ER * (eraBase || 9)) / ip : (p.ER ? Infinity : null), WHIP: ip ? (p.BB + p.H) / ip : null, OAVG: rate(p.H, p.AB), K9: ip ? p.SO * 9 / ip : null };
  }
  function fldRates(f) { const ch = f.PO + f.A + f.E; return { TC: ch, FPCT: ch ? (f.PO + f.A) / ch : null }; }

  // ---------- Tabla de posiciones ----------
  function standings(games, teams, cfg) {
    const T = {};
    teams.forEach(t => { T[t.id] = { team: t, JJ: 0, JG: 0, JP: 0, JE: 0, CA: 0, CP: 0, casa: [0, 0], ruta: [0, 0], res: [] }; });
    games.filter(g => g.status === 'final').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')) || a.num - b.num).forEach(g => {
      const s = replay(g, null, cfg);
      const A = T[g.away], H = T[g.home];
      if (!A || !H) return;
      const a = s.score.away, h = s.score.home;
      [[A, a, h, 'ruta'], [H, h, a, 'casa']].forEach(([X, f, c, where]) => {
        X.JJ++; X.CA += f; X.CP += c;
        if (f > c) { X.JG++; X[where][0]++; X.res.push('G'); }
        else if (f < c) { X.JP++; X[where][1]++; X.res.push('P'); }
        else { X.JE++; X.res.push('E'); }
      });
    });
    const rows = Object.values(T).map(x => {
      const ave = (x.JG + x.JP) ? x.JG / (x.JG + x.JP) : 0;
      let streak = '';
      if (x.res.length) { const last = x.res[x.res.length - 1]; let n = 0; for (let i = x.res.length - 1; i >= 0 && x.res[i] === last; i--) n++; streak = last + '-' + n; }
      const u10 = x.res.slice(-10); const u = u10.filter(r => r === 'G').length + '-' + u10.filter(r => r === 'P').length;
      return { ...x, AVE: ave, RACHA: streak, U10: u, DIFR: x.CA - x.CP };
    });
    rows.sort((a, b) => (b.AVE - a.AVE) || (b.JG - a.JG) || (b.DIFR - a.DIFR) || a.team.name.localeCompare(b.team.name));
    const lead = rows[0];
    rows.forEach(r => { r.DIF = lead ? ((lead.JG - r.JG) + (r.JP - lead.JP)) / 2 : 0; });
    return rows;
  }

  // ---------- Formatos venezolanos ----------
  const fmtAvg = v => (v == null ? '—' : (v >= 1 ? v.toFixed(3) : v.toFixed(3).replace(/^0/, '')));
  const fmtIP = outs => Math.floor(outs / 3) + '.' + (outs % 3);
  const fmt2 = v => (v == null ? '—' : v === Infinity ? '∞' : v.toFixed(2));

  // ---------- Movimientos por defecto (lo que el anotador confirma o corrige) ----------
  function defaultMoves(state, code, batter) {
    const b = state.bases.map(r => (r ? r.p : null));
    const occ = [1, 2, 3].filter(i => b[i - 1]);
    const mv = [];
    const push = (f, to, extra) => mv.push({ p: f === 0 ? batter : b[f - 1], f, to, ...(extra || {}) });
    const forcedFrom = f => { for (let g = 1; g < f; g++) if (!b[g - 1]) return false; return true; };
    const adv = n => occ.forEach(f => push(f, Math.min(4, f + n)));
    const stay = () => occ.forEach(f => push(f, f));
    const forceAdv = () => occ.forEach(f => push(f, forcedFrom(f) ? f + 1 : f));
    const leadForced = () => { let lead = 0; for (let f = 1; f <= 3; f++) { if (b[f - 1] && forcedFrom(f)) lead = f; } return lead; };
    switch (code) {
      case '1B': adv(1); push(0, 1); break;
      case '2B': adv(2); push(0, 2); break;
      case '3B': adv(3); push(0, 3); break;
      case 'HR': adv(4); push(0, 4); break;
      case 'BB': case 'IBB': case 'HBP': case 'INT': forceAdv(); push(0, 1); break;
      case 'E': case 'KE': case 'SHE': adv(1); push(0, 1, { e: true }); break;
      case 'KWP': case 'KPB': forceAdv(); push(0, 1); break;
      case 'FC': case 'KFC': case 'SHFC': { const lead = leadForced(); occ.forEach(f => push(f, f === lead ? 0 : (f < lead ? f + 1 : f))); push(0, 1); break; }
      case 'DP': if (b[0]) occ.forEach(f => push(f, f === 1 ? 0 : f)); else stay(); push(0, 0); break;
      case 'DPR': { const o = occ.slice(0, 2); occ.forEach(f => push(f, o.includes(f) ? 0 : f)); push(0, 1); break; }
      case 'TP': occ.forEach(f => push(f, 0)); push(0, 0); break;
      case 'TPR': occ.forEach(f => push(f, 0)); push(0, 1); break;
      case 'SF': case 'SFE': occ.forEach(f => push(f, f === 3 ? 4 : f)); push(0, code === 'SFE' ? 1 : 0); break;
      case 'SH': adv(1); push(0, 0); break;
      default: stay(); push(0, 0);
    }
    return mv;
  }


  /* Verifica que cada jugada mueva a los corredores que de verdad estaban en base.
     Se usa al corregir una jugada vieja: si cambia quién quedó en base, las siguientes pueden quedar mal. */
  function checkGame(game, names, cfg) {
    names = names || (p => p);
    const s = replay({ ...game, events: [], status: 'live' }, null, cfg);
    const issues = [];
    (game.events || []).forEach((ev, i) => {
      if ((ev.t === 'pa' || ev.t === 'rn') && Array.isArray(ev.mv)) {
        const occ = s.bases.map(r => (r ? r.p : null));
        const where = `(${s.half === 0 ? 'alto' : 'bajo'} del ${s.inning}°)`;
        ev.mv.forEach(m => { if (m.f > 0 && occ[m.f - 1] !== m.p) issues.push({ i, text: `${names(m.p)} no estaba en ${BASE[m.f]} ${where}.` }); });
        occ.forEach((p, j) => { if (p && !ev.mv.some(m => m.f === j + 1)) issues.push({ i, text: `Falta indicar qué hizo ${names(p)}, que estaba en ${BASE[j + 1]} ${where}.` }); });
        const outs = ev.mv.filter(m => m.to === 0).length;
        if (s.outs + outs > 3) issues.push({ i, text: `Hay más de tres outs en el inning ${where}.` });
        const seen = {}; ev.mv.forEach(m => { if (m.to >= 1 && m.to <= 3) { if (seen[m.to]) issues.push({ i, text: `Dos corredores quedaron en ${BASE[m.to]} ${where}.` }); seen[m.to] = 1; } });
      }
      s._i = i; apply(s, ev, null, cfg);
    });
    return issues;
  }

  /* ¿Terminó el juego? (Regla 7.01 y nocaut de la categoría). Devuelve 'regular', 'walkoff', 'mercy' o null. */
  function gameOver(st, cfg) {
    cfg = st.cfg || cfg; // el estado ya trae los innings de ese juego
    const N = (cfg && cfg.innings) || 9, a = st.score.away, h = st.score.home;
    const started = st.log.some(l => l.inning === st.inning && l.half === st.half && !l.info);
    const mercy = (cfg && cfg.mercy) || [];
    if (!started) {
      if (st.half === 1) { // terminó el alto del inning actual
        if (st.inning >= N && h > a) return 'regular';
        for (const m of mercy) if (st.inning >= m.after && h - a >= m.diff) return 'mercy';
      } else if (st.inning > 1) { // terminó el bajo del inning anterior
        const i = st.inning - 1;
        if (i >= N && a !== h) return 'regular';
        for (const m of mercy) if (i >= m.after && Math.abs(a - h) >= m.diff) return 'mercy';
      }
    } else if (st.half === 1) {
      if (st.inning >= N && h > a) return 'walkoff';
      for (const m of mercy) if (st.inning >= m.after && h - a >= m.diff) return 'mercy';
    }
    return null;
  }

  // Estadísticas de temporada para la transmisión: totales importados (player.ext, hasta el día ext.asOf)
  // más lo anotado en La Pizarra desde ese día (incluye el juego en curso). Sin ext: solo lo de La Pizarra.
  function seasonLine(pl, b, p, eraBase) {
    const x = (pl && pl.ext) || {}, xb = x.bat || {}, xp = x.pit || {}; b = b || {}; p = p || {};
    const AB = (xb.AB || 0) + (b.AB || 0), Hh = (xb.H || 0) + (b.H || 0), OUTS = (xp.OUTS || 0) + (p.OUTS || 0), ER = (xp.ER || 0) + (p.ER || 0);
    const avg = AB ? Hh / AB : 0, era = OUTS ? ER * (eraBase || 9) * 3 / OUTS : (ER ? Infinity : 0);
    return {
      source: x.mlb ? 'mlb' : 'pizarra', asOf: x.asOf || null,
      G: (xb.G || 0) + (b.G || 0), AB, H: Hh, HR: (xb.HR || 0) + (b.HR || 0), RBI: (xb.RBI || 0) + (b.RBI || 0), BB: (xb.BB || 0) + (b.BB || 0), SO: (xb.SO || 0) + (b.SO || 0),
      AVE: fmtAvg(avg).replace('—', '.000'),
      OUTS, IP: fmtIP(OUTS), ER, ERA: era === Infinity ? '∞' : fmt2(era), W: (xp.W || 0) + (p.W || 0), L: (xp.L || 0) + (p.L || 0), SV: (xp.SV || 0) + (p.SV || 0),
      PSO: (xp.SO || 0) + (p.SO || 0), PBB: (xp.BB || 0) + (p.BB || 0),
    };
  }
  // Innings a mostrar en la pizarra: un juego terminado no muestra el inning siguiente que nunca empezó
  function boardInnings(st, final, cfg) {
    let a = st.line.away.length; const h = st.line.home.length;
    // el juego ya terminó (aunque el anotador todavía no le haya dado a «Finalizar»): no se muestra el inning siguiente vacío
    if ((final || gameOver(st, cfg)) && a > h && st.half === 0 && st.outs === 0 && !st.bases.some(Boolean) && !st.line.away[a - 1]) a--;
    return Math.max(((st.cfg || cfg) && (st.cfg || cfg).innings) || 9, a, h);
  }
  // Crónica automática del juego (la misma que propone la pantalla de cerrar el juego)
  function chronicle(st, A, H, names, cfg) {
    if (st.score.away === st.score.home) return `${A} y ${H} empataron ${st.score.away} a ${st.score.home}.`;
    const win = st.score.away > st.score.home ? A : H, lose = win === A ? H : A, side = win === A ? 'away' : 'home';
    const ws = Math.max(st.score.away, st.score.home), ls = Math.min(st.score.away, st.score.home);
    const over = gameOver(st, cfg);
    let t = `${win} ${over === 'mercy' ? 'ganaron por nocaut' : over === 'walkoff' ? 'dejaron en el terreno' : 'vencieron'} ${ws} a ${ls} a ${lose}.`;
    const star = st.appeared[side].map(p => ({ p, b: st.bat[p] })).filter(x => x.b).sort((x, y) => (y.b.H * 2 + y.b.RBI * 2 + y.b.HR * 3) - (x.b.H * 2 + x.b.RBI * 2 + x.b.HR * 3))[0];
    if (star && star.b.H) t += ` ${names(star.p)} fue la figura con ${star.b.H} hit${star.b.H > 1 ? 's' : ''} en ${star.b.AB} turnos${star.b.RBI ? ' y ' + star.b.RBI + ' impulsada' + (star.b.RBI > 1 ? 's' : '') : ''}${star.b.HR ? ', incluido un jonrón' : ''}.`;
    const d = st.decisions || {};
    if (d.W) { const p = st.pit[d.W]; t += ` La victoria fue para ${names(d.W)} (${fmtIP(p.OUTS)} IP, ${p.SO} SO)${d.S ? ' y ' + names(d.S) + ' se apuntó el salvado' : ''}${d.L ? '; ' + names(d.L) + ' cargó con la derrota' : ''}.`; }
    return t;
  }
  // Roster por secciones: Outfielders, Infielders (con catchers), Lanzadores y Utility
  const ROSTER_GROUPS = [['of', 'Outfielders'], ['if', 'Infielders'], ['p', 'Lanzadores'], ['ut', 'Utility']];
  const POS_ORDER = { LF: 1, CF: 2, RF: 3, OF: 4, C: 1, '1B': 2, '2B': 3, '3B': 4, SS: 5, IF: 6, P: 1 };
  const rosterGroup = pos => (pos === 'P' ? 'p' : ['LF', 'CF', 'RF', 'OF'].includes(pos) ? 'of' : ['C', '1B', '2B', '3B', 'SS', 'IF'].includes(pos) ? 'if' : 'ut');
  function rosterGroups(players) {
    const last = n => String(n || '').split(' ').slice(1).join(' ') || String(n || '');
    return ROSTER_GROUPS.map(([key, label]) => ({ key, label, list: players.filter(p => rosterGroup(p.pos) === key).sort((a, b) => (POS_ORDER[a.pos] || 9) - (POS_ORDER[b.pos] || 9) || last(a.name).localeCompare(last(b.name), 'es')) })).filter(g => g.list.length);
  }
  const api = { gameCfg, hitter, posLabel, seasonLine, boardInnings, chronicle, rosterGroup, rosterGroups, POS, POS_NUM, BASE, DIR, RESULTS, RUNNER_EVENTS, PITCH, parseSeq, replay, apply, aggregate, standings, batRates, pitRates, fldRates, fmtAvg, fmtIP, fmt2, defaultMoves, defaultRBI, proof, checkGame, gameOver, decisions, emptyBat, emptyPit, emptyFld };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LP = root.LP || {}; root.LP.engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
