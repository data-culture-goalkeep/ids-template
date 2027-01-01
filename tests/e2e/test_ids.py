"""Screenshot and behaviour checks for the IDS app with a mocked Supabase.
Usage: python3 test_ids.py online|offline <dist dir> <port>"""
import os, json, sys, subprocess, time, re
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

mode, dist, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
F = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures.json')))
UID = '11111111-1111-4111-8111-111111111111'
OTHER = '44444444-4444-4444-8444-444444444444'
APP_USER = {'id': '22222222-2222-4222-8222-222222222222', 'client_id': F['client_id'], 'display_name': 'Swapneel',
            'client': {'name': 'Demo Foundation (synthetic data)'}, 'user_role': [{'role': {'name': 'admin'}}]}
SESSION = {'access_token': 'test', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'r',
           'user': {'id': UID, 'email': 'swapneel@goalkeep.net', 'aud': 'authenticated', 'role': 'authenticated', 'app_metadata': {'provider': 'google'}, 'user_metadata': {}}}
cur_year = [p for p in F['time_period'] if p['name'] == 'AY 2026-27'][0]['id']
writes, errs, checks = [], [], []
def ok(name, cond): checks.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name, flush=True)

srv = subprocess.Popen(['npx', 'vite', 'preview', '--outDir', dist, '--port', str(port), '--strictPort', '--bypass-lock'], cwd=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
import urllib.request
for _ in range(60):
    try: urllib.request.urlopen(f'http://localhost:{port}/', timeout=1); break
    except Exception: time.sleep(0.5)

def rest(route, request):
    u = urlparse(request.url); path = u.path; qs = parse_qs(u.query)
    single = 'vnd.pgrst.object' in (request.headers.get('accept') or '')
    if '/auth/v1/user' in path: return route.fulfill(json=SESSION['user'])
    if request.method in ('POST', 'PATCH') and '/rpc/' not in path:
        writes.append((request.method, path.split('/')[-1])); return route.fulfill(status=201, body='')
    t = path.split('/')[-1]
    if t == 'claim_app_user': return route.fulfill(json=None)
    if t == 'app_user':
        # The session asks for the signed-in user (with their client and roles); other screens list colleagues.
        if 'client:' in request.url or 'user_role' in request.url: return route.fulfill(json=APP_USER)
        return route.fulfill(json=[{'id': APP_USER['id'], 'client_id': APP_USER['client_id'], 'display_name': APP_USER['display_name'], 'status': 'active', 'attributes': {}},
                                   {'id': OTHER, 'client_id': APP_USER['client_id'], 'display_name': 'Priya Kulkarni', 'status': 'active', 'attributes': {}},
                                   {'id': '99999999-9999-4999-8999-999999999999', 'client_id': APP_USER['client_id'], 'display_name': 'System', 'status': 'active', 'attributes': {'system': True}}])
    if t in ('allowed_value', 'time_period', 'site', 'cohort', 'program'): return route.fulfill(json=F[t])
    if t == 'enrollment':
        if 'person_id' in qs: return route.fulfill(json=F['person_enrollments'])
        return route.fulfill(json=[e for e in F['enrollment'] if e['time_period_id'] == cur_year])
    if t == 'person': return route.fulfill(json=F['person'] if single else [F['person']])
    if t == 'person_relationship': return route.fulfill(json=F['rel'])
    return route.fulfill(status=404, json={'message': 'not mocked ' + t})

SEED = """async (F) => {
  const db = window._powersync; const c = F.client_id, uid = '%s', au = '%s', role = '33333333-3333-4333-8333-333333333333'
  const ins = (t, r) => db.execute(`INSERT INTO ${t} (${Object.keys(r).join(',')}) VALUES (${Object.keys(r).map(() => '?').join(',')})`, Object.values(r))
  await ins('client', {id: c, name: 'Demo Foundation (synthetic data)'})
  await ins('app_user', {id: au, client_id: c, auth_user_id: uid, display_name: 'Swapneel', status: 'active'})
  await ins('app_role', {id: role, client_id: c, name: 'admin'})
  await ins('user_role', {id: '44444444-4444-4444-8444-444444444444', client_id: c, app_user_id: au, role_id: role})
  for (const m of ['core', 'admin']) await ins('role_module_access', {id: crypto.randomUUID(), client_id: c, role_id: role, module: m, access: 'editable', can_see_personal_data: 1})
  for (const a of F.allowed_value) await ins('allowed_value', {id: crypto.randomUUID(), list_name: a.list_name, value: a.value, label_en: a.label_en, label_hi: a.label_hi, label_ta: a.label_ta, label_as: a.label_as, sort_order: a.sort_order, is_active: 1})
  for (const p of F.time_period) await ins('time_period', {...p, client_id: c})
  for (const s of F.site) await ins('site', {...s, client_id: c, status: 'active'})
  for (const x of F.cohort) await ins('cohort', {...x, client_id: c})
  for (const x of F.program) await ins('program', {...x, client_id: c})
  for (const e of F.enrollment.slice(0, 60)) {
    const p = e.person
    await ins('person', {id: p.id, client_id: c, external_id: p.external_id, gender: p.gender, birth_year: p.birth_year, site_id: p.site_id, status: 'active'})
    await ins('person_pii', {id: p.id, person_id: p.id, client_id: c, full_name: p.person_pii.full_name, date_of_birth: `${p.birth_year}-06-15`})
    await ins('enrollment', {id: e.id, client_id: c, person_id: p.id, time_period_id: e.time_period_id, role: 'beneficiary', grade: e.grade, stage: e.stage, status: e.status, enrolled_on: e.enrolled_on, cohort_id: e.cohort_id, consent_given: 1, consent_on: e.enrolled_on, consent_by: 'parent_guardian'})
  }
  await db.execute('DELETE FROM ps_crud')
  return (await db.get('SELECT count(*) AS n FROM enrollment')).n
}""" % (UID, APP_USER['id'])

with sync_playwright() as pw:
    b = pw.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    def page(w, h, lang='en'):
        ctx = b.new_context(viewport={'width': w, 'height': h})
        ctx.add_init_script(f"localStorage.setItem('sb-mock-auth-token', {json.dumps(json.dumps(SESSION))}); localStorage.setItem('ids.lang', '{lang}')")
        ctx.route('https://mock.supabase.co/**', rest)
        ctx.route('https://us.i.posthog.com/**', lambda r, q: r.fulfill(status=200, json={}))
        ctx.route('https://*.powersync.journeyapps.com/**', lambda r, q: r.abort())
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg
    base = f'http://localhost:{port}'

    if mode == 'online':
        for lang in ['en', 'hi', 'ta', 'as']:
            ctx, pg = page(1280, 900, lang); pg.goto(base + '/'); pg.wait_for_selector('table tbody tr', timeout=15000)
            ok(f'{lang}: list rows, 50 per page', pg.locator('table tbody tr').count() == 50 and pg.locator('main nav select').count() >= 1)
            ok(f'{lang}: one link per row, stretched over the row', pg.locator('table tbody tr').first.locator('a').count() == 1)
            pg.screenshot(path=f'/tmp/ids_list_{lang}.png'); ctx.close()
        ctx, pg = page(1280, 900, 'en'); pg.goto(base + '/'); pg.wait_for_selector('table tbody tr')
        pg.click('button[aria-label="Sort by Name"]'); pg.wait_for_timeout(200)
        names = pg.locator('table tbody tr td:first-child a').all_inner_texts()[:20]
        ok('sort by name ascending', names == sorted(names, key=str.lower))
        ok('sort state announced', pg.locator('th[aria-sort=ascending]').count() == 1)
        ok('filters in one card above the table, like other lists', pg.locator('table thead select, table thead input').count() == 0 and pg.get_by_label(re.compile(r'^Status')).count() == 1)
        pg.get_by_label(re.compile(r'^Status')).select_option('dropped_out'); pg.wait_for_timeout(200)
        sts = pg.locator('table tbody tr td:nth-child(6)').all_inner_texts()
        ok('status filter', len(sts) > 0 and all(s == 'Dropped out' for s in sts))
        ok('status filter shown as a chip', pg.get_by_role('button', name=re.compile('^Remove filter Status')).count() == 1)
        pg.get_by_role('searchbox').first.fill('pa', timeout=8000); pg.wait_for_timeout(200)
        nm = [x.split('\n') for x in pg.locator('table tbody tr td:first-child').all_inner_texts()]
        ok('search matches name or ID', all('pa' in ' '.join(n).lower() for n in nm))
        pg.screenshot(path='/tmp/ids_table_filtered.png'); pg.get_by_role('button', name='Reset all').click(); pg.wait_for_timeout(200)
        ok('reset all clears filters', pg.locator('table tbody tr').count() == 50 and pg.get_by_role('button', name='Reset all').count() == 0)
        pg.screenshot(path='/tmp/ids_table_en.png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 520}); ctx.close()
        ctx, pg = page(1280, 900, 'ta'); pg.goto(base + '/'); pg.wait_for_selector('table tbody tr')
        bb = pg.locator('table tbody tr').first.locator('td').nth(3).bounding_box(); pg.mouse.click(bb['x'] + 5, bb['y'] + bb['height'] / 2); pg.wait_for_selector('form', timeout=15000)
        ok('row opens the record in a side panel', '?open=' in pg.url and pg.get_by_role('dialog').locator('form').count() == 1); pg.screenshot(path='/tmp/ids_person_ta.png', full_page=True); ctx.close()
        ctx, pg = page(390, 844, 'as'); pg.goto(base + '/enroll'); pg.wait_for_selector('form', timeout=15000)
        pg.locator('button[type=submit]').click(); pg.wait_for_timeout(400)
        ok('as: validation messages translated', pg.locator('[role=alert]').count() > 2 and re.search('[\u0980-\u09FF]', pg.locator('[role=alert]').first.inner_text()))
        pg.screenshot(path='/tmp/ids_enroll_as_phone.png', full_page=True)
        ctx2, pg2 = page(390, 844, 'en'); pg2.goto(base + '/'); pg2.wait_for_selector('ul li a'); pg2.screenshot(path='/tmp/ids_list_phone.png'); ctx2.close()
    else:
        ctx, pg = page(1280, 900, 'hi')
        pg.goto(base + '/'); pg.wait_for_function('!!window._powersync', timeout=15000)
        pg.wait_for_function('navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true)', timeout=20000)
        pg.reload(); pg.wait_for_function('!!navigator.serviceWorker.controller', timeout=20000); pg.wait_for_timeout(1500)
        n = pg.evaluate(SEED, F); ok('seeded local copy', n == 60)
        ctx.set_offline(True)
        pg.reload()
        try: pg.wait_for_selector('table tbody tr', timeout=30000)
        except Exception:
            pg.screenshot(path='/tmp/ids_fail.png', full_page=True); print('BODY', pg.locator('body').inner_text()[:600]); print('ERRS', errs[:5]); raise
        ok('offline: app opens with no connection', True)
        ok('offline: list from device copy', pg.locator('table tbody tr').count() > 0)
        ok('offline: banner shown', pg.locator('[role=status]').count() > 0)
        pg.screenshot(path='/tmp/ids_offline_list_hi.png')
        # the user's case: go offline with the app already open, then open an existing record
        ctx.set_offline(False); pg.wait_for_timeout(500); ctx.set_offline(True); pg.wait_for_timeout(500)
        pg.locator('table tbody tr a').first.click(); pg.wait_for_url(re.compile(r'\?open='), timeout=15000)
        pg.wait_for_timeout(1500)
        ok('offline (went offline while open): existing record opens', pg.locator('form').count() > 0 and pg.locator('text=No one with this ID').count() == 0)
        pg.screenshot(path='/tmp/ids_offline_existing.png', full_page=True)
        pg.goto(base + '/enroll'); pg.wait_for_selector('form', timeout=15000)
        pg.fill('input[name=full_name]', 'Offline Test'); pg.select_option('select[name=gender]', 'female'); pg.fill('input[name=date_of_birth]', '2014-05-01')
        pg.fill('input[name=guardian_name]', 'Test Guardian'); pg.select_option('select[name=guardian_relationship]', 'mother')
        pg.locator('button[role=combobox]').first.click(); pg.wait_for_selector('[cmdk-item]', timeout=5000)
        pg.locator('[cmdk-item]').first.click(); pg.wait_for_timeout(300); pg.select_option('select[name=grade]', index=1)
        pg.check('input[name=consent_given]'); pg.locator('button[type=submit]').click()
        pg.wait_for_url(re.compile('/participant/'), timeout=15000); pg.wait_for_selector('form')
        ok('offline: saved and opened', 'Offline Test' in pg.locator('h1').inner_text())
        queued = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: 6 changes queued (person, pii, guardian x3, enrollment, status)', len(queued) == 7)
        pg.wait_for_timeout(3500); pg.screenshot(path='/tmp/ids_offline_person_hi.png', full_page=True)
        ok('offline: pending count shown', 'सिंक' in pg.locator('[role=status]').first.inner_text())
        # edit offline, then check the change log row
        pg.screenshot(path=f'/tmp/ids_read_participant_{mode}.png', full_page=True)
        ok('read mode: a saved participant opens for reading, with an Edit button', pg.locator('button[data-edit]').count() == 1 and pg.locator('button[type=submit]').count() == 0)
        pg.locator('button[data-edit]').click(); pg.wait_for_timeout(200)
        pg.select_option('select[name=status]', 'dropped_out'); pg.fill('input[name=exited_on]', time.strftime('%Y-%m-%d')); pg.fill('input[name=exit_reason]', 'Moved away')
        pg.locator('button[type=submit]').click(); pg.wait_for_timeout(1200)
        print('ALERTS', [a for a in pg.locator('[role=alert]').all_inner_texts()]); pg.screenshot(path='/tmp/ids_offline_edit.png', full_page=True)
        rows = pg.evaluate("async () => (await window._powersync.getAll(\"SELECT field, to_value FROM enrollment_status_change WHERE field = 'status'\"))")
        ok('offline: status change logged', any(r['to_value'] == 'dropped_out' for r in rows))
        ctx.close()
    b.close()
srv.terminate()
for n, c in checks: print('PASS' if c else 'FAIL', n)
print('page errors', errs[:5]); print('writes', writes[:12])
sys.exit(1 if any(not c for _, c in checks) else 0)
