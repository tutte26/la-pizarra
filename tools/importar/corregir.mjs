// La Pizarra — aplica una corrección puntual a un juego anotado a mano, la verifica contra MLB y la guarda (como Importador).
// La corrección está en tools/importar/correccion.json: { juego, ops: [{ op: 'move', from, to, expect }], umps: true }
import fs from 'fs';
import { verify, E } from './convertir.mjs';
const SUPA = 'https://vfehrccqfpzsaxyedwbq.supabase.co', KEY = 'sb_publishable_xqx0Ibgqa2ozjMwrOqF9zg_Q5JpTGT0';
const EMAIL = 'importador@lapizarra.invalid';
const C = JSON.parse(fs.readFileSync(new URL('./correccion.json', import.meta.url)));
const log = { start: new Date().toISOString(), juego: C.juego, ok: false, errors: [] };
fs.mkdirSync('registro', { recursive: true });
const save = () => fs.writeFileSync('registro/correccion.json', JSON.stringify(log, null, 1));
try {
  const lr = await fetch(SUPA + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: process.env.LP_IMPORT_PASSWORD }) });
  const lj = await lr.json(); if (!lr.ok) throw new Error('login ' + lr.status);
  const H = { apikey: KEY, Authorization: 'Bearer ' + lj.access_token, 'Content-Type': 'application/json' };
  const get = async q => { const r = await fetch(`${SUPA}/rest/v1/${q}`, { headers: H }); if (!r.ok) throw new Error(q + ' ' + r.status); return r.json(); };
  const row = (await get(`games?select=id,data&id=eq.${C.juego}`))[0]; const g = row.data;
  fs.writeFileSync(`registro/respaldo-${C.juego}.json`, JSON.stringify(row, null, 1));
  const champ = (await get(`champs?select=data&id=eq.${g.champ}`))[0].data; const cat = champ.categories.find(k => k.id === g.cat);
  const players = (await get(`players?select=id,data&team_id=in.(${g.away},${g.home})`)).map(r => ({ ...r.data, id: r.id }));
  const feed = await (await fetch(`https://statsapi.mlb.com/api/v1.1/game/${g.mlbPk}/feed/live`)).json();
  for (const o of C.ops) {
    if (o.op === 'move') {
      const e = g.events[o.from]; if (JSON.stringify(e) !== JSON.stringify(o.expect)) throw new Error('el evento ' + o.from + ' cambió: ' + JSON.stringify(e));
      g.events.splice(o.from, 1); g.events.splice(o.to, 0, e);
    }
  }
  if (C.umps) { const off = {}; (feed.liveData.boxscore.officials || []).forEach(x => { off[x.officialType] = x.official.fullName; }); const u = (g.meta && g.meta.umps) || {};
    g.meta = { ...(g.meta || {}), umps: { ppal: u.ppal || off['Home Plate'] || '', b1: u.b1 || off['First Base'] || '', b2: u.b2 || off['Second Base'] || '', b3: u.b3 || off['Third Base'] || '' } }; }
  const s = E.replay(g, x => x, cat);
  const by = {}; players.forEach(p => { if (p.mlb) (by[p.mlb] = by[p.mlb] || []).push(p.id); });
  const pid = id => (by[id] || []).find(x => s.bat[x] || s.pit[x]) || (by[id] || [])[0] || 'MLB-' + id;
  const v = verify(feed, g, pid, cat); log.verify = v;
  if (!v.ok) throw new Error('después de corregir no cuadra: ' + v.diffs.join('; '));
  g.audit = [...(g.audit || []), { at: new Date().toISOString(), text: C.texto, user: 'Importador' }];
  g.updatedAt = Date.now();
  const r = await fetch(`${SUPA}/rest/v1/games`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ id: row.id, champ_id: g.champ, cat_id: g.cat, data: g }]) });
  if (!r.ok) throw new Error('guardar ' + r.status + ' ' + await r.text());
  log.ok = true;
} catch (e) { log.errors.push(e.message); process.exitCode = 1; }
save(); console.log(JSON.stringify(log, null, 1));
