// Genera los datos de ejemplo de La Pizarra (js/demo-data.js).
// Simulación determinista, lanzamiento por lanzamiento, usando el mismo motor de reglas de la página.
const fs = require('fs');
const path = require('path');
const E = require('../public/js/engine.js');

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const wpick = w => { let t = 0; for (const k in w) t += w[k]; let r = rnd() * t; for (const k in w) { r -= w[k]; if (r < 0) return k; } return Object.keys(w)[0]; };
const chance = p => rnd() < p;

// ---------- Personas ----------
const NOMBRES = ['José', 'Luis', 'Carlos', 'Jesús', 'Miguel', 'Pedro', 'Juan', 'Rafael', 'Andrés', 'Daniel', 'Javier', 'Ricardo', 'Eduardo', 'Francisco', 'Manuel', 'Héctor', 'Alberto', 'Víctor', 'Gabriel', 'Óscar', 'Ramón', 'Wilmer', 'Yonder', 'Freddy', 'Omar', 'Gustavo', 'Alexander', 'Ronald', 'Edgar', 'Richard', 'Jhonny', 'Félix', 'Orlando', 'Reinaldo', 'Elvis', 'Nelson', 'Wilfredo', 'Argenis', 'Henry', 'Douglas', 'Yohan', 'Enmanuel', 'Kelvin', 'Anderson', 'Jean', 'Moisés', 'Santiago', 'Sebastián', 'Diego', 'Samuel', 'Matías', 'Thiago', 'Adrián', 'Isaac', 'Leonardo', 'Julio', 'Arturo', 'Ángel', 'Emilio', 'César'];
const APELLIDOS = ['González', 'Rodríguez', 'Pérez', 'Hernández', 'García', 'Martínez', 'López', 'Sánchez', 'Ramírez', 'Torres', 'Díaz', 'Rojas', 'Morales', 'Rivas', 'Mendoza', 'Salazar', 'Herrera', 'Castillo', 'Medina', 'Ortega', 'Silva', 'Flores', 'Vargas', 'Blanco', 'León', 'Moreno', 'Suárez', 'Rincón', 'Contreras', 'Guerrero', 'Bastidas', 'Briceño', 'Colmenares', 'Echeverría', 'Figueroa', 'Gil', 'Guevara', 'Linares', 'Marcano', 'Mujica', 'Narváez', 'Ochoa', 'Palacios', 'Quintero', 'Rangel', 'Sequera', 'Tovar', 'Urbina', 'Villegas', 'Zambrano', 'Aponte', 'Barrios', 'Chirinos', 'Duarte', 'Escalona', 'Farías', 'Gutiérrez', 'Hidalgo', 'Lugo', 'Maita'];
const usedNames = new Set();
function person() {
  for (let i = 0; i < 50; i++) { const n = pick(NOMBRES) + ' ' + pick(APELLIDOS); if (!usedNames.has(n)) { usedNames.add(n); return n; } }
  return pick(NOMBRES) + ' ' + pick(APELLIDOS) + ' ' + pick(APELLIDOS);
}

// ---------- Campeonatos ----------
const champs = [
  {
    id: 'MASTER26', name: 'Liga Master Metropolitana 2026', short: 'Master Metropolitana', season: '2026', phase: 'Temporada regular',
    org: 'Asociación Master Metropolitana (ejemplo)', color: '#0b1d42', accent: '#c50a2b', status: 'activo',
    categories: [
      { id: 'master', name: 'Master', ages: '40 a 49 años', innings: 7, dh: true, mercy: [{ after: 5, diff: 10 }, { after: 3, diff: 15 }], extra: { from: 8, bases: [2] }, qual: { pa: 2.1, ip: 1.0 }, eraBase: 9, pitchLimit: 0, groups: ['A'] },
      { id: 'supermaster', name: 'Super Master', ages: '50 años o más', innings: 7, dh: true, mercy: [{ after: 5, diff: 10 }, { after: 3, diff: 15 }], extra: { from: 8, bases: [1, 2] }, qual: { pa: 2.1, ip: 1.0 }, eraBase: 9, pitchLimit: 0, groups: ['A'] },
    ],
  },
  {
    id: 'MENORES26', name: 'Torneo de Menores Valle Verde 2026', short: 'Menores Valle Verde', season: '2026', phase: 'Clasificatorio',
    org: 'Liga de Menores Valle Verde (ejemplo)', color: '#c50a2b', accent: '#0b1d42', status: 'activo',
    categories: [
      { id: 'preinfantil', name: 'Preinfantil', ages: '9 y 10 años', innings: 6, dh: false, mercy: [{ after: 4, diff: 10 }, { after: 3, diff: 15 }], extra: { from: 7, bases: [1, 2] }, qual: { pa: 2.0, ip: 1.0 }, eraBase: 9, pitchLimit: 65, groups: ['A'] },
      { id: 'infantil', name: 'Infantil', ages: '11 y 12 años', innings: 6, dh: false, mercy: [{ after: 4, diff: 10 }, { after: 3, diff: 15 }], extra: { from: 7, bases: [2] }, qual: { pa: 2.0, ip: 1.0 }, eraBase: 9, pitchLimit: 75, groups: ['A', 'B'] },
      { id: 'junior', name: 'Junior', ages: '15 y 16 años', innings: 7, dh: true, mercy: [{ after: 5, diff: 10 }], extra: { from: 8, bases: [2] }, qual: { pa: 2.7, ip: 1.0 }, eraBase: 9, pitchLimit: 95, groups: ['A'] },
    ],
  },
];

const TEAMS = {
  master: ['Halcones de Catia', 'Pumas de El Valle', 'Toros de Antímano', 'Gavilanes de La Vega', 'Zorros de Chacao', 'Búfalos de Petare'],
  supermaster: ['Veteranos de Caricuao', 'Cóndores de El Paraíso', 'Lobos de San Agustín', 'Venados de El Junquito', 'Coyotes de Los Teques', 'Delfines del Litoral'],
  preinfantil: ['Academia Los Cortijos', 'Criollitos de Montalbán', 'Pequeños Gigantes', 'Escuela San Bernardino', 'Academia El Cafetal', 'Semillero La Florida'],
  infantil: ['Academia Los Cortijos', 'Criollitos de Montalbán', 'Pequeños Gigantes', 'Escuela San Bernardino', 'Academia El Cafetal', 'Semillero La Florida', 'Tigritos de Guarenas', 'Diamante Juvenil'],
  junior: ['Academia Los Cortijos', 'Prospectos del Ávila', 'Escuela San Bernardino', 'Academia El Cafetal', 'Diamante Juvenil', 'Prospectos de Guatire'],
};
const ABBR = n => { const w = n.replace(/\b(de|del|la|las|los|el)\b/gi, '').trim().split(/\s+/); return (w.length > 1 ? (w[0].slice(0, 2) + w[w.length - 1][0]) : w[0].slice(0, 3)).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
const COLORS = ['#0b1d42', '#c50a2b', '#1f5fa8', '#2c7a4b', '#d9822b', '#5b2a86', '#1a1a1a', '#0f7c86', '#a0522d', '#b8912a'];
const STADIUMS = ['Estadio Comunal El Paraíso', 'Campo Los Mangos', 'Estadio La Pradera', 'Campo Municipal Valle Verde', 'Estadio Brisas del Ávila'];

const teams = {}, players = {};
let pidN = 1000;
function makeTeam(champ, cat, name, idx) {
  const id = champ.id + '-' + cat.id + '-' + (idx + 1);
  const t = { id, champ: champ.id, cat: cat.id, group: cat.groups[idx % cat.groups.length], name, abbr: ABBR(name), color: COLORS[(idx * 3 + cat.id.length) % COLORS.length], manager: person(), players: [] };
  const plan = ['P', 'P', 'P', 'P', 'C', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'UT', 'UT'];
  const nums = new Set();
  plan.forEach(pos => {
    let num; do { num = 1 + Math.floor(rnd() * 60); } while (nums.has(num)); nums.add(num);
    const pid = 'p' + (pidN++);
    const bats = wpick({ D: 70, Z: 22, A: 8 }), throws = pos === 'P' ? wpick({ D: 72, Z: 28 }) : wpick({ D: 88, Z: 12 });
    const pl = { id: pid, team: id, name: person(), num, pos, bats, throws, skill: 0.85 + rnd() * 0.3 };
    players[pid] = pl; t.players.push(pid);
  });
  teams[id] = t;
  return t;
}

// ---------- Simulación de un juego ----------
const WEIGHTS = {
  adult: { '1B': 15, '2B': 4.5, '3B': 0.8, HR: 1.6, BB: 9, HBP: 1.3, E: 2.6, K: 16, KC: 4, GO: 22, FO: 14, LO: 5, PF: 2 },
  kid: { '1B': 14, '2B': 4, '3B': 1.5, HR: 0.5, BB: 13, HBP: 2, E: 5.5, K: 17, KC: 5, GO: 19, FO: 11, LO: 3, PF: 1.5 },
};
const GOF = { 6: 30, 4: 28, 5: 22, 3: 12, 1: 8 };
const FOF = { 7: 20, 8: 24, 9: 20, 6: 9, 4: 9, 5: 7, 2: 4, 3: 4 };
const LOF = { 7: 18, 8: 18, 9: 18, 6: 14, 4: 14, 5: 10, 1: 4, 3: 4 };

function curInfo(s) {
  const t = s.half === 0 ? 'away' : 'home', d = s.half === 0 ? 'home' : 'away';
  const L = s.lineup[t];
  return { t, d, batter: L[s.slot[t] % L.length].p, pitcher: s.pitcher[d] };
}

function pitchSeq(result, kid) {
  let b = 0, st = 0; const seq = [];
  const pBall = kid ? 0.42 : 0.37;
  const target = result;
  const fill = (endBalls, endStrikes) => {
    // genera lanzamientos hasta dejar la cuenta en (<=3, <=2) antes del lanzamiento final
    const n = Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      if (chance(pBall) && b < endBalls) { seq.push('B'); b++; }
      else if (st < endStrikes) { seq.push(chance(0.5) ? 'C' : 'S'); st++; }
      else if (st === 2 && chance(0.4)) seq.push('F');
    }
  };
  if (target === 'BB' || target === 'IBB') { if (target === 'IBB') return 'BBBB'; fill(3, 2); while (b < 3) { seq.push('B'); b++; } seq.push('B'); return seq.join(''); }
  if (target === 'HBP') { fill(3, 2); seq.push('H'); return seq.join(''); }
  if (target === 'K' || target === 'KC' || target === 'KWP' || target === 'KPB' || target === 'KE' || target === 'KFC') { fill(3, 2); while (st < 2) { seq.push(chance(0.5) ? 'C' : 'S'); st++; } if (chance(0.3)) seq.push('F'); seq.push(target === 'KC' ? 'C' : 'S'); return seq.join(''); }
  fill(3, 2); seq.push('X'); return seq.join('');
}

function simGame(g, cat, tA, tH, cutAt) {
  const kid = !cat.dh || cat.id === 'preinfantil' || cat.id === 'infantil';
  const W = kid && cat.id !== 'junior' ? WEIGHTS.kid : WEIGHTS.adult;
  const buildLineup = (team, starterIdx) => {
    const ps = team.players.map(id => players[id]);
    const pitchers = ps.filter(p => p.pos === 'P');
    const sp = pitchers[starterIdx % pitchers.length];
    const need = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    const used = new Set([sp.id]);
    const field = need.map(pos => { const p = ps.find(x => x.pos === pos && !used.has(x.id)) || ps.find(x => x.pos === 'UT' && !used.has(x.id)); used.add(p.id); return { p: p.id, pos }; });
    let order = field.slice().sort(() => rnd() - 0.5);
    if (cat.dh) { const dh = ps.find(x => x.pos === 'UT' && !used.has(x.id)) || ps.find(x => !used.has(x.id) && x.pos !== 'P'); used.add(dh.id); order.splice(3 + Math.floor(rnd() * 3), 0, { p: dh.id, pos: 'BA' }); }
    else order.splice(8, 0, { p: sp.id, pos: 'P' });
    return { order, sp: sp.id, bullpen: pitchers.filter(p => p.id !== sp.id).map(p => p.id), bench: ps.filter(p => !used.has(p.id) && p.pos !== 'P').map(p => p.id) };
  };
  const la = buildLineup(tA, g.num), lh = buildLineup(tH, g.num + 1);
  g.lineups = { away: la.order, home: lh.order };
  g.pitchers = { away: la.sp, home: lh.sp };
  g.events = [];
  const pens = { away: la.bullpen.slice(), home: lh.bullpen.slice() };
  const benches = { away: la.bench.slice(), home: lh.bench.slice() };
  const s = E.replay({ ...g, events: [] });
  const push = ev => { g.events.push(ev); E.apply(s, ev, null, cat); };
  const N = cat.innings;
  const limit = cat.pitchLimit || 100;
  const pinchDone = { away: false, home: false };
  const checkEnd = (prevKey) => {
    const a = s.score.away, h = s.score.home;
    const key = s.inning + ':' + s.half;
    if (key !== prevKey) {
      const [pi, ph] = prevKey.split(':').map(Number);
      if (ph === 0) { // terminó el alto de pi
        if (pi >= N && h > a) return 'regular';
        for (const m of cat.mercy) if (pi >= m.after && h - a >= m.diff) return 'mercy';
      } else { // terminó el bajo de pi
        if (pi >= N && a !== h) return 'regular';
        for (const m of cat.mercy) if (pi >= m.after && Math.abs(a - h) >= m.diff) return 'mercy';
        if (pi >= 12) return 'limit';
      }
    } else if (s.half === 1) {
      if (s.inning >= N && h > a) return 'walkoff';
      for (const m of cat.mercy) if (s.inning >= m.after && h - a >= m.diff) return 'mercy';
    }
    return null;
  };
  let prevHalf = '';
  for (let guard = 0; guard < 2000; guard++) {
    const key = s.inning + ':' + s.half;
    if (key !== prevHalf) {
      // inicio de media entrada: cambios de lanzador y regla de extra innings
      const info = curInfo(s);
      const P = s.pit[info.pitcher];
      const np = P ? P.NP : 0;
      const runs = P ? P.R : 0;
      if (pens[info.d].length && (np >= limit * 0.85 || (runs >= 6 && s.inning >= 3) || (cat.dh && np >= 90))) push({ t: 'sub', k: 'pit', team: info.d, p: pens[info.d].shift() });
      if (s.inning >= cat.extra.from) {
        const L = s.lineup[info.t]; const b = [null, null, null];
        cat.extra.bases.slice().reverse().forEach((base, i) => { const sl = (s.slot[info.t] - 1 - i + L.length * 2) % L.length; b[base - 1] = L[sl].p; });
        push({ t: 'tie', bases: b });
      }
      if (s.inning >= N - 2 && !pinchDone[info.t] && benches[info.t].length && chance(0.35)) {
        pinchDone[info.t] = true;
        const L = s.lineup[info.t]; const slot = s.slot[info.t] % L.length; const ph = benches[info.t].shift();
        if (L[slot].pos !== 'P') push({ t: 'sub', k: 'bat', team: info.t, slot, p: ph });
      }
      prevHalf = key;
    }
    if (cutAt && g.events.length >= cutAt) break;
    const info = curInfo(s);
    // jugadas de corredores antes del turno
    const r1 = s.bases[0], r2 = s.bases[1], r3 = s.bases[2];
    if (r1 && !r2 && chance(kid ? 0.14 : 0.06)) {
      const ok = chance(kid ? 0.72 : 0.65);
      const before = s.inning + ':' + s.half;
      push({ t: 'rn', k: ok ? 'SB' : 'CS', mv: [{ p: r1.p, f: 1, to: ok ? 2 : 0 }].concat(r3 ? [{ p: r3.p, f: 3, to: 3 }] : []), fs: ok ? undefined : '2-6' });
      const why = checkEnd(before); if (why) { g.endReason = why; break; }
      continue;
    }
    if ((r1 || r2 || r3) && chance(kid ? 0.06 : 0.02)) {
      const k = wpick({ WP: 6, PB: 3, BK: 1 });
      const mv = []; [3, 2, 1].forEach(f => { const r = s.bases[f - 1]; if (r) mv.push({ p: r.p, f, to: Math.min(4, f + 1), e: k === 'PB' }); });
      const before = s.inning + ':' + s.half;
      push({ t: 'rn', k, mv });
      const why = checkEnd(before); if (why) { g.endReason = why; break; }
      continue;
    }
    let r = wpick(W);
    const occ = s.bases.map(Boolean);
    if (r === 'GO' && occ[0] && s.outs < 2 && chance(0.33)) r = 'DP';
    else if (r === 'GO' && (occ[0]) && chance(0.18)) r = 'FC';
    if ((r === 'FO') && occ[2] && s.outs < 2 && chance(0.55)) r = 'SF';
    if (kid && occ[0] && !occ[2] && s.outs === 0 && chance(0.1)) r = 'SH';
    if (r === 'K' && kid && chance(0.08)) r = wpick({ KWP: 2, KPB: 1, KE: 1 });
    const ev = { t: 'pa', r, ps: pitchSeq(r, kid) };
    // secuencia de fildeo y dirección
    if (r === '1B') ev.dir = chance(0.08) ? 'IF' : wpick({ LF: 1, CF: 1.1, RF: 1 });
    if (r === '2B' || r === '3B' || r === 'HR') ev.dir = wpick({ LF: 1, CF: 1, RF: 1 });
    if (r === 'GO') { const f = +wpick(GOF); ev.fs = f === 3 ? (chance(0.5) ? '3' : '3-1') : f + '-3'; }
    if (r === 'FO') ev.fs = 'F' + wpick(FOF);
    if (r === 'LO') ev.fs = 'L' + wpick(LOF);
    if (r === 'PF') ev.fs = 'F' + wpick({ 2: 3, 3: 3, 5: 3, 7: 1, 9: 1 });
    if (r === 'SF') ev.fs = 'F' + wpick({ 7: 1, 8: 1.2, 9: 1 });
    if (r === 'DP') ev.fs = wpick({ '6-4-3': 4, '4-6-3': 3, '5-4-3': 2, '1-6-3': 1 });
    if (r === 'FC') { const f = s.bases; const lead = f[0] && f[1] && f[2] ? 3 : f[0] && f[1] ? 2 : 1; ev.fs = lead === 3 ? wpick({ '5-2': 2, '6-2': 2, '4-2': 1, '1-2': 1 }) : lead === 2 ? wpick({ '6-5': 2, '1-5': 1, '4-5': 1 }) : wpick({ '6-4': 3, '4-6': 2, '5-4': 2, '1-6': 1 }); }
    if (r === 'SH') ev.fs = wpick({ '1-3': 2, '5-3': 1, '2-3': 1, '3-4': 1 });
    if (r === 'E' || r === 'KE') ev.ef = [r === 'KE' ? 2 : +wpick({ 6: 3, 5: 3, 4: 2, 3: 1, 1: 1, 7: 0.5, 8: 0.5, 9: 0.5 })];
    if (r === 'KPB' || r === 'KWP') ev.fs = '';
    let mv = E.defaultMoves(s, r, info.batter);
    // agresividad de corredores en hits
    if (r === '1B') {
      const m2 = mv.find(m => m.f === 2), m1 = mv.find(m => m.f === 1);
      if (m2 && chance(0.6)) m2.to = 4;
      if (m1 && m2 && m2.to === 4 && chance(0.25)) m1.to = 3;
      if (m1 && !m2 && !s.bases[2] && chance(0.22)) m1.to = 3;
    }
    if (r === '2B') { const m1 = mv.find(m => m.f === 1); if (m1 && chance(0.45)) m1.to = 4; }
    if (r === 'GO' && s.outs < 2) { mv.forEach(m => { if (m.f === 2 && !s.bases[0] && chance(0.5)) m.to = 3; if (m.f === 3 && chance(0.45)) m.to = 4; }); }
    if (r === 'FO' && s.outs < 2) { mv.forEach(m => { if (m.f === 2 && !s.bases[2] && chance(0.3)) m.to = 3; }); }
    // asegura que no haya dos corredores en la misma base
    const taken = {}; mv.sort((a, b) => b.f - a.f).forEach(m => { if (m.to >= 1 && m.to <= 3) { while (taken[m.to] && m.to < 4) m.to++; if (m.to <= 3) taken[m.to] = 1; } });
    ev.mv = mv;
    const before = s.inning + ':' + s.half;
    push(ev);
    const why = checkEnd(before);
    if (why) { g.endReason = why; break; }
  }
  return s;
}

// ---------- Calendario ----------
function roundRobin(ids) {
  const a = ids.slice(); if (a.length % 2) a.push(null);
  const rounds = [];
  for (let r = 0; r < a.length - 1; r++) {
    const pairs = [];
    for (let i = 0; i < a.length / 2; i++) { const x = a[i], y = a[a.length - 1 - i]; if (x && y) pairs.push(r % 2 ? [y, x] : [x, y]); }
    rounds.push(pairs);
    a.splice(1, 0, a.pop());
  }
  return rounds;
}
const SUNDAYS = []; { const d = new Date(Date.UTC(2026, 7, 30)); for (let i = 0; i < 11; i++) { SUNDAYS.push(new Date(d.getTime() + i * 7 * 86400000).toISOString().slice(0, 10)); } }
const TODAY = '2026-10-11';
const TIMES = ['08:30', '09:00', '09:30', '11:00', '12:30', '14:00'];

const games = [];
champs.forEach(champ => {
  let num = 1;
  const catRounds = champ.categories.map(cat => {
    const list = TEAMS[cat.id].map((n, i) => makeTeam(champ, cat, n, i));
    const byGroup = {}; list.forEach(t => (byGroup[t.group] = byGroup[t.group] || []).push(t.id));
    const rounds = [];
    Object.values(byGroup).forEach(ids => { const rr = roundRobin(ids); const rr2 = rr.map(p => p.map(([x, y]) => [y, x])); rr.concat(rr2).forEach((p, i) => { rounds[i] = (rounds[i] || []).concat(p); }); });
    return { cat, rounds };
  });
  // una fecha por domingo; los juegos se numeran en conjunto para todo el campeonato
  for (let w = 0; w < SUNDAYS.length; w++) {
    const date = SUNDAYS[w];
    let slot = 0;
    catRounds.forEach(({ cat, rounds }) => {
      const pairs = rounds[w] || [];
      pairs.forEach(([a, h]) => {
        const time = TIMES[slot % TIMES.length]; slot++;
        games.push({ id: champ.id + '-' + num, champ: champ.id, cat: cat.id, group: teams[a].group, num, week: w + 1, date, time, stadium: STADIUMS[(num + w) % STADIUMS.length], away: a, home: h, status: 'scheduled', events: [] });
        num++;
      });
    });
  }
});

// ---------- Jugar los juegos hasta hoy ----------
const catOf = (g) => champs.find(c => c.id === g.champ).categories.find(c => c.id === g.cat);
let liveMade = 0;
const NEWS = [];
games.forEach(g => {
  if (g.date > TODAY) return;
  const cat = catOf(g);
  const today = g.date === TODAY;
  const makeLive = today && liveMade < 2 && (g.cat === 'master' || g.cat === 'infantil') && g.time >= '09:00' && !games.some(x => x.status === 'live' && x.cat === g.cat);
  if (today && !makeLive && g.time > '09:00') return; // más tarde hoy: por jugar
  const s = simGame(g, cat, teams[g.away], teams[g.home]);
  g.status = 'final';
  if (makeLive) {
    liveMade++;
    const full = g.events.slice();
    const cut = Math.floor(full.length * 0.52);
    g.events = full.slice(0, cut);
    g.pending = full.slice(cut);
    g.status = 'live';
    g.endReason = undefined;
  }
  // datos técnicos
  const h = parseInt(g.time.slice(0, 2), 10), m = parseInt(g.time.slice(3), 10);
  const dur = 95 + Math.floor(rnd() * 70);
  const end = h * 60 + m + dur;
  g.meta = {
    start: g.time, end: g.status === 'final' ? String(Math.floor(end / 60)).padStart(2, '0') + ':' + String(end % 60).padStart(2, '0') : null,
    duration: g.status === 'final' ? Math.floor(dur / 60) + ':' + String(dur % 60).padStart(2, '0') : null,
    umps: { ppal: person(), b1: person(), b2: chance(0.5) ? person() : '', b3: '' },
    scorers: { oficial: person(), auxiliar: chance(0.4) ? person() : '' },
  };
});

// Crónicas automáticas para los juegos finales
games.filter(g => g.status === 'final').forEach(g => {
  const cat = catOf(g);
  const nm = id => players[id].name;
  const s = E.replay(g, nm, cat);
  const A = teams[g.away], H = teams[g.home];
  const win = s.score.away > s.score.home ? A : H, lose = win === A ? H : A;
  const ws = Math.max(s.score.away, s.score.home), ls = Math.min(s.score.away, s.score.home);
  // figura del juego: más hits + impulsadas del ganador
  const side = win === A ? 'away' : 'home';
  const star = s.appeared[side].map(p => ({ p, b: s.bat[p] || E.emptyBat() })).sort((x, y) => (y.b.H * 2 + y.b.RBI * 2 + y.b.HR * 3) - (x.b.H * 2 + x.b.RBI * 2 + x.b.HR * 3))[0];
  const d = s.decisions;
  let txt = `${win.name} ${g.endReason === 'mercy' ? 'ganaron por nocaut' : g.endReason === 'walkoff' ? 'dejaron en el terreno' : 'vencieron'} ${ws} a ${ls} a ${lose.name}`;
  txt += g.endReason === 'mercy' ? ` en ${s.line.away.length} innings.` : '.';
  if (star && star.b.H) txt += ` ${nm(star.p)} fue la figura con ${star.b.H} hit${star.b.H > 1 ? 's' : ''} en ${star.b.AB} turnos${star.b.RBI ? ' y ' + star.b.RBI + ' impulsada' + (star.b.RBI > 1 ? 's' : '') : ''}${star.b.HR ? ', incluido un jonrón' : ''}.`;
  if (d.W) { const p = s.pit[d.W]; txt += ` La victoria fue para ${nm(d.W)} (${E.fmtIP(p.OUTS)} IL, ${p.SO} K)${d.S ? ' y ' + nm(d.S) + ' se apuntó el salvado' : ''}; ${d.L ? nm(d.L) + ' cargó con la derrota' : ''}.`; }
  g.news = txt;
});

// ---------- Liga Venezolana de Béisbol Profesional 2026-2027 (para la prueba en vivo) ----------
// Equipos reales sin roster: el anotador pega el roster y el lineup el día del juego.
const LVBP = { id: 'LVBP2627', name: 'LVBP 2026-2027 (prueba)', short: 'LVBP 2026-2027', season: '2026-2027', phase: 'Temporada regular',
  org: 'Prueba de La Pizarra con juegos reales', color: '#0b1d42', accent: '#c50a2b', status: 'activo', real: true,
  categories: [{ id: 'pro', name: 'Profesional', ages: 'Liga profesional', innings: 9, dh: true, mercy: [], extra: { from: 10, bases: [2] }, qual: { pa: 3.1, ip: 1.0 }, eraBase: 9, pitchLimit: 0, groups: ['A'] }] };
champs.push(LVBP);
[['Navegantes del Magallanes', 'MAG', '#0b2a6f'], ['Tiburones de La Guaira', 'LAG', '#0f7c86'], ['Leones del Caracas', 'CAR', '#1a1a1a'], ['Cardenales de Lara', 'LAR', '#c50a2b'],
 ['Tigres de Aragua', 'ARA', '#d9822b'], ['Águilas del Zulia', 'ZUL', '#5b2a86'], ['Caribes de Anzoátegui', 'ANZ', '#2c7a4b'], ['Bravos de Margarita', 'MAR', '#1f5fa8']].forEach(([name, abbr, color], i) => {
  const id = 'LVBP2627-pro-' + abbr;
  teams[id] = { id, champ: LVBP.id, cat: 'pro', group: 'A', name, abbr, color, manager: '', players: [] };
});
games.push({ id: 'LVBP2627-1', champ: LVBP.id, cat: 'pro', group: 'A', num: 1, week: 1, date: '2026-10-12', time: '19:00', stadium: 'Estadio José Bernardo Pérez, Valencia', away: 'LVBP2627-pro-LAG', home: 'LVBP2627-pro-MAG', status: 'scheduled', events: [] });

// Usuarios de prueba (se usarán en la etapa 2)
const users = [
  { user: 'admin', name: 'Administrador de La Pizarra', role: 'admin', access: 'all' },
  { user: 'master', name: 'Anotador Liga Master', role: 'scorer', access: [{ champ: 'MASTER26', cats: ['master', 'supermaster'] }, { champ: 'LVBP2627', cats: ['pro'] }] },
  { user: 'menores', name: 'Anotador Menores', role: 'scorer', access: [{ champ: 'MENORES26', cats: ['preinfantil', 'infantil', 'junior'] }] },
];

const out = { generated: TODAY, today: TODAY, champs, teams, players: Object.fromEntries(Object.entries(players).map(([k, v]) => { const { skill, ...rest } = v; return [k, rest]; })), games, users };
const js = '/* Datos de ejemplo generados para la demostración de La Pizarra. Todos los nombres son inventados. */\nwindow.LP_DEMO = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(path.join(__dirname, '../public/js/demo-data.js'), js);

// ---------- Verificaciones ----------
let bad = 0, finals = 0;
games.filter(g => g.status !== 'scheduled').forEach(g => {
  const cat = catOf(g);
  const s = E.replay(g, null, cat);
  const pr = E.proof(s);
  if (g.status === 'final') finals++;
  ['away', 'home'].forEach(t => { const sum = s.line[t].reduce((a, b) => a + b, 0); if (sum !== s.score[t]) { bad++; console.log('linea no suma', g.id); } });
  if (g.status === 'final' && (!pr.away.ok || !pr.home.ok)) { bad++; if (bad < 6) console.log('cuadre', g.id, JSON.stringify(pr), g.endReason); }
  if (g.status === 'final' && s.score.away === s.score.home) console.log('empate', g.id);
});
console.log('juegos', games.length, 'finales', finals, 'en vivo', games.filter(g => g.status === 'live').length, 'problemas', bad, 'tamaño KB', Math.round(js.length / 1024));
