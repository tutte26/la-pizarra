// La Pizarra — convierte el jugada a jugada de MLB (statsapi /api/v1.1/game/{pk}/feed/live)
// en eventos de La Pizarra, lanzamiento por lanzamiento, y lo verifica con el motor de reglas
// contra el box score oficial. Si algo no cuadra, el juego NO se importa.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
export const E = require('../../public/js/engine.js');

const BASEN = { '1B': 1, '2B': 2, '3B': 3, score: 4 };
const POSN = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9 };
const NUMPOS = ['', 'P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const PA_TYPES = new Set(['single', 'double', 'triple', 'home_run', 'walk', 'intent_walk', 'hit_by_pitch', 'strikeout', 'strikeout_double_play', 'strikeout_triple_play',
  'field_out', 'force_out', 'fielders_choice', 'fielders_choice_out', 'grounded_into_double_play', 'grounded_into_triple_play', 'double_play', 'triple_play',
  'sac_bunt', 'sac_fly', 'sac_bunt_double_play', 'sac_fly_double_play', 'field_error', 'catcher_interf', 'batter_interference', 'fan_interference']);
const SKIP_ACTIONS = new Set(['mound_visit', 'batter_timeout', 'game_advisory', 'pitcher_step_off', 'pitch_challenge', 'umpire_substitution', 'injury', 'ejection', 'no_pitch', 'pickoff_attempt_1b', 'pickoff_attempt_2b', 'pickoff_attempt_3b', 'disengagement_violation', 'pitch_timer_violation_pitcher', 'pitch_timer_violation_batter', 'manager_challenge', 'abs_challenge']);

function pitchCode(e) {
  const c = ((e.details || {}).call || {}).code || '';
  const strikesAfter = (e.count || {}).strikes;
  if (['B', '*B', 'I', 'P', 'V'].includes(c)) return 'B';
  if (['C', 'A'].includes(c)) return 'C';
  if (['S', 'W', 'Q', 'M', 'T', 'O'].includes(c)) return 'S';
  if (['F', 'R'].includes(c)) return 'F';
  if (c === 'L') return strikesAfter >= 3 ? 'S' : 'F';
  if (['X', 'D', 'E'].includes(c)) return 'X';
  if (c === 'H') return 'H';
  return null;
}
const posNum = c => { const n = parseInt((c && (c.code || c)) || '', 10); return n >= 1 && n <= 9 ? n : null; };

// Agrupa los tramos de cada corredor en un movimiento {p, f, to, e}
function moves(segs, pid) {
  const by = new Map();
  segs.forEach(r => { const id = r.details.runner.id; if (!by.has(id)) by.set(id, []); by.get(id).push(r); });
  const mv = [];
  for (const [id, rs] of by) {
    const first = rs[0].movement, last = rs[rs.length - 1].movement;
    const f = first.originBase ? BASEN[first.originBase] : (first.start ? BASEN[first.start] : 0);
    const out = rs.some(r => r.movement.isOut);
    const to = out ? 0 : (last.end ? BASEN[last.end] : f);
    const errSeg = rs.some(r => (r.credits || []).some(c => /error/.test(c.credit)) || /error/i.test(r.details.movementReason || '') || /Error/.test(r.details.event || ''));
    const m = { p: pid(id), f, to };
    if (f === 0 && out && rs.some(r => r.movement.end && BASEN[r.movement.end] >= 1)) m.safe1 = true; // llegó a 1B antes del out
    if (out) { const o = rs.find(r => r.movement.isOut); if (o && o.movement.outNumber) m.on = o.movement.outNumber; }
    if (to === 4) { if (!rs[rs.length - 1].details.earned) m.e = true; }
    else if (errSeg && to > f) m.e = true;
    mv.push(m);
  }
  return mv;
}
// Secuencia de fildeo (6-4-3) y errores a partir de los créditos
function fielding(segs) {
  const outs = segs.filter(r => r.movement.isOut).sort((a, b) => (a.movement.outNumber || 0) - (b.movement.outNumber || 0));
  let seq = [];
  outs.forEach(r => {
    const s = (r.credits || []).filter(c => /^f_assist/.test(c.credit) || c.credit === 'f_putout').map(c => posNum(c.position)).filter(Boolean);
    if (!s.length) return;
    if (seq.length && seq[seq.length - 1] === s[0]) seq = seq.concat(s.slice(1)); else seq = seq.concat(s);
  });
  const ef = [], cr = { po: [], a: [] };
  segs.forEach(r => {
    let po = null;
    (r.credits || []).forEach(c => {
      const n = posNum(c.position); if (!n) return;
      if (/error|c_catcher_interf/.test(c.credit)) ef.push(n);
      else if (r.movement.isOut && c.credit === 'f_putout') po = n; // un solo putout por out (en los corre-corre MLB repite)
      else if (r.movement.isOut && /^f_assist/.test(c.credit) && !cr.a.includes(n)) cr.a.push(n);
    });
    if (po) cr.po.push(po);
  });
  return { seq, ef, cr };
}

export function convert(feed, pid, opts = {}) {
  const gd = feed.gameData, ld = feed.liveData, bx = ld.boxscore;
  const problems = [];
  const lineups = { away: [], home: [] }, pitchers = { away: null, home: null };
  ['away', 'home'].forEach(t => {
    const T = bx.teams[t];
    const starters = Object.values(T.players).filter(p => p.battingOrder && +p.battingOrder % 100 === 0).sort((a, b) => +a.battingOrder - +b.battingOrder);
    starters.forEach(p => { const ap = (p.allPositions || [])[0] || p.position || {}; lineups[t].push({ p: pid(p.person.id), pos: ap.abbreviation === 'DH' ? 'DH' : (POSN[ap.abbreviation] ? ap.abbreviation : 'DH') }); });
    pitchers[t] = T.pitchers && T.pitchers.length ? pid(T.pitchers[0]) : null;
  });
  const cur = { away: lineups.away.map(x => x.p), home: lineups.home.map(x => x.p) };
  const curP = { away: pitchers.away, home: pitchers.home };
  const events = [];
  let half = null;
  const teamOf = id => (cur.away.includes(id) ? 'away' : cur.home.includes(id) ? 'home' : null);
  for (const play of ld.plays.allPlays) {
    if (!play.about || play.about.isComplete === false) continue;
    const off = play.about.isTopInning ? 'away' : 'home', def = off === 'away' ? 'home' : 'away';
    const h = play.about.inning + (play.about.isTopInning ? 't' : 'b');
    if (h !== half) { half = h; }
    const rt = play.result.eventType, isPA = PA_TYPES.has(rt);
    const segs = play.runners || [];
    let paSegs = isPA ? segs.filter(r => r.details.eventType === rt) : [];
    if (isPA) { // todo lo que pasó en el mismo instante que el turno es parte de la jugada (p. ej. un corredor out en home en el hit)
      const lastIdx = play.playEvents.length - 1;
      const paIdx = paSegs.length ? Math.max(...paSegs.map(r => r.details.playIndex == null ? lastIdx : r.details.playIndex)) : lastIdx;
      paSegs = segs.filter(r => paSegs.includes(r) || r.details.playIndex === paIdx || r.details.playIndex == null);
    }
    const otherByIdx = new Map();
    segs.filter(r => !paSegs.includes(r)).forEach(r => { const i = r.details.playIndex; if (!otherByIdx.has(i)) otherByIdx.set(i, []); otherByIdx.get(i).push(r); });
    let lastPitch = null;
    play.playEvents.forEach((e, i) => {
      if (e.isPitch) { const k = pitchCode(e); if (k) { events.push({ t: 'p', k }); lastPitch = k; } }
      else if (e.type === 'action') {
        const et = (e.details || {}).eventType || '';
        const id = e.player && e.player.id;
        if (/runner_placed|placed/.test(et) && id) {
          const seg = segs.find(r => r.details.runner.id === id && r.details.playIndex === i) || segs.find(r => r.details.runner.id === id);
          const b = seg ? BASEN[seg.movement.start || seg.movement.end || '2B'] || 2 : 2; const bases = [null, null, null]; bases[b - 1] = pid(id);
          events.push({ t: 'tie', bases });
        } else if (et === 'pitching_substitution' && id) {
          events.push({ t: 'sub', k: 'pit', team: def, p: pid(id) }); curP[def] = pid(id);
        } else if ((et === 'offensive_substitution' || et === 'defensive_substitution' || et === 'defensive_switch') && id) {
          const pos = (e.position || {}).abbreviation;
          const rep = e.replacedPlayer && e.replacedPlayer.id;
          let team = rep ? teamOf(rep) : teamOf(id);
          let slot = e.battingOrder ? Math.floor(+e.battingOrder / 100) - 1 : (team ? cur[team].indexOf(rep || id) : -1);
          if (!team) team = et === 'offensive_substitution' ? off : def;
          if (pos === 'P' && et !== 'defensive_switch' && !cur[team].includes(rep)) { events.push({ t: 'sub', k: 'pit', team, p: pid(id) }); curP[team] = pid(id); return; }
          if (slot < 0 || slot >= cur[team].length) { problems.push(`Cambio sin turno en el orden: ${(e.details || {}).description || et}`); return; }
          if (et === 'offensive_substitution') {
            events.push({ t: 'sub', k: pos === 'PR' ? 'run' : 'bat', team, slot, p: pid(id) });
          } else {
            const P2 = pos === 'DH' ? 'DH' : (POSN[pos] ? pos : null);
            events.push({ t: 'sub', k: 'def', team, slot, p: pid(id), pos: P2 || 'DH' });
          }
          cur[team][slot] = id;
        } else if (!SKIP_ACTIONS.has(et)) {
          const rs = otherByIdx.get(i);
          if (rs && rs.length) { events.push(runnerEvent(et, rs, pid)); otherByIdx.delete(i); }
          else if (et === 'error') { // error sin movimiento de corredores (p. ej. foul fly soltado)
            const d = ((e.details || {}).description || '').toLowerCase();
            const n = [['pitcher', 1], ['catcher', 2], ['first baseman', 3], ['second baseman', 4], ['third baseman', 5], ['shortstop', 6], ['left fielder', 7], ['center fielder', 8], ['right fielder', 9]].find(([w]) => d.includes(w));
            if (n) events.push({ t: 'rn', k: 'EF', mv: [], ef: [n[1]] });
          }
        }
      }
      // corredores movidos en un lanzamiento que no es el último (p. ej. wild pitch registrado en el lanzamiento)
      if (e.isPitch && otherByIdx.has(i) && i !== play.playEvents.length - 1) { const rs = otherByIdx.get(i); events.push(runnerEvent(rs[0].details.eventType || '', rs, pid)); otherByIdx.delete(i); }
    });
    // corredores sin evento propio que no son del turno (fin de inning por out en las bases, etc.)
    for (const [i, rs] of otherByIdx) events.push(runnerEvent(rs[0].details.eventType || rt, rs, pid));
    if (isPA) {
      const mv = moves(paSegs, pid);
      const { seq, ef, cr } = fielding(paSegs);
      const hd = (play.playEvents.slice().reverse().find(e => e.hitData) || {}).hitData || {};
      const traj = hd.trajectory || '', desc = play.result.description || '';
      let r;
      const batterOut = paSegs.some(s => !s.movement.originBase && !s.movement.start && s.movement.isOut);
      switch (rt) {
        case 'single': r = '1B'; break; case 'double': r = '2B'; break; case 'triple': r = '3B'; break; case 'home_run': r = 'HR'; break;
        case 'walk': r = 'BB'; break; case 'intent_walk': r = 'IBB'; break; case 'hit_by_pitch': r = 'HBP'; break; case 'catcher_interf': r = 'INT'; break;
        case 'strikeout': case 'strikeout_double_play': case 'strikeout_triple_play':
          if (!batterOut) r = ef.length ? 'KE' : /passed ball/i.test(desc) ? 'KPB' : /wild pitch/i.test(desc) ? 'KWP' : 'KFC';
          else r = lastPitch === 'C' ? 'KC' : 'K';
          break;
        case 'grounded_into_double_play': r = 'DP'; break; case 'grounded_into_triple_play': r = 'TP'; break;
        case 'force_out': case 'fielders_choice': case 'fielders_choice_out': r = batterOut ? 'GO' : 'FC'; break;
        case 'sac_bunt': case 'sac_bunt_double_play': r = batterOut ? 'SH' : 'SHFC'; break;
        case 'sac_fly': case 'sac_fly_double_play': r = batterOut ? 'SF' : 'SFE'; break;
        case 'field_error': r = /sacrifice bunt/i.test(desc) ? 'SHE' : /sacrifice fly/i.test(desc) ? 'SFE' : 'E'; break;
        default: // field_out, double_play, triple_play, batter_interference, fan_interference
          r = /ground|bunt_grounder/.test(traj) || /grounds|ground/i.test(desc) ? 'GO' : /line/.test(traj) || /lines|line drive/i.test(desc) ? 'LO' : /foul territory/i.test(desc) ? 'PF' : 'FO';
          if (rt === 'triple_play' && r === 'GO') r = 'TP';
      }
      // el lanzador del turno según MLB (por si un cambio no vino como evento)
      const mp = play.matchup && play.matchup.pitcher && pid(play.matchup.pitcher.id);
      if (mp && curP[def] !== mp) { events.push({ t: 'sub', k: 'pit', team: def, p: mp }); curP[def] = mp; }
      const ev = { t: 'pa', r, mv, rbi: play.result.rbi || 0, bat: pid(play.matchup.batter.id) };
      if (r === 'K' || r === 'KC') {
        // en el ponche la vía describe solo el out del bateador; el putout normal del catcher no se escribe
        const bseg = paSegs.find(sg => !sg.movement.originBase && !sg.movement.start && sg.movement.isOut);
        const bs = bseg ? (bseg.credits || []).filter(c => /^f_assist/.test(c.credit) || c.credit === 'f_putout').map(c => posNum(c.position)).filter(Boolean) : [];
        if (bs.length > 1) { ev.fs = bs.join('-'); ev.d3 = true; }
      } else if (seq.length) ev.fs = (r === 'FO' || r === 'PF' || r === 'SF' ? 'F' : r === 'LO' ? 'L' : '') + seq.join('-');
      if (ef.length) ev.ef = ef;
      if (cr.po.length || cr.a.length) ev.cr = cr;
      const loc = parseInt(hd.location, 10);
      if (E.RESULTS[r].h) ev.dir = loc === 7 ? 'LF' : loc === 8 ? 'CF' : loc === 9 ? 'RF' : loc ? 'IF' : (/left/i.test(desc) ? 'LF' : /right/i.test(desc) ? 'RF' : /center/i.test(desc) ? 'CF' : undefined);
      if (!ev.dir) delete ev.dir;
      // turno incompleto: si los lanzamientos no pertenecen a este bateador no pasa nada; el motor reinicia el conteo
      events.push(ev);
    }
  }
  return { lineups, pitchers, events, problems };
}

function runnerEvent(et, rs, pid) {
  let k = /^stolen_base/.test(et) ? 'SB' : /caught_stealing/.test(et) ? 'CS' : /^pickoff_error/.test(et) ? 'E' : /^pickoff/.test(et) ? 'PO'
    : et === 'wild_pitch' ? 'WP' : et === 'passed_ball' ? 'PB' : et === 'balk' ? 'BK' : et === 'defensive_indiff' ? 'DI'
    : /error/.test(et) ? 'E' : /out/.test(et) ? 'OUT' : 'DI';
  const mv = moves(rs, pid);
  const { seq, ef, cr } = fielding(rs);
  if (k === 'DI' && mv.some(m => m.to === 0)) k = 'OUT';
  if (k === 'DI' && ef.length) k = 'E';
  const ev = { t: 'rn', k, mv };
  if (seq.length) ev.fs = seq.join('-');
  if (ef.length) ev.ef = ef;
  if (cr.po.length || cr.a.length) ev.cr = cr;
  return ev;
}

// Compara lo calculado por el motor con el box score oficial
export function verify(feed, game, pid, cat) {
  const bx = feed.liveData.boxscore, ls = feed.liveData.linescore;
  const s = E.replay(game, x => x, cat);
  const diffs = [], soft = [];
  const fixed = new Set((game._fixes || []).flatMap(f => [f.mlb, f.real]));
  ['away', 'home'].forEach(t => {
    const R = ls.teams[t].runs, Hh = ls.teams[t].hits, Er = ls.teams[t].errors;
    if (s.score[t] !== R) diffs.push(`${t}: carreras ${s.score[t]} vs ${R}`);
    if (s.hits[t] !== Hh) diffs.push(`${t}: hits ${s.hits[t]} vs ${Hh}`);
    if (s.errors[t] !== Er) soft.push(`${t}: errores ${s.errors[t]} vs ${Er}`);
    Object.values(bx.teams[t].players).forEach(p => {
      const id = pid(p.person.id), b = (p.stats || {}).batting || {}, q = (p.stats || {}).pitching || {};
      const mb = s.bat[id], mp = s.pit[id];
      if (b.plateAppearances || b.atBats || b.runs) {
        const cmp = [['AB', 'atBats'], ['H', 'hits'], ['R', 'runs'], ['RBI', 'rbi'], ['BB', 'baseOnBalls'], ['SO', 'strikeOuts'], ['HR', 'homeRuns']];
        cmp.forEach(([a, z]) => { const x = mb ? mb[a] : 0; if ((b[z] || 0) !== (x || 0)) (a === 'R' && fixed.has(id) ? soft : diffs).push(`${p.person.fullName} ${a}: ${x || 0} vs ${b[z] || 0}${a === 'R' && fixed.has(id) ? ' (MLB tiene a un corredor equivocado en base)' : ''}`); });
      }
      if (q.battersFaced || q.outs) {
        [['OUTS', 'outs'], ['H', 'hits'], ['R', 'runs'], ['BB', 'baseOnBalls'], ['SO', 'strikeOuts']].forEach(([a, z]) => { const x = mp ? mp[a] : 0; if ((q[z] || 0) !== (x || 0)) diffs.push(`${p.person.fullName} P-${a}: ${x || 0} vs ${q[z] || 0}`); });
        const x = mp ? mp.ER : 0; if ((q.earnedRuns || 0) !== (x || 0)) soft.push(`${p.person.fullName} CL: ${x || 0} vs ${q.earnedRuns || 0}`);
        const np = mp ? mp.NP : 0; if (q.numberOfPitches && q.numberOfPitches !== np) soft.push(`${p.person.fullName} lanzamientos: ${np} vs ${q.numberOfPitches}`);
      }
    });
  });
  const pr = E.proof(s);
  if (!pr.away.ok || !pr.home.ok) diffs.push('el box score no cuadra (Regla 9.03 c)');
  const chk = E.checkGame(game, x => x, cat);
  if (chk && chk.length) chk.slice(0, 5).forEach(c => diffs.push('jugada inválida: ' + (c.text || c.msg || JSON.stringify(c))));
  return { ok: !diffs.length, diffs, soft, score: s.score };
}

// Completa cada jugada con los corredores que se quedaron en su base (el motor los exige todos)
export function complete(game, cat) {
  const s = E.replay({ ...game, events: [], status: 'live' }, null, cat);
  game.events.forEach((ev, i) => {
    if ((ev.t === 'pa' || ev.t === 'rn') && Array.isArray(ev.mv)) {
      s.bases.forEach((r, j) => { if (r && !ev.mv.some(m => m.f === j + 1)) ev.mv.push({ p: r.p, f: j + 1, to: j + 1, stay: 1 }); });
      // corredores forzados que MLB no lista (p. ej. el tercer out es un forzado): se corren una base si chocan
      for (let k = 0; k < 4; k++) {
        let moved = false;
        for (let b = 1; b <= 3; b++) {
          const here = ev.mv.filter(m => m.to === b);
          const st = here.length > 1 && here.find(m => m.stay);
          if (st) { st.to = b + 1; moved = true; }
        }
        if (!moved) break;
      }
      ev.mv.forEach(m => { delete m.stay; });
      // un corredor que MLB ubica en una base distinta a la que tiene el motor: se corrige por la identidad
      ev.mv.forEach(m => { if (m.f > 0 && (!s.bases[m.f - 1] || s.bases[m.f - 1].p !== m.p)) { const j = s.bases.findIndex(r => r && r.p === m.p); if (j >= 0) m.f = j + 1; } });
      // un corredor que según MLB está en base pero ya era out (error de datos de MLB, p. ej. «flies out ... to 2nd»):
      // se le asigna al corredor que de verdad está en esa base y se anota para no exigir sus carreras en la verificación
      ev.mv.forEach(m => {
        if (m.f > 0 && !s.bases.some(r => r && r.p === m.p) && s.bases[m.f - 1] && !ev.mv.some(o => o !== m && o.p === s.bases[m.f - 1].p)) {
          (game._fixes = game._fixes || []).push({ ev: i, mlb: m.p, real: s.bases[m.f - 1].p }); m.p = s.bases[m.f - 1].p;
        }
      });
    }
    s._i = i; E.apply(s, ev, null, cat);
  });
  return game;
}
