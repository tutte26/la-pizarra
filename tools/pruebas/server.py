# Servidor de prueba: sirve la página y simula Supabase (auth, RLS del schema.sql, tiempo real por SSE)
import datetime, json, os, sys, threading, uuid, queue, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = sys.argv[1]; PORT = int(sys.argv[2])
DB = {'champs': {}, 'teams': {}, 'players': {}, 'games': {}, 'profiles': {}, 'access': []}
USERS = {}; TOKENS = {}; SUBS = []; LOCK = threading.Lock(); STATS = {'ops': 0, 'writes': 0}

def role(uid):
    p = DB['profiles'].get(uid); return p['role'] if p else None
def is_admin(uid): return role(uid) == 'admin'
def can_score(uid, c, k):
    return is_admin(uid) or (role(uid) == 'scorer' and any(a['user_id'] == uid and a['champ_id'] == c and a['cat_id'] == k for a in DB['access']))
def check_write(uid, table, row):
    if uid is None: return False
    if table in ('champs', 'teams'): return is_admin(uid)
    if table == 'players':
        t = DB['teams'].get(row.get('team_id'))
        return is_admin(uid) or (t is not None and can_score(uid, t['champ_id'], t['cat_id']))
    if table == 'games': return can_score(uid, row.get('champ_id'), row.get('cat_id'))
    if table == 'access': return is_admin(uid)
    return False
def consistent(table, row):  # restricciones check del schema
    d = row.get('data') or {}
    if table in ('games', 'teams'): return d.get('champ') == row.get('champ_id') and d.get('cat') == row.get('cat_id')
    if table == 'players': return d.get('team') == row.get('team_id')
    return True
RLS = {'code': '42501', 'message': 'new row violates row-level security policy'}

def push(table, ev, new=None, old=None):
    msg = json.dumps({'table': table, 'eventType': ev, 'new': new, 'old': old})
    for q in list(SUBS): q.put(msg)

def visible(uid, table, row):
    if table == 'profiles': return row['id'] == uid or is_admin(uid)
    if table == 'access': return row['user_id'] == uid or is_admin(uid)
    return True

def op(body):
    uid = TOKENS.get(body.get('token'))
    t = body['table']; a = body['action']; f = body.get('filters') or []
    STATS['ops'] += 1
    def match(r): return all((str(r.get(x[0]) or '') >= str(x[1])) if len(x) > 2 and x[2] == 'gte' else str(r.get(x[0])) == str(x[1]) for x in f)
    if t == 'access': rows = DB['access']
    else: rows = list(DB[t].values())
    if a == 'select':
        out = [r for r in rows if match(r) and visible(uid, t, r)]
        if body.get('order'): out.sort(key=lambda r: r.get(body['order']) or '')
        if body.get('range'): s, e = body['range']; out = out[s:e + 1]
        cols = body.get('cols')
        if cols and cols != '*': out = [{k: r.get(k) for k in cols.split(',')} for r in out]
        out = json.loads(json.dumps(out))
        STATS['bytes_out'] = STATS.get('bytes_out', 0) + len(json.dumps(out))
        if os.environ.get('MOCK_LOG'): print('SELECT', t, f, body.get('cols'), len(out), len(json.dumps(out)), flush=True)
        if body.get('single'): return {'data': out[0] if out else None, 'error': None}
        return {'data': out, 'error': None}
    if a in ('upsert', 'insert'):
        payload = body['payload']; payload = payload if isinstance(payload, list) else [payload]
        for r in payload:
            if not check_write(uid, t, r): return {'data': None, 'error': RLS}
            if not consistent(t, r): return {'data': None, 'error': {'code': '23514', 'message': 'violates check constraint'}}
            if t != 'access' and r['id'] in DB[t]:
                old = DB[t][r['id']]
                if t == 'games' and not can_score(uid, old['champ_id'], old['cat_id']): return {'data': None, 'error': RLS}
                if t == 'players':
                    ot = DB['teams'].get(old['team_id'])
                    if not (is_admin(uid) or (ot and can_score(uid, ot['champ_id'], ot['cat_id']))): return {'data': None, 'error': RLS}
        for r in payload:
            r = json.loads(json.dumps(r))
            if t == 'access': DB['access'].append(r); continue
            ev = 'UPDATE' if r['id'] in DB[t] else 'INSERT'
            r['updated_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat(); DB[t][r['id']] = r; STATS['writes'] += 1
            push(t, ev, new=r)
        return {'data': None, 'error': None}
    if a == 'update':
        if t != 'profiles' or not is_admin(uid): return {'data': [], 'error': None}  # RLS: sin filas
        for r in rows:
            if match(r): r.update(body['payload'])
        return {'data': None, 'error': None}
    if a == 'delete':
        if t == 'access':
            if not is_admin(uid): return {'data': None, 'error': None}
            DB['access'] = [r for r in DB['access'] if not match(r)]; return {'data': None, 'error': None}
        if not is_admin(uid): return {'data': None, 'error': None}
        for r in [r for r in rows if match(r)]:
            del DB[t][r['id']]; push(t, 'DELETE', old={'id': r['id']})
        return {'data': None, 'error': None}
    return {'data': None, 'error': {'code': 'X', 'message': 'acción desconocida'}}

LINKS = {}
def auth(kind, body):
    email = (body.get('email') or '').lower()
    if kind == 'recover':
        u = USERS.get(email)
        if u: tok = uuid.uuid4().hex; TOKENS[tok] = u['id']; LINKS[email] = tok
        return {'error': None}
    if kind == 'user':
        uid = TOKENS.get(body.get('token'))
        for em, u in USERS.items():
            if u['id'] == uid: return {'user': {'id': uid, 'email': em}}
        return {'error': {'message': 'invalid token'}}
    if kind == 'update':
        uid = TOKENS.get(body.get('token'))
        if not uid: return {'error': {'message': 'Auth session missing!'}}
        if len(body.get('password') or '') < 6: return {'error': {'message': 'Password should be at least 6 characters.'}}
        for u in USERS.values():
            if u['id'] == uid:
                if u['pass'] == body['password']: return {'error': {'message': 'New password should be different from the old password.'}}
                u['pass'] = body['password']
        return {'error': None}
    if kind == 'signup':
        if email in USERS: return {'error': {'message': 'User already registered'}}
        uid = str(uuid.uuid4()); USERS[email] = {'id': uid, 'pass': body['password'], 'name': body.get('name')}
        has_admin = any(p['role'] == 'admin' for p in DB['profiles'].values())
        DB['profiles'][uid] = {'id': uid, 'email': email, 'name': body.get('name') or email.split('@')[0], 'role': 'pending' if has_admin else 'admin', 'created_at': time.time()}
    u = USERS.get(email)
    if not u or u['pass'] != body.get('password'): return {'error': {'message': 'Invalid login credentials'}}
    tok = uuid.uuid4().hex; TOKENS[tok] = u['id']
    return {'session': {'access_token': tok, 'user': {'id': u['id'], 'email': email}}, 'user': {'id': u['id'], 'email': email}}

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
    def send_json(self, obj, code=200):
        b = json.dumps(obj).encode(); self.send_response(code)
        self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path.startswith('/js/config.js') and 'demo=1' in (self.headers.get('Referer') or ''):
            b = b"window.LP_CONFIG = { supabaseUrl: '', supabaseKey: '' };"
            self.send_response(200); self.send_header('Content-Type', 'application/javascript'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        if self.path.startswith('/js/config.js'):
            b = ("window.LP_CONFIG = { supabaseUrl: 'http://localhost:%d/mock', supabaseKey: 'anon-publica-de-prueba' };" % PORT).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/javascript'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        if self.path.startswith('/mock/lastlink'):
            from urllib.parse import urlparse, parse_qs
            em = parse_qs(urlparse(self.path).query).get('email', [''])[0].lower()
            return self.send_json({'token': LINKS.get(em)})
        if self.path.startswith('/mock/stats'):
            with LOCK:
                return self.send_json({'stats': STATS, 'games': {k: {'status': v['data'].get('status'), 'events': len(v['data'].get('events') or []), 'champ': v['champ_id'], 'cat': v['cat_id']} for k, v in DB['games'].items() if v['data'].get('status') != 'final'},
                                       'counts': {t: len(DB[t]) for t in ('champs', 'teams', 'players', 'games', 'profiles', 'access')}, 'profiles': list(DB['profiles'].values()), 'access': DB['access']})
        if self.path.startswith('/mock/rt'):
            q = queue.Queue(); SUBS.append(q)
            self.send_response(200); self.send_header('Content-Type', 'text/event-stream'); self.send_header('Cache-Control', 'no-cache'); self.end_headers()
            try:
                self.wfile.write(b': ok\n\n'); self.wfile.flush()
                while True:
                    try: m = q.get(timeout=10); self.wfile.write(('data: ' + m + '\n\n').encode())
                    except queue.Empty: self.wfile.write(b': ping\n\n')
                    self.wfile.flush()
            except Exception: pass
            finally:
                if q in SUBS: SUBS.remove(q)
            return
        return super().do_GET()
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0); body = json.loads(self.rfile.read(n) or b'{}')
        with LOCK:
            if self.path.startswith('/mock/op'): return self.send_json(op(body))
            if self.path.startswith('/mock/auth/'): return self.send_json(auth(self.path.split('/')[-1], body))
        self.send_json({'error': 'no'}, 404)

ThreadingHTTPServer.daemon_threads = True
ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
