import json, sys, time, subprocess, urllib.request, os
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'public'))
PORT = 8765; BASE = f'http://localhost:{PORT}/'
srv = subprocess.Popen([sys.executable, os.path.join(HERE, 'server.py'), ROOT, str(PORT)])
time.sleep(0.8)
def stats(): return json.load(urllib.request.urlopen(BASE + 'mock/stats'))
R = {}; errs = []
def wait_until(fn, t=8.0, step=0.1):
    end = time.time() + t
    while time.time() < end:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(step)
    return False
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        # 1) Respaldo de la demostración
        demo = b.new_page()
        demo.route('**/fonts.g*/**', lambda r: r.abort())
        demo.goto('file://' + ROOT + '/index.html'); demo.wait_for_timeout(1200)
        backup = demo.evaluate('JSON.stringify(LP.store.exportData())')
        bpath = os.path.join(HERE, 'respaldo-demo.json'); open(bpath, 'w').write(backup)
        R['backup_kb'] = len(backup) // 1024; demo.close()

        def ctx(w, h):
            c = b.new_context(viewport={'width': w, 'height': h})
            c.route('https://cdn.jsdelivr.net/npm/@supabase/**', lambda r: r.fulfill(path=os.path.join(HERE, 'mock-supabase.js'), content_type='application/javascript'))
            c.route('**/fonts.g*/**', lambda r: r.abort())
            pg = c.new_page()
            pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
            pg.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_' not in m.text and errs.append(m.text))
            return c, pg
        cA, A = ctx(1280, 900)   # administrador
        A.goto(BASE + '#/acceso'); A.wait_for_timeout(800)
        R['online_flag'] = A.evaluate('LP.store.online')
        R['empty_home'] = A.evaluate('LP.store.champs().length')
        A.click('summary:has-text("Créala aquí")')
        A.fill('#suName', 'José Marval'); A.fill('#suEmail', 'jose@ejemplo.com'); A.fill('#suPass', 'clave-segura-1')
        A.click('#scSignup button[type=submit]'); A.wait_for_timeout(600)
        R['admin_role'] = A.evaluate('LP.store.currentUser() && LP.store.currentUser().role')
        # 2) Restaurar respaldo
        A.goto(BASE + '#/admin/respaldo'); A.wait_for_timeout(300)
        A.set_input_files('#restoreFile', bpath)
        A.click('[data-ad="restore"]'); A.wait_for_timeout(100); A.click('[data-ad="restore"]')
        wait_until(lambda: stats()['counts']['games'] > 50, 20)
        A.wait_for_timeout(800)
        s = stats(); R['db_counts'] = s['counts']
        R['admin_sees_games'] = A.evaluate('LP.store.games().length')

        # 3) Anotador se registra (queda sin acceso)
        cB, B = ctx(390, 844)
        B.goto(BASE + '#/acceso'); B.wait_for_timeout(1500)
        B.click('summary:has-text("Créala aquí")')
        B.fill('#suName', 'Pedro Anotador'); B.fill('#suEmail', 'pedro@ejemplo.com'); B.fill('#suPass', 'corta')
        B.click('#scSignup button[type=submit]'); B.wait_for_timeout(200)
        R['short_pass_rejected'] = B.is_visible('#suErr')
        B.fill('#suPass', 'clave-pedro-1'); B.click('#scSignup button[type=submit]'); B.wait_for_timeout(700)
        R['scorer_pending_msg'] = B.locator('text=todavía no tiene permisos').count() > 0
        # sin acceso no puede guardar
        gid_other = B.evaluate("LP.store.games({champ:'MASTER26',cat:'master',status:'scheduled'})[0].id")
        B.evaluate(f"(()=>{{const g=JSON.parse(JSON.stringify(LP.store.game('{gid_other}')));g.status='live';LP.store.saveGame(g)}})()")
        B.wait_for_timeout(800)
        R['pending_write_blocked'] = stats()['games'][gid_other]['status'] == 'scheduled'
        R['pending_error_shown'] = B.evaluate('LP.store.syncInfo().error')
        B.evaluate('LP.store.clearError()')
        # restablecer la copia local con el dato real (como al recargar)
        B.reload(); B.wait_for_timeout(1500)
        R['local_restored_after_reload'] = B.evaluate(f"LP.store.game('{gid_other}').status")

        # 4) Administrador le da acceso a Master
        A.goto(BASE + '#/admin/usuarios'); A.wait_for_timeout(300)
        A.evaluate('LP.ui.render()'); A.wait_for_timeout(200)
        R['admin_pending_notice'] = A.locator('text=esperando acceso').count() > 0
        A.click('[data-ad="user-edit"][data-v="pedro@ejemplo.com"]'); A.wait_for_timeout(150)
        A.select_option('#uRole', 'scorer'); A.wait_for_timeout(150)
        A.check('[data-acc="MASTER26|master"]'); A.click('[data-ad="user-save"]'); A.wait_for_timeout(600)
        s = stats(); R['access_rows'] = s['access']; R['pedro_role'] = [x['role'] for x in s['profiles'] if x['email'] == 'pedro@ejemplo.com']

        # 5) El anotador revisa de nuevo y anota
        if B.locator('[data-sc="recheck"]').count(): B.click('[data-sc="recheck"]')
        else: B.reload()
        B.wait_for_timeout(1500)
        R['scorer_role_now'] = B.evaluate('LP.store.currentUser() && LP.store.currentUser().role')
        B.goto(BASE + '#/anotador'); B.wait_for_timeout(400)
        gid = B.evaluate("LP.store.games({champ:'MASTER26',cat:'master',status:'scheduled'}).sort((a,b)=>a.num-b.num)[0].id")
        B.goto(BASE + f'#/anotar/{gid}/preparar'); B.wait_for_timeout(400)
        B.click('[data-sc="start"]'); B.wait_for_timeout(500)
        def walk(pg):
            for _ in range(4): pg.click('[data-sc="pitch"][data-k="B"]'); pg.wait_for_timeout(40)
            pg.click('[data-sc="commit"]'); pg.wait_for_timeout(60)
        walk(B); B.wait_for_timeout(800)
        loc_ev = B.evaluate(f"LP.store.game('{gid}').events.length")
        R['after_start'] = {'local': loc_ev, 'db': stats()['games'][gid]}
        R['chip_online'] = B.inner_text('.sync-chip')

        # 6) Público ve en tiempo real
        cC, C = ctx(390, 844)
        C.goto(BASE + f'#/j/{gid}'); C.wait_for_timeout(1500)
        before = C.evaluate(f"LP.store.game('{gid}').events.length")
        walk(B)
        ok = wait_until(lambda: C.evaluate(f"LP.store.game('{gid}').events.length") > before, 6)
        R['realtime_public'] = {'before': before, 'after': C.evaluate(f"LP.store.game('{gid}').events.length"), 'ok': ok}
        R['public_view_has_score'] = C.locator('text=Base por bolas').count() + C.locator('text=base por bolas').count() > 0

        # 7) Sin señal: anota, queda en cola, sube al volver
        db_before = stats()['games'][gid]['events']
        cB.set_offline(True); B.wait_for_timeout(300)
        walk(B); walk(B); B.wait_for_timeout(600)
        R['offline_chip'] = B.inner_text('.sync-chip')
        R['offline_db_unchanged'] = stats()['games'][gid]['events'] == db_before
        R['offline_local'] = B.evaluate(f"LP.store.game('{gid}').events.length")
        cB.set_offline(False)
        ok = wait_until(lambda: stats()['games'][gid]['events'] == R['offline_local'], 12)
        B.wait_for_timeout(300)
        R['back_online'] = {'flushed': ok, 'chip': B.inner_text('.sync-chip'), 'outbox': B.evaluate('LP.store.syncInfo().total')}
        R['public_caught_up'] = wait_until(lambda: C.evaluate(f"LP.store.game('{gid}').events.length") == R['offline_local'], 6)

        # 8) Recargar sin base de datos: abre con la copia guardada y la cola
        cB.route('**/mock/op', lambda r: r.abort())
        walk(B); B.wait_for_timeout(400)
        n_local = B.evaluate(f"LP.store.game('{gid}').events.length")
        B.reload(); B.wait_for_timeout(1800)
        R['reload_no_db'] = {'events': B.evaluate(f"LP.store.game('{gid}').events.length"), 'expected': n_local, 'user': B.evaluate('LP.store.currentUser() && LP.store.currentUser().role'), 'games': B.evaluate('LP.store.games().length'), 'pending': B.evaluate('LP.store.syncInfo().total')}
        cB.unroute('**/mock/op')
        ok = wait_until(lambda: stats()['games'][gid]['events'] == n_local, 12)
        R['reload_queue_flushed'] = ok

        # 9) Juego de otra categoría: bloqueado por permisos
        other = B.evaluate("LP.store.games({champ:'MENORES26',status:'scheduled'})[0].id")
        B.evaluate(f"(()=>{{const g=JSON.parse(JSON.stringify(LP.store.game('{other}')));g.status='live';LP.store.saveGame(g)}})()")
        B.wait_for_timeout(1000)
        R['other_cat_blocked'] = stats()['games'][other]['status'] == 'scheduled'
        R['other_cat_msg'] = B.evaluate('LP.store.syncInfo().error')
        R['outbox_after_block'] = B.evaluate('LP.store.syncInfo().total')
        R['other_cat_local_reverted'] = B.evaluate(f"LP.store.game('{other}').status")

        # 10) Público en el inicio y posiciones
        C.goto(BASE + '#/c/MASTER26/master/posiciones'); C.wait_for_timeout(500)
        R['standings_rows'] = C.locator('table.data tbody tr').count()
        # 11) Quitar acceso
        A.goto(BASE + '#/admin/usuarios'); A.wait_for_timeout(300)
        A.click('[data-ad="user-del"][data-v="pedro@ejemplo.com"]'); A.wait_for_timeout(100)
        A.click('[data-ad="user-del"][data-v="pedro@ejemplo.com"]'); A.wait_for_timeout(600)
        s = stats(); R['after_remove'] = {'role': [x['role'] for x in s['profiles'] if x['email'] == 'pedro@ejemplo.com'], 'access': len(s['access'])}
        # 12) Salir y entrar
        A.goto(BASE + '#/acceso'); A.wait_for_timeout(300)
        A.click('[data-sc="logout"]'); A.wait_for_timeout(400)
        A.fill('#lgUser', 'jose@ejemplo.com'); A.fill('#lgPass', 'mala'); A.click('#scLogin button[type=submit]'); A.wait_for_timeout(500)
        R['bad_login'] = A.is_visible('#lgErr')
        A.fill('#lgPass', 'clave-segura-1'); A.click('#scLogin button[type=submit]'); A.wait_for_timeout(800)
        R['relogin'] = {'role': A.evaluate('LP.store.currentUser() && LP.store.currentUser().role'), 'hash': A.evaluate('location.hash')}
        B.screenshot(path=os.path.join(HERE, 'online-scorer.png'))
        A.goto(BASE + '#/admin/usuarios'); A.wait_for_timeout(400); A.screenshot(path=os.path.join(HERE, 'online-users.png'))
        R['stats'] = stats()['stats']
        R['demo_text_online'] = A.locator('text=demostración').count()
finally:
    srv.terminate()
print(json.dumps(R, indent=1, ensure_ascii=False))
print('errors', errs)
