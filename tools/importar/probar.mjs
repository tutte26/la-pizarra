// Prueba el convertidor con juegos de MLB guardados (archivos .json.gz del feed/live): node tools/importar/probar.mjs <carpeta>
import fs from 'fs'; import zlib from 'zlib'; import path from 'path';
import { convert, complete, verify } from './convertir.mjs';
const dir = process.argv[2]; const pid = id => 'MLB-' + id;
const cat = { innings: 9, dh: true, hitter: 'dh', extra: { from: 10, bases: [2] }, eraBase: 9 };
let ok = 0, bad = 0, soft = 0; const fails = [];
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.gz')).sort()) {
  const feed = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))).toString());
  try {
    const c = convert(feed, pid);
    const game = { id: f, status: 'final', lineups: c.lineups, pitchers: c.pitchers, events: c.events };
    complete(game, cat);
    const v = verify(feed, game, pid, cat);
    if (v.ok) { ok++; if (v.soft.length) soft++; } else { bad++; fails.push([f, feed.gameData.datetime.officialDate, (c.problems || []).concat(v.diffs).slice(0, 6), v.soft.slice(0, 3)]); }
    if (v.ok && v.soft.length && process.argv[3] === 'soft') console.log('SOFT', f, v.soft.slice(0, 4));
  } catch (e) { bad++; fails.push([f, 'EXCEPCIÓN', [e.stack.split('\n').slice(0, 3).join(' | ')]]); }
}
console.log('OK', ok, '(con diferencias menores:', soft + ')', 'FALLAN', bad);
fails.slice(0, +(process.argv[4] || 12)).forEach(x => console.log(JSON.stringify(x)));
