"""Checks for the module menu, Sessions & attendance, and Assessments, with a mocked Supabase (online) or a seeded device copy (offline).
Usage: python3 test_modules.py online|offline <dist dir> <port>"""
import os, json, sys, subprocess, time, re, uuid, datetime as dt, urllib.request
from collections import Counter
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

mode, dist, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
F = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures.json')))
C_ID = F['client_id']
UID = '11111111-1111-4111-8111-111111111111'
APP_USER = {'id': '22222222-2222-4222-8222-222222222222', 'client_id': C_ID, 'display_name': 'Swapneel',
            'client': {'name': 'Demo Foundation (synthetic data)'}, 'user_role': [{'role': {'name': 'admin'}}]}
SESSION = {'access_token': 'test', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': 4102444800, 'refresh_token': 'r',
           'user': {'id': UID, 'email': 'swapneel@goalkeep.net', 'aud': 'authenticated', 'role': 'authenticated', 'app_metadata': {'provider': 'google'}, 'user_metadata': {}}}
CUR = [p for p in F['time_period'] if p['name'] == 'AY 2026-27'][0]['id']
today = dt.date.today(); d = lambda n: (today + dt.timedelta(days=n)).isoformat()
u = lambda: str(uuid.uuid4())

# --- synthetic module data around one class that has students among the first 60 enrollments (what the offline seed loads)
first60 = F['enrollment'][:60]
CLS = Counter(e['cohort_id'] for e in first60 if e['time_period_id'] == CUR and e['status'] == 'active').most_common(1)[0][0]
kids = [e['person']['id'] for e in first60 if e['cohort_id'] == CLS and e['status'] == 'active']
all_kids = [e['person']['id'] for e in F['enrollment'] if e['cohort_id'] == CLS and e['status'] == 'active' and e['time_period_id'] == CUR]
ROLE = '33333333-3333-4333-8333-333333333333'
for s_ in F['site']: s_.setdefault('site_type', 'school'); s_.setdefault('status', 'active'); s_.setdefault('client_id', C_ID)
for a in F['allowed_value']: a.setdefault('id', str(uuid.uuid5(uuid.NAMESPACE_DNS, a['list_name'] + a['value']))); a.setdefault('client_id', None); a.setdefault('is_active', True); a.setdefault('attributes', {'translation_review': True} if a['list_name'] == 'session_mode' else {})
std = lambda r: {**r, 'client_id': C_ID}
TOOL, BASE, MID, END = u(), u(), u(), u()
Q = [std({'id': u(), 'assessment_tool_id': TOOL, 'item_code': c, 'text_en': en, 'text_hi': hi, 'text_ta': None, 'text_as': None, 'domain': dom, 'max_score': 4, 'attributes': {'sort': i}})
     for i, (c, en, hi, dom) in enumerate([('R1', 'Letter recognition', 'अक्षर पहचान', 'reading'), ('R2', 'Word reading', 'शब्द पढ़ना', 'reading'),
                                          ('M1', 'Number recognition (1–99)', 'संख्या पहचान (1–99)', 'maths'), ('M2', 'Addition with carrying', 'हासिल वाला जोड़', 'maths')], 1)]
S1, S2, S3 = u(), u(), u()
NEW = {
    'app_role': [std({'id': ROLE, 'name': 'admin'}), std({'id': '55555555-5555-4555-8555-555555555555', 'name': 'field_staff'}), std({'id': '66666666-6666-4666-8666-666666666666', 'name': 'funder_viewer'})],
    'role_module_access': [std({'id': u(), 'role_id': ROLE, 'module': m, 'access': 'editable', 'can_see_personal_data': True}) for m in ('core', 'delivery', 'education', 'admin', 'case', 'mel_framework', 'inventory', 'finance', 'staff', 'livelihood', 'visits', 'feedback', 'content')],
    'client_config': [std({'id': u(), 'setting_key': 'modules.enabled', 'setting_value': ['core', 'delivery', 'education', 'case', 'mel_framework', 'inventory', 'finance', 'staff', 'livelihood', 'visits', 'feedback', 'content']})],
    'subject': [std({'id': u(), 'name': 'Reading', 'code': 'READ'}), std({'id': u(), 'name': 'Maths', 'code': 'MATH'})],
    'assessment_tool': [std({'id': TOOL, 'name': 'Foundational learning check', 'tool_type': 'assessment', 'status': 'active', 'attributes': {'levels': {'developing': 0.4, 'proficient': 0.75}}})],
    'assessment_question': Q,
    'assessment_round': [std({'id': BASE, 'assessment_tool_id': TOOL, 'round_type': 'baseline', 'time_period_id': CUR, 'label': 'Baseline 2026-27', 'program_id': None, 'cohort_id': None, 'window_start': '2026-07-01', 'window_end': '2026-08-14', 'status': 'closed'}),
                         std({'id': MID, 'assessment_tool_id': TOOL, 'round_type': 'midline', 'time_period_id': CUR, 'label': 'Midline 2026-27', 'program_id': None, 'cohort_id': None, 'window_start': d(-20), 'window_end': d(30), 'status': 'open'}),
                         std({'id': END, 'assessment_tool_id': TOOL, 'round_type': 'endline', 'time_period_id': CUR, 'label': 'Endline 2026-27', 'program_id': None, 'cohort_id': None, 'window_start': d(60), 'window_end': d(90), 'status': 'planned'})],
    'assessment': [std({'id': u(), 'assessment_round_id': BASE, 'person_id': k, 'site_id': None, 'subject_id': None, 'baseline_assessment_id': None, 'score': 8, 'max_score': 16,
                        'level': 'developing', 'completion_status': 'completed', 'assessed_on': '2026-07-10'}) for k in kids],
    'assessment_response': [],
    'session': [std({'id': S1, 'cohort_id': CLS, 'site_id': None, 'program_id': None, 'session_type': 'class', 'topic': 'Letter sounds', 'subject_id': None, 'planned_on': d(-7), 'held_on': d(-7), 'status': 'held', 'cancel_reason': None, 'duration_minutes': 45, 'mode': 'in_person', 'headcount': len(kids) - 1}),
                std({'id': S2, 'cohort_id': CLS, 'site_id': None, 'program_id': None, 'session_type': 'class', 'topic': 'Counting in tens', 'subject_id': None, 'planned_on': d(-14), 'held_on': d(-14), 'status': 'held', 'cancel_reason': None, 'duration_minutes': 45, 'mode': 'in_person', 'headcount': len(kids)}),
                std({'id': S3, 'cohort_id': CLS, 'site_id': None, 'program_id': None, 'session_type': 'class', 'topic': 'Story retelling', 'subject_id': None, 'planned_on': d(5), 'held_on': None, 'status': 'planned', 'cancel_reason': None, 'duration_minutes': 45, 'mode': 'in_person', 'headcount': None})],
}
NEW['attendance'] = [std({'id': u(), 'session_id': S1, 'person_id': k, 'status': 'absent' if i == 0 else 'present', 'attended_on': d(-7), 'cohort_id': CLS, 'site_id': None, 'reason': None}) for i, k in enumerate(all_kids)]
ABSENT_KID = all_kids[0]

# Cases & indicators
OTHER = '44444444-4444-4444-8444-444444444444'
def month_start(k):
    y, m = today.year, today.month + k
    while m < 1: y, m = y - 1, m + 12
    while m > 12: y, m = y + 1, m - 12
    return dt.date(y, m, 1)
MONTHS = [std({'id': u(), 'name': month_start(k).strftime('%b %Y'), 'period_type': 'month', 'start_date': month_start(k).isoformat(),
               'end_date': (month_start(k + 1) - dt.timedelta(days=1)).isoformat()}) for k in range(-4, 3)]
CUR_M, PREV_M = MONTHS[4], MONTHS[3]
NEW['time_period'] = [std(p) for p in F['time_period']] + MONTHS
O1 = u(); NEW['outcome'] = [std({'id': O1, 'code': 'O1', 'name': 'Children attend regularly', 'sort_order': 1})]
IND = [std({'id': u(), 'code': c, 'name': n, 'definition': None, 'unit': un, 'direction': d, 'data_source': 'manual_entry', 'outcome_id': O1, 'program_id': None, 'status': 'active', 'attributes': {'sort': i}})
       for i, (c, n, un, d) in enumerate([('I1.1', 'Attendance rate', 'percent', 'higher_is_better'), ('I1.2', 'Children absent 3 or more sessions', 'count', 'lower_is_better')], 1)]
NEW['indicator'] = IND
NEW['target'] = [std({'id': u(), 'indicator_id': IND[0]['id'], 'site_id': None, 'time_period_id': None, 'applies_to_all': True, 'period_start': None, 'period_end': None, 'target_value': 85}),
                 std({'id': u(), 'indicator_id': IND[1]['id'], 'site_id': None, 'time_period_id': None, 'applies_to_all': True, 'period_start': None, 'period_end': None, 'target_value': 5})]
SITES = [x['id'] for x in F['site']]
def iv(ind, m, site, v, st, by): return std({'id': u(), 'indicator_id': ind['id'], 'time_period_id': m['id'], 'site_id': site, 'cohort_id': None, 'value': v, 'status': st, 'note': None, 'last_updated_by': by, 'created_by': by})
NEW['indicator_value'] = ([iv(i, PREV_M, s_, 80 if i is IND[0] else 4, 'verified', OTHER) for i in IND for s_ in SITES]
  + [iv(IND[0], CUR_M, SITES[0], 88, 'submitted', OTHER), iv(IND[1], CUR_M, SITES[0], 3, 'submitted', OTHER)]
  + [iv(IND[0], CUR_M, SITES[1], 72, 'draft', APP_USER['id'])]
  + ([iv(IND[0], CUR_M, SITES[2], 90, 'submitted', APP_USER['id']), iv(IND[1], CUR_M, SITES[2], 2, 'submitted', APP_USER['id'])] if len(SITES) > 2 else []))
CASE_OVERDUE, CASE_OK = u(), u()
NEW['case'] = [std({'id': CASE_OVERDUE, 'person_id': kids[0], 'cohort_id': CLS, 'site_id': None, 'case_type': 'attendance', 'opened_on': d(-30), 'risk_level': 'high', 'status': 'open', 'closed_on': None, 'resolution_type': None, 'closure_reason': None, 'attributes': {'summary': 'Missed most sessions this month.'}, 'created_by': None, 'owner_user_id': OTHER}),
               std({'id': CASE_OK, 'person_id': kids[1], 'cohort_id': CLS, 'site_id': None, 'case_type': 'learning', 'opened_on': d(-20), 'risk_level': 'low', 'status': 'in_progress', 'closed_on': None, 'resolution_type': None, 'closure_reason': None, 'attributes': {'summary': 'Struggling with letter sounds.'}, 'created_by': None})]
PLANNED = u()
NEW['follow_up'] = [std({'id': PLANNED, 'case_id': CASE_OVERDUE, 'person_id': kids[0], 'follow_up_type': 'case', 'due_on': d(-3), 'done_on': None, 'contact_status': None, 'outcome': None, 'created_at': None}),
                    std({'id': u(), 'case_id': CASE_OK, 'person_id': kids[1], 'follow_up_type': 'case', 'due_on': d(-10), 'done_on': d(-9), 'contact_status': 'reached', 'outcome': 'Met the teacher.', 'created_at': None}),
                    std({'id': u(), 'case_id': CASE_OK, 'person_id': kids[1], 'follow_up_type': 'case', 'due_on': d(6), 'done_on': None, 'contact_status': None, 'outcome': None, 'created_at': None})]

# Stock & grants
CLS_SITE = [c for c in F['cohort'] if c['id'] == CLS][0]['site_id']
OTHER_SITE = [x for x in SITES if x != CLS_SITE][0]
WB, BAG = u(), u()
NEW['inventory_item'] = [std({'id': WB, 'name': 'Reading workbook', 'item_type': 'stock', 'category': 'Learning materials', 'unit': 'books', 'unit_price': 85, 'organisation_id': None, 'attributes': {'reorder_level': 5}}),
                         std({'id': BAG, 'name': 'School bag', 'item_type': 'stock', 'category': None, 'unit': 'pieces', 'unit_price': 350, 'organisation_id': None, 'attributes': {'reorder_level': 12}})]
mv = lambda i, site, kind, q, on, **kw: std({'id': u(), 'inventory_item_id': i, 'site_id': site, 'recipient_person_id': kw.get('to'), 'recipient_site_id': None, 'movement_type': kind, 'quantity': q, 'moved_on': on, 'attributes': kw.get('a', {}), 'created_at': on})
NEW['stock_movement'] = [mv(WB, CLS_SITE, 'received', len(all_kids) + 3, '2026-06-12'), mv(WB, OTHER_SITE, 'received', 40, '2026-06-12'), mv(BAG, CLS_SITE, 'received', 12, '2026-06-20'),
                         mv(WB, CLS_SITE, 'issued', 1, '2026-07-01', to=all_kids[0])]
FUND, VEND, GRANT, L_MAT, L_TRV = u(), u(), u(), u(), u()
NEW['organisation'] = [std({'id': FUND, 'name': 'Sahyadri Education Foundation', 'org_type': 'donor', 'roles': ['donor'], 'status': 'active'}), std({'id': VEND, 'name': 'Shree Stationers', 'org_type': 'supplier', 'roles': ['vendor'], 'status': 'active'})]
NEW['grant_award'] = [std({'id': GRANT, 'name': 'Foundational literacy 2026-27', 'funder_id': FUND, 'program_id': None, 'start_date': '2026-04-01', 'end_date': '2027-03-31', 'approved_amount': 1000000, 'currency': 'INR'})]
NEW['grant_budget_line'] = [std({'id': L_MAT, 'grant_id': GRANT, 'budget_head': 'Learning materials', 'amount': 200000}), std({'id': L_TRV, 'grant_id': GRANT, 'budget_head': 'Travel', 'amount': 50000})]
tx = lambda kind, amt, on, st, line=None, by=OTHER, **a: std({'id': u(), 'transaction_type': kind, 'document_type': 'invoice', 'grant_id': GRANT, 'budget_line_id': line, 'organisation_id': None, 'amount': amt, 'currency': 'INR', 'transacted_on': on, 'status': st, 'financial_year': '2026-27', 'attributes': a, 'last_updated_by': by, 'created_by': by})
TX_PENDING = tx('expense', 48000, '2026-11-30', 'submitted', L_TRV, description='Field visits')
NEW['finance_transaction'] = [tx('receipt', 500000, '2026-04-10', 'verified', reference='SEF-1'), tx('expense', 60000, '2026-06-30', 'verified', L_MAT, description='Workbooks'),
                              tx('expense', 9000, '2026-07-30', 'rejected', L_MAT, description='Bags', review_note='Wrong invoice'), TX_PENDING]
# Staff & jobs
T1, T2, EMP, JOB, P1, P2, FU1 = u(), u(), u(), u(), u(), u(), u()
NEW['person'] = [std({'id': T1, 'gender': 'female', 'status': 'active', 'site_id': CLS_SITE, 'attributes': {'staff': True}, 'external_id': 'ST-001'}),
                 std({'id': T2, 'gender': 'male', 'status': 'active', 'site_id': OTHER_SITE, 'attributes': {'staff': True}, 'external_id': 'ST-002'})]
NEW['person_pii'] = [std({'id': T1, 'person_id': T1, 'full_name': 'Anita Pawar', 'phone': '9822001111', 'email': None}), std({'id': T2, 'person_id': T2, 'full_name': 'Sunil More', 'phone': None, 'email': None})]
NEW['enrollment'] = [std({'id': u(), 'person_id': p_, 'role': 'staff', 'status': 'active', 'stage': 'enrolled', 'enrolled_on': '2026-06-01', 'exited_on': None, 'program_id': None, 'cohort_id': None, 'time_period_id': None}) for p_ in (T1, T2)]
NEW['assignment'] = [std({'id': u(), 'person_id': T1, 'assignment_role': 'teacher', 'program_id': None, 'cohort_id': CLS, 'site_id': CLS_SITE, 'subject_id': None, 'time_period_id': CUR, 'start_date': '2026-06-15', 'end_date': None})]
NEW['user_role'] = [std({'id': u(), 'app_user_id': APP_USER['id'], 'role_id': ROLE, 'site_id': None, 'program_id': None}), std({'id': u(), 'app_user_id': OTHER, 'role_id': '55555555-5555-4555-8555-555555555555', 'site_id': None, 'program_id': None})]
NEW['organisation'].append(std({'id': EMP, 'name': 'Deccan Logistics', 'org_type': 'company', 'roles': ['employer'], 'status': 'active', 'sector': 'logistics'}))
NEW['job_opening'] = [std({'id': JOB, 'employer_organisation_id': EMP, 'title': 'Warehouse assistant', 'job_role': 'Warehouse operations', 'program_id': None, 'employment_type': 'full_time',
                           'openings_count': 3, 'monthly_pay_min': 12000, 'monthly_pay_max': 14000, 'requirements': '10th pass', 'opened_on': d(-60), 'closes_on': d(5), 'status': 'open', 'created_at': '2026-11-01T10:00:00Z', 'created_by': OTHER, 'updated_at': '2026-12-01T09:30:00Z', 'last_updated_by': APP_USER['id']})]
NEW['placement'] = [std({'id': P1, 'person_id': kids[2], 'job_opening_id': JOB, 'employer_organisation_id': EMP, 'enrollment_id': None, 'stage': 'joined', 'applied_on': d(-55), 'offered_on': d(-45), 'joined_on': d(-40), 'left_on': None, 'exit_reason': None, 'job_role': 'Warehouse operations', 'monthly_pay': 12500}),
                    std({'id': P2, 'person_id': kids[3], 'job_opening_id': JOB, 'employer_organisation_id': EMP, 'enrollment_id': None, 'stage': 'interviewed', 'applied_on': d(-20), 'offered_on': None, 'joined_on': None, 'left_on': None, 'exit_reason': None, 'job_role': None, 'monthly_pay': None})]
NEW['follow_up'].append(std({'id': FU1, 'case_id': None, 'person_id': kids[2], 'follow_up_type': 'employment', 'placement_id': P1, 'employer_organisation_id': EMP, 'due_on': d(-10), 'done_on': None, 'contact_status': None, 'outcome': None, 'monthly_pay': None, 'job_role': 'Warehouse operations', 'attributes': {'months': 1}, 'created_at': None}))
V1, FB1, CI1 = u(), u(), u()
NEW['interaction'] = [std({'id': V1, 'interaction_type': 'school_visit', 'occurred_on': d(-3), 'person_id': None, 'site_id': CLS_SITE, 'staff_id': T1, 'program_id': None, 'topics': 'Reading levels', 'notes': None, 'actions': None, 'headcount': None}),
                      std({'id': u(), 'interaction_type': 'home_visit', 'occurred_on': d(-10), 'person_id': kids[0], 'site_id': CLS_SITE, 'staff_id': T2, 'program_id': None, 'topics': 'Absent for two weeks', 'notes': None, 'actions': 'Call again Friday', 'headcount': None})]
NEW['feedback'] = [std({'id': FB1, 'feedback_type': 'complaint', 'person_id': kids[1], 'site_id': CLS_SITE, 'submitted_at': d(-20) + 'T00:00:00+05:30', 'rating': None, 'details': 'The van came late three days this week.', 'priority': 'high', 'status': 'open', 'resolved_on': None, 'attributes': {}}),
                   std({'id': u(), 'feedback_type': 'suggestion', 'person_id': None, 'site_id': OTHER_SITE, 'submitted_at': d(-2) + 'T00:00:00+05:30', 'rating': None, 'details': 'Homework sheet in Marathi please.', 'priority': 'low', 'status': 'resolved', 'resolved_on': d(-1), 'attributes': {}})]
NEW['content_item'] = [std({'id': CI1, 'title': 'Phonics flashcards set A', 'content_type': 'worksheet', 'program_id': None, 'subject_id': None, 'language': 'Marathi', 'version': 'v1', 'released_on': d(-60), 'url': None, 'attributes': {}}),
                       std({'id': u(), 'title': 'Rhymes audio pack', 'content_type': 'audio', 'program_id': None, 'subject_id': None, 'language': 'Marathi', 'version': None, 'released_on': None, 'url': None, 'attributes': {}})]
NEW['content_delivery'] = [std({'id': u(), 'content_item_id': CI1, 'person_id': k_, 'cohort_id': CLS, 'site_id': CLS_SITE, 'channel': 'whatsapp', 'shared_on': d(-30), 'received_on': d(-29) if i_ < 3 else None, 'used_on': d(-28) if i_ < 1 else None}) for i_, k_ in enumerate(kids[:5])]
STORE = {'organisation', 'interaction', 'feedback', 'content_item', 'content_delivery', 'case', 'follow_up', 'indicator_value', 'stock_movement', 'finance_transaction', 'person', 'person_pii', 'enrollment', 'assignment', 'job_opening', 'placement'}  # the mock keeps what the app saves to these tables
FLAGS = {'education': 'editable'}
CLAIMS = []

writes, bodies, errs, checks = [], [], [], []
def lab(pg, name):
    # A field by its label, ignoring the "Remove filter …" chips that also mention it.
    return pg.get_by_label(name).and_(pg.locator(':not([aria-label^="Remove filter"])'))

def ok(name, cond): checks.append((name, bool(cond)))

srv = subprocess.Popen(['npx', 'vite', 'preview', '--outDir', dist, '--port', str(port), '--strictPort', '--bypass-lock'], cwd=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
import atexit, os, signal; atexit.register(lambda: os.killpg(srv.pid, signal.SIGTERM))
for _ in range(60):
    try: urllib.request.urlopen(f'http://localhost:{port}/', timeout=1); break
    except Exception: time.sleep(0.5)

def filt(rows, qs):
    out = rows
    for k, vs in qs.items():
        if k in ('select', 'order', 'offset', 'limit', 'on_conflict'): continue
        v = vs[0]
        if v == 'is.null': out = [r for r in out if r.get(k) is None]
        elif v.startswith('eq.'): out = [r for r in out if str(r.get(k)) == v[3:]]
    return out

# Supabase's own limit: never more than 1,000 rows a request, however many are asked for; the total comes in Content-Range.
MAX_ROWS = 1000
def paged(route, request, rows, qs):
    start = int(qs.get('offset', ['0'])[0]); part = rows[start:start + min(int(qs.get('limit', [MAX_ROWS])[0]), MAX_ROWS)]
    total = len(rows) if 'count=exact' in (request.headers.get('prefer') or '') else '*'
    return route.fulfill(json=part, headers={'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': f'{start}-{start + len(part) - 1}/{total}'})

def rest(route, request):
    p = urlparse(request.url); path = p.path; qs = parse_qs(p.query)
    single = 'vnd.pgrst.object' in (request.headers.get('accept') or '')
    if '/auth/v1/user' in path: return route.fulfill(json=SESSION['user'])
    t = path.split('/')[-1]
    if request.method in ('POST', 'PATCH') and '/rpc/' not in path:
        writes.append((request.method, t)); bodies.append((request.method, t, request.post_data_json))
        if t in STORE:
            body = request.post_data_json; rows_ = body if isinstance(body, list) else [body]
            if request.method == 'POST':
                for r_ in rows_:
                    r_ = {**r_, 'id': r_.get('id') or r_.get('person_id')}
                    NEW[t] = [x for x in NEW[t] if x['id'] != r_['id']] + [{**r_, 'client_id': r_.get('client_id', C_ID), 'last_updated_by': APP_USER['id']}]
            else:
                rid = qs.get('id', qs.get('person_id', ['eq.']))[0][3:]
                NEW[t] = [{**x, **rows_[0], 'last_updated_by': APP_USER['id']} if x['id'] == rid else x for x in NEW[t]]
        return route.fulfill(status=201, body='')
    if t == 'claim_app_user': CLAIMS.append(1); return route.fulfill(json=None)
    if t == 'app_user':
        # The session asks for the signed-in user (with their client and roles); other screens list colleagues.
        if 'client:' in request.url or 'user_role' in request.url: return route.fulfill(json=APP_USER)
        return route.fulfill(json=[{'id': APP_USER['id'], 'client_id': APP_USER['client_id'], 'display_name': APP_USER['display_name'], 'status': 'active', 'attributes': {}},
                                   {'id': OTHER, 'client_id': APP_USER['client_id'], 'display_name': 'Priya Kulkarni', 'status': 'active', 'attributes': {}},
                                   {'id': '99999999-9999-4999-8999-999999999999', 'client_id': APP_USER['client_id'], 'display_name': 'System', 'status': 'active', 'attributes': {'system': True}}])
    if t == 'role_module_access':
        rows = [r if r['module'] != 'education' else {**r, 'access': FLAGS['education']} for r in NEW[t]]
        return route.fulfill(json=filt(rows, qs))
    if t == 'enrollment' and qs.get('role', [''])[0] != 'eq.staff': return route.fulfill(json=[e for e in F['enrollment'] if e['time_period_id'] == CUR])
    if t in NEW: return paged(route, request, filt(NEW[t], qs), qs)
    if t in ('allowed_value', 'time_period', 'site', 'cohort', 'program'): return route.fulfill(json=F[t])
    if t == 'enrollment': return route.fulfill(json=[e for e in F['enrollment'] if e['time_period_id'] == CUR])
    return route.fulfill(status=404, json={'message': 'not mocked ' + t})

SEED = """async ([F, NEW, uid, au]) => {
  const db = window._powersync; const c = F.client_id
  const ins = (t, r) => { const o = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'boolean' ? (v ? 1 : 0) : v && typeof v === 'object' ? JSON.stringify(v) : v]))
    return db.execute(`INSERT INTO "${t}" (${Object.keys(o).join(',')}) VALUES (${Object.keys(o).map(() => '?').join(',')})`, Object.values(o)) }
  await ins('client', {id: c, name: 'Demo Foundation (synthetic data)'})
  await ins('app_user', {id: au, client_id: c, auth_user_id: uid, display_name: 'Swapneel', status: 'active'})
  await ins('user_role', {id: crypto.randomUUID(), client_id: c, app_user_id: au, role_id: NEW.app_role[0].id})
  for (const a of F.allowed_value) await ins('allowed_value', {id: crypto.randomUUID(), ...a, is_active: 1})
  for (const p of F.time_period) await ins('time_period', {...p, client_id: c})
  for (const s of F.site) await ins('site', {...s, client_id: c, status: 'active'})
  for (const x of F.cohort) await ins('cohort', {...x, client_id: c})
  for (const x of F.program) await ins('program', {...x, client_id: c})
  for (const e of F.enrollment.slice(0, 60)) {
    const p = e.person
    await ins('person', {id: p.id, client_id: c, external_id: p.external_id, gender: p.gender, birth_year: p.birth_year, site_id: p.site_id, status: 'active'})
    await ins('person_pii', {id: p.id, person_id: p.id, client_id: c, full_name: p.person_pii.full_name})
    await ins('enrollment', {id: e.id, client_id: c, person_id: p.id, time_period_id: e.time_period_id, role: 'beneficiary', grade: e.grade, stage: e.stage, status: e.status, enrolled_on: e.enrolled_on, cohort_id: e.cohort_id, consent_given: 1})
  }
  for (const [t, rows] of Object.entries(NEW)) for (const r of rows) if (t !== 'time_period' || r.period_type === 'month') await ins(t, r)
  await db.execute('DELETE FROM ps_crud')
  return (await db.get('SELECT count(*) AS n FROM session')).n
}"""

with sync_playwright() as pw:
    b = pw.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
    def page(w, h, lang='en'):
        ctx = b.new_context(viewport={'width': w, 'height': h})
        ctx.add_init_script(f"localStorage.setItem('sb-mock-auth-token', {json.dumps(json.dumps(SESSION))}); localStorage.setItem('ids.lang', '{lang}')")
        ctx.route('https://mock.supabase.co/**', rest)
        ctx.route('https://us.i.posthog.com/**', lambda r, q: r.fulfill(status=200, json={}))
        ctx.route('https://ps.invalid/**', lambda r, q: r.abort())
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg
    base = f'http://localhost:{port}'
    no_overflow = lambda pg: pg.evaluate('document.documentElement.scrollWidth <= window.innerWidth')

    if mode == 'online':
        # Menu and session list (desktop)
        ctx, pg = page(1280, 900); pg.goto(base + '/sessions'); pg.wait_for_selector('table tbody tr', timeout=15000)
        ok('menu: ten entries plus Admin in the left menu (Case work and Resources each join two modules)', pg.locator('[data-sidebar="sidebar"] nav a').count() == 11)
        ok('menu: current module highlighted', pg.locator('[data-sidebar="sidebar"] nav a[aria-current=page]').inner_text().strip() == 'Sessions & attendance')
        ok('sessions: list shows the class sessions', pg.locator('table tbody tr').count() == 3)
        ok('sessions: attendance column', re.search(r'\d+ of \d+ there', pg.locator('table tbody').inner_text()) is not None)
        pg.screenshot(path='/tmp/mod_sessions_list.png')

        # Collapse the menu to icons; it stays collapsed after a reload
        ok('menu: collapse button is in the menu, not the page header', pg.locator('[data-sidebar="sidebar"]').get_by_role('button', name='Collapse menu').count() == 1 and pg.locator('header').get_by_role('button', name=re.compile('menu')).is_visible() is False)
        pg.get_by_role('button', name='Collapse menu').click(); pg.wait_for_timeout(400)
        ok('menu: collapses to icons', pg.locator('[data-state=collapsed][data-collapsible=icon]').count() == 1 and not pg.locator('[data-sidebar="sidebar"] nav a span', has_text='Assessments').is_visible())
        ok('menu: icons still link', pg.locator('[data-sidebar="sidebar"] nav a svg').first.is_visible())
        pg.screenshot(path='/tmp/mod_collapsed.png')
        pg.reload(); pg.wait_for_selector('table tbody tr'); ok('menu: stays collapsed after reload', pg.locator('[data-state=collapsed][data-collapsible=icon]').count() == 1)
        pg.locator('[data-sidebar="sidebar"]').get_by_role('button', name='Expand menu').click(); pg.wait_for_timeout(300)
        ok('menu: expands again from the menu', pg.locator('[data-state=expanded]').count() >= 1)

        # Class filter is a searchable lookup
        lab(pg, 'Class').click(); pg.wait_for_selector('[cmdk-input]')
        cls_name = [c['name'] for c in F['cohort'] if c['id'] == CLS][0]
        pg.locator('[cmdk-input]').fill(cls_name.split()[0]); ok('lookup: search narrows the list', 0 < pg.locator('[cmdk-item]').count() < len([c for c in F['cohort'] if c['time_period_id'] == CUR]) + 1)
        pg.screenshot(path='/tmp/mod_lookup.png')
        pg.locator('[cmdk-item]', has_text=cls_name).click(); pg.wait_for_timeout(300)
        ok('lookup: choosing filters the list', f'class={CLS}' in pg.url and lab(pg, 'Class').inner_text().strip() == cls_name)

        # Admin: change a round's status; edit a dropdown list
        pg.goto(base + '/admin'); pg.wait_for_selector('text=Modules switched on')
        hdr_tabs = pg.locator('header nav a').all_inner_texts()
        ok('admin: four tabs', hdr_tabs == ['Modules and access', 'Dropdown lists', 'Users and roles', 'Module settings'])
        ok('admin: funder viewers left out of the access grid', pg.locator('main table thead th', has_text='Funder viewer').count() == 0 and pg.locator('text=Funder viewers aren').count() == 1)
        ok('admin: role names readable', pg.locator('main table thead th', has_text='Field staff').count() == 1)
        ok('admin: no section menu on the access tab', pg.locator('nav[aria-label="Settings sections"]').count() == 0)
        pg.get_by_role('link', name='Module settings').click(); pg.wait_for_selector('nav[aria-label="Settings sections"]')
        menu = pg.locator('nav[aria-label="Settings sections"]')
        ok('admin: section menu grouped by module', all(menu.locator('h2', has_text=g).count() == 1 for g in ['Participants', 'Sessions & attendance', 'Assessments', 'Cases & follow-ups', 'Indicators & targets', 'Stock & distribution', 'Grants & spending', 'Jobs & placements', 'Visits & meetings', 'Feedback & complaints']))
        ok('admin: module headings are not links', menu.locator('h2 a').count() == 0 and menu.locator('h2 svg').count() == 10)
        ok('admin: settings tab stays current on any section', pg.locator('header nav a[aria-current=page]').inner_text() == 'Module settings')
        pg.goto(base + '/admin'); pg.wait_for_selector('text=Modules switched on')
        # modules on/off and the access grid
        ok('admin: Participants can\'t be switched off', pg.get_by_label('Participants', exact=True).is_disabled())
        pg.get_by_label('Grants & spending', exact=True).uncheck(); writes.clear(); bodies.clear()
        pg.get_by_role('button', name='Save setting').click(); pg.wait_for_selector('text=Setting saved.')
        ok('admin: modules setting saved', bodies and bodies[0][1] == 'client_config' and 'finance' not in bodies[0][2]['setting_value'] and 'inventory' in bodies[0][2]['setting_value'])
        ok('admin: admins always keep Admin', pg.get_by_label('Admin, admin').is_disabled())
        pg.get_by_label('Assessments, admin').select_option('read_only'); bodies.clear()
        pg.locator('section[aria-labelledby=acc-h]').get_by_role('button', name='Save changes').click(); pg.wait_for_selector('section[aria-labelledby=acc-h] >> text=Saved 1 changes.')
        ok('admin: access change saved', bodies and bodies[0][2]['access'] == 'read_only')
        pg.screenshot(path='/tmp/mod_admin_access.png', full_page=True)
        # schools: edit, add, uniqueness, archive by status
        pg.goto(base + '/admin/schools'); pg.wait_for_selector('main [data-config-rows] > li'); pg.wait_for_timeout(500)
        n_sites = pg.locator('main [data-config-rows] > li').count(); ok('admin schools: one card per school', n_sites == len(F['site']))
        pg.get_by_role('button', name='Add a school or center').click(); new = pg.locator('main [data-config-rows] > li').last
        new.get_by_label('Name').fill(F['site'][0]['name']); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(300)
        ok('admin schools: duplicate name refused', new.locator('text=Another row already uses this.').count() == 1)
        new.get_by_label('Name').fill('ZP School Lonavala'); new.get_by_label('UDISE code').fill('27250100101')
        first = pg.locator('main [data-config-rows] > li').first; first.get_by_label('Status').select_option('inactive')
        writes.clear(); bodies.clear(); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Saved 2 changes.')
        sb = {b_[0]: (b_[2][0] if isinstance(b_[2], list) else b_[2]) for b_ in bodies if b_[1] == 'site'}
        ok('admin schools: retired by status, new one added with defaults', sb.get('PATCH', {}).get('status') == 'inactive' and sb.get('POST', {}).get('name') == 'ZP School Lonavala' and sb['POST']['site_type'] == 'school' and sb['POST']['client_id'] == C_ID)
        pg.screenshot(path='/tmp/mod_admin_schools.png', full_page=True)
        # settings with a number
        pg.goto(base + '/admin/session-settings'); pg.wait_for_selector('text=Default session length')
        pg.get_by_role('textbox', name=re.compile('Default session length')).fill('600'); pg.get_by_role('button', name='Save setting').click(); pg.wait_for_timeout(300)
        ok('admin setting: range checked', pg.locator('text=above the highest allowed value').count() == 1)
        pg.get_by_role('textbox', name=re.compile('Default session length')).fill('60'); bodies.clear(); pg.get_by_role('button', name='Save setting').click(); pg.wait_for_selector('text=Setting saved.')
        sv = bodies[0][2][0] if isinstance(bodies[0][2], list) else bodies[0][2]; ok('admin setting: saved as a number', sv['setting_value'] == 60 and sv['setting_key'] == 'sessions.default_minutes')
        # tool level cut-offs (nested in attributes, shown as %)
        pg.goto(base + '/admin/tools'); pg.wait_for_selector('main [data-config-rows] > li')
        cut = pg.locator('main [data-config-rows] > li').first.get_by_label('Developing from (%)')
        ok('admin tools: cut-off shown as a percentage', cut.input_value() == '40')
        cut.fill('45'); bodies.clear(); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Saved 1 changes.')
        ok('admin tools: cut-off saved as a share, other attributes kept', bodies[0][2]['attributes']['levels'] == {'developing': 0.45, 'proficient': 0.75})
        # questions: pick a tool, add one
        pg.goto(base + '/admin/questions'); pg.wait_for_selector('main [data-config-rows] > li')
        ok('admin questions: listed in order', pg.locator('main [data-config-rows] > li h3').first.inner_text().startswith('R1'))
        pg.get_by_role('button', name='Add a question').click(); nq = pg.locator('main [data-config-rows] > li').last
        nq.get_by_label('Code').fill('M3'); nq.get_by_label('English').fill('Subtraction'); bodies.clear(); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Saved 1 changes.')
        qb = bodies[0][2][0] if isinstance(bodies[0][2], list) else bodies[0][2]; ok('admin questions: new question belongs to the chosen tool', qb['assessment_tool_id'] == TOOL and qb['max_score'] == 4)
        # targets: blank school means every school; dates come from the financial year
        pg.goto(base + '/admin/targets'); pg.wait_for_selector('text=Targets')
        pg.get_by_role('button', name='Add a target').click(); nt = pg.locator('main [data-config-rows] > li').last
        nt.get_by_role('combobox', name=re.compile('^Indicator')).click(); pg.locator('[cmdk-item]').first.click()
        nt.get_by_role('combobox', name=re.compile('^Financial year')).click(); pg.locator('[cmdk-item]').first.click()
        nt.get_by_label('Monthly target').fill('90'); bodies.clear(); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Saved 1 changes.')
        tb = bodies[0][2]; tb = tb[0] if isinstance(tb, list) else tb
        ok('admin targets: every school, with the year\'s dates', tb['applies_to_all'] is True and tb['site_id'] is None and tb['period_start'] is not None)
        # add a round
        pg.goto(base + '/admin/rounds'); pg.wait_for_selector('text=Midline 2026-27')
        pg.get_by_role('button', name='Add a round').click(); pg.get_by_label('Kind of round').select_option('endline')
        ok('admin rounds: name suggested from kind and year', 'Endline' in pg.get_by_label('Name staff see').input_value())
        ok('admin rounds: warns about a duplicate', pg.locator('text=There is already a round like this').count() == 1)
        nr = pg.locator('section[aria-labelledby=new-round-h]')
        nr.get_by_label('Opens').fill(d(90)); nr.get_by_label('Closes').fill(d(80)); pg.get_by_role('button', name='Add this round').click(); pg.wait_for_timeout(300)
        ok('admin rounds: dates checked', pg.locator('section[aria-labelledby=new-round-h] >> text=closing date must be on or after').count() == 1)
        nr.get_by_label('Closes').fill(d(100)); bodies.clear(); pg.get_by_role('button', name='Add this round').click(); pg.wait_for_selector('text=Added ')
        rb = bodies[0][2][0] if isinstance(bodies[0][2], list) else bodies[0][2]; ok('admin rounds: new round saved as planned', rb['status'] == 'planned' and rb['round_type'] == 'endline' and rb['assessment_tool_id'] == TOOL)
        pg.goto(base + '/admin/rounds'); pg.wait_for_selector('text=Midline 2026-27')
        card = pg.locator('div.rounded-lg', has_text='Midline 2026-27').last
        card.get_by_label('Status').select_option('closed'); writes.clear(); bodies.clear()
        card.get_by_role('button', name='Save round').click(); pg.wait_for_selector('text=Saved Midline 2026-27.')
        ok('admin: round status saved', bodies and bodies[0][:2] == ('PATCH', 'assessment_round') and bodies[0][2]['status'] == 'closed')
        card.get_by_label('Closes').fill('2026-01-01'); card.get_by_role('button', name='Save round').click(); pg.wait_for_timeout(300)
        ok('admin: window order checked', card.locator('text=closing date must be on or after').count() == 1)
        pg.screenshot(path='/tmp/mod_admin_rounds.png', full_page=True)
        pg.goto(base + '/admin/lists?list=session_mode'); pg.wait_for_selector('main code')
        ok('admin: list values shown with codes', pg.locator('main code').count() == len([a for a in F['allowed_value'] if a['list_name'] == 'session_mode']))
        ok('admin: translations to review flagged', pg.locator('text=Translation to review').count() >= 1)
        first = pg.locator('main [data-config-rows] > li').first
        first.get_by_label('English').fill('Face to face'); first.get_by_label('Translations checked').check()
        pg.get_by_role('button', name='Add a choice').click()
        newli = pg.locator('main [data-config-rows] > li').last; newli.get_by_label('English').fill('Home visit'); newli.get_by_label('हिन्दी').fill('घर पर')
        ok('admin: code made from English', newli.locator('text=Code: home_visit').count() == 1)
        pg.screenshot(path='/tmp/mod_admin_lists.png', full_page=True)
        writes.clear(); bodies.clear(); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Saved 2 changes.')
        rows = [r for x in bodies if x[1] == 'allowed_value' for r in (x[2] if isinstance(x[2], list) else [x[2]])]
        ov = [r for r in rows if r['value'] == 'in_person']; nw = [r for r in rows if r['value'] == 'home_visit']
        ok('admin: editing a default saves a client copy', ov and ov[0]['client_id'] == C_ID and ov[0]['label_en'] == 'Face to face' and ov[0]['attributes']['translation_review'] is False)
        ok('admin: new choice saved for the client', nw and nw[0]['client_id'] == C_ID and nw[0]['label_hi'] == 'घर पर')
        pg.get_by_role('button', name='Add a choice').click(); pg.locator('main [data-config-rows] > li').last.get_by_label('English').fill('Online')
        pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(300)
        ok('admin: duplicate code refused', pg.locator('text=already has a choice with this code').count() == 1)

        # A client's own copy of a choice replaces the default in dropdowns; a hidden one disappears
        F['allowed_value'] += [{'id': u(), 'client_id': C_ID, 'list_name': 'session_mode', 'value': 'in_person', 'label_en': 'Face to face', 'label_hi': None, 'label_ta': None, 'label_as': None, 'sort_order': 1, 'is_active': True, 'attributes': {}},
                               {'id': u(), 'client_id': C_ID, 'list_name': 'session_mode', 'value': 'online', 'label_en': 'Online', 'label_hi': None, 'label_ta': None, 'label_as': None, 'sort_order': 2, 'is_active': False, 'attributes': {}}]
        pg.goto(base + f'/sessions/new?class={CLS}'); pg.wait_for_selector('#roster-h')
        modes = pg.get_by_label('How it was held').locator('option').all_inner_texts()
        ok('lists: client copy replaces the default', 'Face to face' in modes and 'In person' not in modes)
        ok('lists: hidden choice left out', 'Online' not in modes)
        F['allowed_value'] = F['allowed_value'][:-2]

        # Log a new session: everyone starts present, mark one absent, save
        pg.goto(base + f'/sessions/new?class={CLS}'); pg.wait_for_selector('#roster-h', timeout=15000)
        per_page = min(len(all_kids), 50)
        pg.wait_for_function(f"document.querySelectorAll('section[aria-labelledby=roster-h] ul > li').length >= {per_page}", timeout=10000)
        n_page = pg.locator('section[aria-labelledby=roster-h] ul > li').count()
        pager_text = pg.locator('section[aria-labelledby=roster-h] nav p').all_inner_texts()
        n_roster = int(pager_text[0].split(' of ')[1]) if pager_text else n_page
        ok('new session: roster lists the class (first page)', n_page == min(n_roster, 50) and n_roster >= len(kids))
        if n_roster > 50:
            ok('attendance: long class is paged, 50 at a time', pager_text[0] == f'Showing 1–50 of {n_roster}')
        ok('new session: everyone starts present', pg.locator('section[aria-labelledby=roster-h] input[value=present]:checked').count() == n_page)
        tally = lambda: pg.locator('section[aria-labelledby=roster-h] > p[aria-live]').inner_text()
        pg.get_by_role('button', name='Mark everyone absent').click()
        ok('attendance: mark everyone absent', f'{n_roster} Absent' in tally() and pg.locator('section[aria-labelledby=roster-h] input[value=absent]:checked').count() == n_page)
        pg.get_by_role('button', name='Clear', exact=True).click()
        ok('attendance: clear removes every mark', f'{n_roster} not marked' in tally() or 'not marked' in tally())
        pg.get_by_role('button', name='Mark everyone present').click()
        pg.get_by_label('Topic').fill('Phonics revision')
        pg.locator('section[aria-labelledby=roster-h] ul > li').first.get_by_text('Absent', exact=True).click()
        ok('new session: tally updates', '1 Absent' in tally())
        li0 = pg.locator('section[aria-labelledby=roster-h] ul > li')
        ok('attendance: absent shown in red, present in green', 'fbe0dd' in li0.first.locator('label', has_text='Absent').get_attribute('class') and 'd9f0e3' in li0.nth(1).locator('label', has_text='Present').get_attribute('class'))
        # Leaving with unsaved marks asks first
        pg.locator('[data-sidebar="sidebar"] nav a', has_text='Participants').click(); pg.wait_for_selector('text=Leave without saving?', timeout=5000)
        ok('unsaved: leaving asks first', pg.get_by_role('dialog').count() == 1)
        pg.get_by_role('button', name='Keep editing').click(); pg.wait_for_timeout(300)
        ok('unsaved: keep editing stays put with marks kept', '/sessions/new' in pg.url and '1 Absent' in tally())
        ok('unsaved: draft kept on the device', pg.evaluate("!!localStorage.getItem('ids.draft.session.new')"))
        pg.screenshot(path='/tmp/mod_session_new.png', full_page=True)
        writes.clear(); bodies.clear()
        pg.get_by_role('button', name='Save session').click(); pg.wait_for_url(re.compile(r'/sessions\?saved=1'), timeout=10000)
        att = [x for x in bodies if x[1] == 'attendance']
        ok('new session: saved session then attendance', [w[1] for w in writes][:2] == ['session', 'attendance'])
        ok('new session: one attendance row per student, in one request', len(att) == 1 and len(att[0][2]) == n_roster)
        ok('new session: absent mark saved', sum(1 for r in att[0][2] if r['status'] == 'absent') == 1)
        sess = [x for x in bodies if x[1] == 'session'][0][2]
        sess = sess[0] if isinstance(sess, list) else sess
        ok('new session: headcount = everyone but the absentee', sess['headcount'] == n_roster - 1 and sess['held_on'] == today.isoformat())
        pg.wait_for_selector('text=Session saved.', timeout=8000); ok('new session: saved notice', pg.locator('text=Session saved.').count() == 1)

        # Validation
        pg.goto(base + f'/sessions/new?class={CLS}'); pg.wait_for_selector('#roster-h')
        pg.get_by_label('Date held').fill(d(3)); pg.get_by_role('button', name='Save session').click(); pg.wait_for_timeout(300)
        ok('validation: held session can’t be in the future', pg.locator('text=can’t be in the future').count() == 1)
        ok('validation: topic required when held', pg.locator('text=Enter what the session covered.').count() == 1)
        lab(pg, 'Status').select_option('cancelled'); pg.get_by_role('button', name='Save session').click(); pg.wait_for_timeout(300)
        ok('validation: cancelled needs a reason', pg.locator('text=Say why it didn’t happen as planned.').count() == 1)
        ok('validation: no roster for a cancelled session', pg.locator('#roster-h').count() == 0)

        # Edit an existing held session: marks load, one change updates one row
        pg.goto(base + f'/sessions/{S1}'); pg.wait_for_selector('#roster-h')
        absent_li = pg.locator(f'section[aria-labelledby=roster-h] input[name="m-{ABSENT_KID}"][value=absent]')
        ok('edit session: saved marks shown', absent_li.is_checked())
        ok('edit session: class locked', lab(pg, 'Class').is_disabled())
        ok('read mode: a saved session opens for reading', pg.locator('button[data-edit]').count() == 1 and pg.get_by_role('button', name='Save session').count() == 0 and pg.locator('form[data-readmode]').count() == 1)
        pg.set_viewport_size({'width': 360, 'height': 780}); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/mod_read_session_360.png', full_page=True)
        ok('read mode: no sideways scroll on a phone', pg.evaluate('document.documentElement.scrollWidth') <= 361)
        pg.set_viewport_size({'width': 1280, 'height': 900}); pg.wait_for_timeout(200)
        pg.locator('button[data-edit]').click(); pg.wait_for_timeout(200)
        ok('read mode: Edit shows the form with Save', pg.get_by_role('button', name='Save session').count() == 1 and pg.locator('form[data-readmode]').count() == 0)
        pg.locator(f'input[name="m-{ABSENT_KID}"][value=late]').locator('xpath=..').click()
        writes.clear(); bodies.clear(); pg.get_by_role('button', name='Save session').click(); pg.wait_for_url(re.compile(r'/sessions\?'), timeout=10000)
        ok('edit session: updates session and only the changed mark', sorted(writes) == [('PATCH', 'attendance'), ('PATCH', 'session')])
        ctx.close()

        # Assessments: rounds, class list, entry, save and next
        ctx, pg = page(1280, 900); pg.goto(base + '/assessments'); pg.wait_for_selector('main ul li a', timeout=15000)
        ok('rounds: three rounds', pg.locator('main ul li a').count() == 3)
        ok('rounds: baseline progress shown', re.search(r'\d+ / \d+ \(\d+%\)', pg.locator('main ul li').first.inner_text()) is not None)
        pg.screenshot(path='/tmp/mod_rounds.png')
        pg.goto(base + f'/assessments/{MID}?class={CLS}'); pg.wait_for_selector('main ul li a')
        ok('round: lists the class', pg.locator('main ul li a').count() >= len(kids))
        ok('round: baseline score beside each name', pg.locator('text=Baseline 8/16').count() >= 1)
        pg.screenshot(path='/tmp/mod_round_class.png')
        pg.locator('main ul li a').first.click(); pg.wait_for_selector('text=Total 0 / 16')
        for i, q in enumerate(Q):
            pg.locator(f'input[name="q-{q["id"]}"][value="{[4, 3, 3, 2][i]}"]').locator('xpath=..').click()
        ok('entry: running total and level', pg.locator('text=Total 12 / 16').count() == 1 and pg.locator('[aria-live] >> text=Proficient').count() == 1)
        ok('entry: change since baseline', pg.locator('text=+4 since baseline').count() == 1)
        pg.screenshot(path='/tmp/mod_entry.png', full_page=True)
        first_url = pg.url; writes.clear(); bodies.clear()
        pg.get_by_role('button', name='Save and next student').click(); pg.wait_for_function(f'location.href !== {json.dumps(first_url)}', timeout=10000)
        a = [x for x in bodies if x[1] == 'assessment'][0][2]; a = a[0] if isinstance(a, list) else a
        r = [x for x in bodies if x[1] == 'assessment_response'][0][2]
        ok('entry: assessment saved as completed with level', a['score'] == 12 and a['max_score'] == 16 and a['level'] == 'proficient' and a['completion_status'] == 'completed')
        ok('entry: links to the baseline', a['baseline_assessment_id'] is not None)
        ok('entry: four answers in one request', len(r) == 4)
        pg.wait_for_selector('text=Saved scores for', timeout=8000)
        ok('entry: moved to next student with a saved notice', 'prev=' in pg.url and pg.locator('text=Saved scores for').count() == 1)
        # partly scored: in progress, no level
        pg.locator(f'input[name="q-{Q[0]["id"]}"][value="2"]').locator('xpath=..').click()
        ok('entry: unscored questions noted', pg.locator('text=3 of 4 questions not scored yet').count() == 1)
        ok('partial: buttons say partial entry', pg.get_by_role('button', name='Save partial entry and next').count() == 1 and pg.get_by_role('button', name='Save partial entry', exact=True).count() == 1)
        bodies.clear(); pg.get_by_role('button', name='Save partial entry', exact=True).click(); pg.wait_for_url(re.compile(r'saved='), timeout=10000)
        a = [x for x in bodies if x[1] == 'assessment'][0][2]; a = a[0] if isinstance(a, list) else a
        ok('entry: partial save is In progress with no level', a['completion_status'] == 'in_progress' and a['level'] is None)
        NEW['assessment'].append({**a, 'client_id': C_ID}); pg.reload(); pg.wait_for_selector('main ul li a')
        ok('partial: list tags the partial entry', pg.locator('main ul li', has_text='Partial entry').count() == 1 and pg.locator('text=1 partial entries').count() == 1)
        NEW['assessment'].pop()
        # closed round is view-only
        pg.goto(base + f'/assessments/{BASE}/{kids[0]}?class={CLS}'); pg.wait_for_selector('fieldset')
        pg.wait_for_timeout(500)
        ok('closed round: read only', pg.locator('fieldset').first.get_attribute('disabled') is not None and pg.get_by_role('button', name='Save').count() == 0)
        ctx.close()

        # Phone: drawer menu, roster fits 360 px
        ctx, pg = page(360, 780); pg.goto(base + f'/sessions/new?class={CLS}'); pg.wait_for_selector('#roster-h', timeout=15000)
        ok('phone: no sideways scrolling on the roster', no_overflow(pg))
        ok('phone: left menu hidden', pg.locator('[data-sidebar="sidebar"]').count() == 0)
        pg.screenshot(path='/tmp/mod_roster_phone.png')
        pg.get_by_role('button', name='Open menu').click(); pg.wait_for_selector('[data-mobile=true] nav a')
        ok('phone: drawer lists modules', pg.locator('[data-mobile=true] nav a').count() == 11)
        pg.screenshot(path='/tmp/mod_drawer_phone.png')
        pg.locator('[data-mobile=true] nav a', has_text='Assessments').click(); pg.wait_for_url(re.compile('/assessments$'))
        pg.wait_for_selector('main ul li a'); pg.wait_for_timeout(500); ok('phone: drawer closes after choosing', pg.locator('[data-mobile=true]').count() == 0)
        pg.goto(base + f'/assessments/{MID}/{kids[1]}?class={CLS}'); pg.wait_for_selector('text=Total')
        ok('phone: score buttons fit', no_overflow(pg)); pg.screenshot(path='/tmp/mod_entry_phone.png', full_page=True)
        ctx.close()

        # Cases: list, open a case, log the planned follow-up, close
        ctx, pg = page(1280, 900); pg.goto(base + '/cases'); pg.wait_for_selector('main tbody tr', timeout=15000)
        pass
        ok('cases: table with column headers', pg.locator('main table thead th').all_inner_texts()[:6] == ['Student', 'Concern', 'Next follow-up', 'Case owner', 'Risk level', 'Status'])
        ok('cases: list shows open cases', pg.locator('main tbody tr').count() == 2)
        ok('cases: overdue first and counted', 'overdue' in pg.locator('main tbody tr').first.inner_text() and pg.locator('text=1 overdue follow-ups').count() == 1)
        lab(pg, 'Search').fill('letter sounds'); pg.wait_for_timeout(200)
        ok('cases: search finds by what is written', pg.locator('main tbody tr').count() == 1 and 'Falling behind' in pg.locator('main tbody tr').inner_text())
        lab(pg, 'Search').fill(''); pg.wait_for_timeout(200)
        ok('cases: owner shown', pg.locator('main tbody tr', has_text='Priya Kulkarni').count() == 1)
        pg.get_by_label(re.compile('^Case owner')).click(); pg.locator('[cmdk-item]', has_text='Priya Kulkarni').click(); pg.wait_for_timeout(200)
        ok('cases: filter by owner', pg.locator('main tbody tr').count() == 1)
        pg.get_by_label(re.compile('^Case owner')).click(); pg.locator('[cmdk-item]', has_text='Anyone').click(); pg.wait_for_timeout(200)
        bb = pg.locator('main tbody tr').first.locator('td').nth(2).bounding_box(); pg.mouse.click(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); pg.wait_for_url(re.compile(r'/cases\?open=[0-9a-f-]+$')); pg.get_by_role('dialog').get_by_text('Follow-ups').first.wait_for(timeout=10000)
        ok('cases: clicking a row opens it in a side panel over the list', 'Follow-ups' in pg.get_by_role('dialog').inner_text() and pg.locator('main tbody tr').count() >= 1)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(600)
        ok('cases: Esc closes the panel back to the list', pg.get_by_role('dialog').count() == 0 and 'open=' not in pg.url)
        pg.screenshot(path='/tmp/mod_cases.png')
        pg.goto(base + '/cases/new'); pg.wait_for_selector('form')
        pg.get_by_role('button', name='Open a case').last.click(); pg.wait_for_timeout(300)
        ok('new case: required fields checked', pg.locator('text=Choose the student.').count() == 1 and pg.locator('text=Describe what').count() == 1)
        pg.get_by_role('combobox', name=re.compile('^Student')).click(); pg.wait_for_selector('[cmdk-input]')
        kid3 = [e for e in F['enrollment'] if e['person']['id'] == kids[2]][0]['person']
        pg.locator('[cmdk-input]').fill(kid3['external_id']); ok('new case: student found by ID', pg.locator('[cmdk-item]').count() == 1)
        pg.locator('[cmdk-item]').first.click()
        pg.get_by_label('What is the concern?').select_option('family'); lab(pg, 'Risk level').select_option('medium')
        pg.get_by_label('What’s happening').fill('Father unwell; older sister looks after siblings.')
        pg.screenshot(path='/tmp/mod_case_new.png', full_page=True)
        bodies.clear(); pg.get_by_role('button', name='Open a case').last.click(); pg.wait_for_url(re.compile(r'/cases/[0-9a-f-]+\?saved=1'), timeout=10000)
        cs_ = [b_ for b_ in bodies if b_[1] == 'case'][0][2]; cs_ = cs_[0] if isinstance(cs_, list) else cs_
        ok('new case: owner defaults to me', cs_.get('owner_user_id') == APP_USER['id'])
        fu_ = [b_ for b_ in bodies if b_[1] == 'follow_up']
        ok('new case: saved with summary and first follow-up booked', cs_['person_id'] == kids[2] and cs_['attributes']['summary'].startswith('Father') and len(fu_) == 1)
        pg.wait_for_selector('text=Case opened.'); ok('new case: opens on its page', pg.locator('h1').inner_text().strip() == kid3['person_pii']['full_name'])
        pg.goto(base + f'/cases/{CASE_OVERDUE}'); pg.wait_for_selector('text=Follow-ups')
        ok('read mode: case risk, status and owner show as text until Edit', pg.locator('section[aria-labelledby=sum-h] dl').count() == 1 and pg.get_by_role('button', name='Update', exact=True).count() == 0)
        pg.locator('button[data-edit]').click(); pg.wait_for_timeout(200)
        pg.get_by_label(re.compile('^Case owner')).click(); pg.wait_for_selector('[cmdk-item]')
        ok('case: System account not offered as owner', pg.locator('[cmdk-item]', has_text='System').count() == 0 and pg.locator('[cmdk-item]').count() == 2)
        pg.locator('[cmdk-item]', has_text='Swapneel').click()
        bodies.clear(); pg.get_by_role('button', name='Update', exact=True).click(); pg.wait_for_selector('text=Case updated', timeout=8000)
        ok('case: owner can be changed', any(b_[1] == 'case' and (b_[2][0] if isinstance(b_[2], list) else b_[2]).get('owner_user_id') == APP_USER['id'] for b_ in bodies))
        pg.wait_for_selector('text=days overdue', timeout=8000)
        ok('case: overdue follow-up flagged', pg.locator('text=days overdue').count() == 1)
        pg.get_by_role('button', name='Log this follow-up').click()
        pg.get_by_label(re.compile('^Date')).fill(d(2)); pg.get_by_role('button', name='Save follow-up').click(); pg.wait_for_timeout(300)
        ok('follow-up: future date and missing fields refused', pg.locator('fieldset >> text=The date can’t be in the future.').count() == 1 and pg.locator('text=Choose whether you reached them.').count() == 1)
        pg.get_by_label(re.compile('^Date')).fill(today.isoformat()); pg.get_by_label('Did you reach them?').select_option('reached')
        pg.get_by_label('What happened').fill('Home visit; agreed on a plan.'); pg.get_by_label('Next follow-up due').fill(d(7))
        bodies.clear(); pg.get_by_role('button', name='Save follow-up').click(); pg.wait_for_selector('text=Follow-up saved.')
        kinds = sorted((b_[0], b_[1]) for b_ in bodies)
        ok('follow-up: fills in the planned one, books the next, moves case to in progress', kinds == [('PATCH', 'case'), ('PATCH', 'follow_up'), ('POST', 'follow_up')])
        ok('case: status follows the saved case', 'in progress' in pg.locator('section[aria-labelledby=sum-h] dl').inner_text().lower())
        pg.screenshot(path='/tmp/mod_case_detail.png', full_page=True)
        # Correct a follow-up that was already logged
        pg.get_by_role('button', name=re.compile('^Edit the follow-up of')).first.click()
        ok('past follow-up: opens with what was saved, without the next-date field', pg.get_by_label('What happened').input_value() == 'Home visit; agreed on a plan.' and pg.get_by_label('Did you reach them?').input_value() == 'reached' and pg.get_by_label('Next follow-up due').count() == 0)
        pg.screenshot(path='/tmp/mod_case_edit.png', full_page=True)
        pg.get_by_label('What happened').fill(''); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(300)
        ok('past follow-up: can\'t be saved empty', pg.locator('fieldset [aria-invalid=true]').count() >= 1)
        pg.get_by_label('What happened').fill('Home visit; mother agreed on a plan.')
        bodies.clear(); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Follow-up updated.')
        ok('past follow-up: changes only that entry', [(b_[0], b_[1]) for b_ in bodies] == [('PATCH', 'follow_up')] and bodies[0][2]['outcome'] == 'Home visit; mother agreed on a plan.')
        pg.wait_for_selector('text=mother agreed on a plan')
        pg.set_viewport_size({'width': 360, 'height': 780}); pg.get_by_role('button', name=re.compile('^Edit the follow-up of')).first.click(); pg.wait_for_timeout(300)
        ok('past follow-up phone: no sideways scroll', no_overflow(pg)); pg.screenshot(path='/tmp/mod_case_edit_phone.png', full_page=True)
        pg.get_by_role('button', name='Cancel').first.click(); pg.set_viewport_size({'width': 1280, 'height': 900})
        pg.get_by_role('button', name='Close case').click(); pg.get_by_role('button', name='Close this case').click(); pg.wait_for_timeout(300)
        ok('close: needs how it ended and a note', pg.locator('text=Choose how the case ended.').count() == 1)
        pg.get_by_label('How it ended').select_option('resolved'); pg.get_by_label('Closing note').fill('Attending regularly again.')
        bodies.clear(); pg.get_by_role('button', name='Close this case').click(); pg.wait_for_selector('text=Case closed.')
        ok('close: status closed with reason', bodies and bodies[0][2]['status'] == 'closed' and bodies[0][2]['resolution_type'] == 'resolved')
        ok('close: reopen offered', pg.get_by_role('button', name='Reopen case').count() == 1)

        # Indicators: overview, enter and submit, verify someone else's, can't verify your own, locked when verified
        pg.goto(base + '/indicators'); pg.wait_for_selector('table', timeout=15000)
        ok('indicators: current month shown with school statuses', pg.get_by_role('combobox', name=re.compile('Month')).inner_text().strip() == CUR_M['name'] and pg.locator('main ul li >> text=Submitted').count() >= 1 and pg.locator('main ul li >> text=Draft').count() == 1)
        ok('indicators: values and targets in the table', pg.locator('table >> text=88%').count() == 1 and pg.locator('table >> text=≥ 85%').count() == 1)
        pg.screenshot(path='/tmp/mod_indicators.png', full_page=True)
        pg.goto(base + f'/indicators/enter?month={CUR_M["id"]}&school={SITES[1]}'); pg.wait_for_selector('text=Enter monthly values')
        ok('entry: draft value loaded, last month shown', pg.get_by_label(re.compile('^Attendance rate')).input_value() == '72' and pg.locator('text=Last month 80%').count() == 1)
        pg.get_by_label(re.compile('^Attendance rate')).fill('120'); pg.get_by_role('button', name='Submit for review').click(); pg.wait_for_timeout(300)
        ok('entry: percent over 100 refused', pg.locator('text=can’t be more than 100').count() == 1)
        ok('entry: submit needs every value', pg.locator('text=Enter a value before submitting.').count() == 1)
        pg.get_by_label(re.compile('^Attendance rate')).fill('86'); pg.get_by_label(re.compile('^Children absent')).fill('2.5')
        pg.get_by_role('button', name='Submit for review').click(); pg.wait_for_timeout(300)
        ok('entry: counts must be whole numbers', pg.locator('text=Enter a whole number.').count() == 1)
        pg.get_by_label(re.compile('^Children absent')).fill('4')
        bodies.clear(); pg.get_by_role('button', name='Submit for review').click(); pg.wait_for_selector('text=for review.')
        st_ = sorted((b_[0], (b_[2][0] if isinstance(b_[2], list) else b_[2])['status']) for b_ in bodies if b_[1] == 'indicator_value')
        ok('entry: draft updated and new value added, both submitted', st_ == [('PATCH', 'submitted'), ('POST', 'submitted')])
        ok('entry: own submission waits for someone else', pg.locator('text=Someone else needs to verify them.').count() == 1 and pg.get_by_role('button', name='Verify').count() == 0)
        ok('entry: no empty button bar when there is nothing to do', pg.locator('div.sticky.bottom-0').count() == 0)
        pg.goto(base + f'/indicators/enter?month={CUR_M["id"]}&school={SITES[0]}'); pg.wait_for_selector('text=Enter monthly values')
        ok('review: someone else’s submission can be verified or sent back', pg.get_by_role('button', name='Verify').count() == 1 and pg.get_by_role('button', name='Send back').count() == 1)
        pg.get_by_role('button', name='Send back').click(); pg.wait_for_timeout(300)
        ok('review: sending back needs a note', pg.locator('text=Add a note saying what needs to change').count() == 1)
        bodies.clear(); pg.get_by_role('button', name='Verify').click(); pg.wait_for_selector('text=Verified ')
        ok('review: verified', all((b_[2]['status'] == 'verified') for b_ in bodies if b_[1] == 'indicator_value') and len(bodies) == 2)
        ok('review: verified values locked', pg.locator('text=can no longer be changed').count() == 1 and pg.get_by_label(re.compile('^Attendance rate')).is_disabled())
        pg.screenshot(path='/tmp/mod_indicator_entry.png', full_page=True)
        ctx.close()
        ctx, pg = page(360, 780)
        for path in ['/cases', f'/cases/{CASE_OK}', '/indicators', f'/indicators/enter?month={CUR_M["id"]}&school={SITES[1]}']:
            pg.goto(base + path); pg.wait_for_selector('h1', timeout=15000); pg.wait_for_timeout(400)
            ok(f'phone: {path.split("?")[0][:20]} fits 360 px', no_overflow(pg))
        pg.screenshot(path='/tmp/mod_indicator_phone.png', full_page=True)
        ctx.close()

        # Stock & distribution
        ctx, pg = page(1280, 900); pg.goto(base + '/stock'); pg.wait_for_selector('text=Stock on hand', timeout=15000); pg.wait_for_timeout(500)
        ok('stock: on-hand table lists items', pg.locator('main table').first.get_by_text('Reading workbook').count() >= 1 and pg.locator('main table').first.get_by_text('School bag').count() >= 1)
        ok('stock: low stock flagged', pg.locator('text=Low on stock (').count() == 1)
        ok('stock: history shows changes', pg.locator('text=Stock changes').count() >= 1 and pg.locator('main').get_by_text('Given to', exact=False).count() >= 1)
        pg.screenshot(path='/tmp/mod_stock.png', full_page=True)
        cls_name = [c['name'] for c in F['cohort'] if c['id'] == CLS][0]
        pg.goto(base + '/stock/distribute'); pg.wait_for_selector('h1:has-text("Give to a class")')
        lab(pg, 'Item').click(); pg.locator('[cmdk-item]', has_text='Reading workbook').click()
        lab(pg, 'Class').click(); pg.locator('[cmdk-item]', has_text=cls_name).click(); pg.wait_for_selector('#dist-h')
        rows = pg.locator('section[aria-labelledby=dist-h] ul > li')
        ok('distribute: whole class listed', rows.count() == len(all_kids))
        ok('distribute: student who already got one starts unticked', pg.locator('text=Already got 1').count() == 1 and pg.locator('section[aria-labelledby=dist-h] input[type=checkbox]:checked').count() == len(all_kids) - 1)
        ok('distribute: running total against stock', pg.locator(f'text=Giving {len(all_kids) - 1} books').count() == 1)
        rows.nth(1).get_by_role('textbox').fill('20'); pg.get_by_role('button', name=re.compile('^Save: give')).click(); pg.wait_for_timeout(300)
        ok('distribute: can\'t give more than the school has', pg.locator('[role=alert]', has_text='more than the').count() == 1)
        rows.nth(1).get_by_role('textbox').fill('1'); bodies.clear()
        pg.get_by_role('button', name=re.compile('^Save: give')).click(); pg.wait_for_selector('text=Recorded Reading workbook')
        sm = [r for b_ in bodies if b_[1] == 'stock_movement' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('distribute: one issued row per ticked student', len(sm) == len(all_kids) - 1 and all(r['movement_type'] == 'issued' and r['quantity'] == 1 and r['site_id'] == CLS_SITE for r in sm))
        pg.screenshot(path='/tmp/mod_distribute.png', full_page=True)
        pg.goto(base + '/stock/move'); pg.wait_for_selector('h1:has-text("Record stock change")')
        pg.locator('main fieldset select').first.select_option('dispatched'); pg.get_by_role('button', name='Save stock change').click(); pg.wait_for_timeout(300)
        ok('move: missing fields explained', pg.locator('text=Choose an item.').count() == 1 and pg.locator('text=Choose the school it went to.').count() == 1)
        lab(pg, 'Item').click(); pg.locator('[cmdk-item]', has_text='School bag').click()
        pg.get_by_label('From school').click(); pg.locator('[cmdk-item]', has_text=[x['name'] for x in F['site'] if x['id'] == CLS_SITE][0]).click()
        pg.get_by_label('To school').click(); pg.locator('[cmdk-item]:visible', has_text=[x['name'] for x in F['site'] if x['id'] == OTHER_SITE][0]).last.click()
        pg.get_by_label('How many').fill('50')
        ok('move: shows what the school has', pg.locator('text=The school has 12 pieces now.').count() == 1)
        pg.get_by_role('button', name='Save stock change').click(); pg.wait_for_timeout(300)
        ok('move: can\'t send more than the school has', pg.locator('text=more than the 12').count() == 1)
        pg.get_by_label('How many').fill('4'); bodies.clear(); pg.get_by_role('button', name='Save stock change').click(); pg.wait_for_selector('text=Saved the change for School bag')
        sm = [r for b_ in bodies if b_[1] == 'stock_movement' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('move: transfer writes out and in', sorted((r['movement_type'], r['site_id'] == CLS_SITE) for r in sm) == [('dispatched', True), ('received', False)])
        pg.screenshot(path='/tmp/mod_move.png', full_page=True)

        # Grants & spending
        pg.goto(base + '/grants'); pg.wait_for_selector('text=Foundational literacy 2026-27', timeout=15000)
        main = pg.locator('main').inner_text()
        ok('grants: received and spent (sent-back left out)', '₹5,00,000' in main and '₹1,08,000' in main)
        ok('grants: budget line remaining', '₹2,000' in main)
        ok('grants: pending reviews flagged', pg.locator('text=Waiting for review: 1.').count() == 1)
        pg.screenshot(path='/tmp/mod_grants.png', full_page=True)
        pg.goto(base + '/grants/new'); pg.wait_for_selector('h1:has-text("Record money in or out")')
        pg.get_by_label(re.compile('^Grant:')).click(); pg.locator('[cmdk-item]', has_text='Foundational literacy').click()
        pg.get_by_label('Budget line').click(); pg.locator('[cmdk-item]', has_text='Travel').click()
        pg.get_by_label('Amount (₹)').fill('5000'); pg.get_by_label('Date').fill('2026-03-15')
        ok('money: amount shown in words below the field', pg.locator('[data-amount-words]', has_text='Five Thousand').count() == 1)
        ok('txn: over-budget warning', pg.locator('text=more than the ₹2,000 left').count() == 1)
        pg.get_by_role('button', name='Submit for review').click(); pg.wait_for_timeout(300)
        ok('txn: date must be in the grant', pg.locator('text=within the grant').count() == 1)
        ok('txn: needs a description and an over-budget reason', pg.locator('text=Say what the money was for.').count() == 1 and pg.locator('text=Give a reason').count() == 1)
        pg.get_by_label('Date').fill('2026-12-20'); pg.get_by_label('What it was for').fill('Field visits, December')
        pg.get_by_label('Why go over budget?').fill('Term-end assessments')
        bodies.clear(); pg.get_by_role('button', name='Submit for review').click(); pg.wait_for_selector('text=Submitted ₹5,000 for review.')
        ft = [b_[2] for b_ in bodies if b_[1] == 'finance_transaction']; ft = ft[0][0] if ft and isinstance(ft[0], list) else (ft[0] if ft else {})
        ok('txn: saved as submitted with reason and financial year', ft.get('status') == 'submitted' and ft.get('financial_year') == '2026-27' and ft.get('attributes', {}).get('over_budget_reason') == 'Term-end assessments' and ft.get('budget_line_id') == L_TRV)
        pg.screenshot(path='/tmp/mod_txn.png', full_page=True)
        pg.goto(base + '/grants/transactions'); pg.wait_for_selector('main table', timeout=15000)
        ok('txns: own entry waits for someone else', pg.locator('text=Waiting for someone else to review').count() == 1)
        pg.get_by_role('button', name='Review').click(); pg.get_by_role('button', name='Send back').click(); pg.wait_for_timeout(200)
        ok('txns: sending back needs a note', pg.locator('text=Add a note saying what needs to change').count() == 1)
        bodies.clear(); pg.get_by_role('button', name='Mark checked').click(); pg.wait_for_selector('text=Marked as checked.')
        ok('txns: reviewed by someone else', any(b_[0] == 'PATCH' and b_[1] == 'finance_transaction' and (b_[2][0] if isinstance(b_[2], list) else b_[2])['status'] == 'verified' for b_ in bodies))
        lab(pg, 'Search').fill('workbooks'); pg.wait_for_timeout(200)
        ok('txns: search narrows the list', pg.locator('main table tbody tr').count() == 1)
        pg.screenshot(path='/tmp/mod_txns.png', full_page=True)
        pg.goto(base + '/admin/items'); pg.wait_for_selector('[data-config-rows]', timeout=15000)
        ok('admin: stock items editable', pg.locator('[data-config-rows] > li').count() == 2)
        pg.goto(base + '/admin/budget-lines'); pg.wait_for_selector('[data-config-rows]')
        ok('admin: budget lines editable', pg.locator('[data-config-rows] > li').count() == 2)
        ctx.close()
        ctx, pg = page(360, 780)
        for path in ['/stock', '/stock/distribute', '/stock/move', '/grants', '/grants/new', '/grants/transactions']:
            pg.goto(base + path); pg.wait_for_selector('h1', timeout=15000); pg.wait_for_timeout(500)
            ok(f'phone: {path} fits 360 px', no_overflow(pg))
            if not no_overflow(pg): print('WIDE', path, pg.evaluate("[...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 5).map(e => e.tagName + '.' + e.className.toString().slice(0, 60) + ' ' + Math.round(e.getBoundingClientRect().right))"))
        pg.screenshot(path='/tmp/mod_grants_phone.png', full_page=True); ctx.close()

        # A funder viewer sees no module, only a note that funder reports are coming
        APP_USER['user_role'] = [{'role': {'name': 'funder_viewer'}}]
        ctx, pg = page(1280, 900); pg.goto(base + '/'); pg.wait_for_selector('text=Funder reports are on their way', timeout=15000)
        ok('funder viewer: no modules in the menu', pg.locator('[data-sidebar="sidebar"] nav a').count() == 0)
        ok('funder viewer: no participant data shown', pg.locator('main table').count() == 0)
        ctx.close(); APP_USER['user_role'] = [{'role': {'name': 'admin'}}]

        # Hindi
        ctx, pg = page(390, 844, 'hi'); pg.goto(base + f'/sessions/new?class={CLS}'); pg.wait_for_selector('#roster-h')
        ok('hi: attendance marks translated', pg.locator('section[aria-labelledby=roster-h] label', has_text='उपस्थित').count() >= len(kids))
        ok('hi: header shows module name', 'सत्र और उपस्थिति' in pg.locator('header').inner_text())
        pg.screenshot(path='/tmp/mod_roster_hi.png'); ctx.close()

        # Role without Assessments
        FLAGS['education'] = 'hidden'
        ctx, pg = page(1280, 900); pg.goto(base + '/assessments'); pg.wait_for_selector('[data-sidebar="sidebar"] nav a', timeout=15000); pg.wait_for_timeout(500)
        ok('access: hidden module left out of the menu', pg.locator('[data-sidebar="sidebar"] nav a').count() == 10)
        ok('access: hidden module page explains', pg.locator('text=Your role doesn’t include this module').count() == 1)
        FLAGS['education'] = 'read_only'
        pg.goto(base + f'/assessments/{MID}/{kids[0]}?class={CLS}'); pg.wait_for_selector('fieldset')
        pg.wait_for_timeout(500)
        ok('access: read-only role can view, not save', pg.locator('fieldset').first.get_attribute('disabled') is not None and pg.get_by_role('button', name='Save').count() == 0)
        FLAGS['education'] = 'editable'; ctx.close()

        # More than 1,000 people ahead of the staff: every page of a long table must load (Supabase stops at 1,000 rows a request)
        keep = NEW['person'], NEW['person_pii']
        NEW['person'] = [std({'id': u(), 'gender': 'female', 'status': 'active', 'site_id': CLS_SITE, 'attributes': {}, 'external_id': None}) for _ in range(2300)] + NEW['person']
        NEW['person_pii'] = [std({'id': p_['id'], 'person_id': p_['id'], 'full_name': 'Synthetic', 'phone': None, 'email': None}) for p_ in NEW['person'][:2300]] + NEW['person_pii']
        ctx, pg = page(1280, 900); pg.goto(base + '/staff'); pg.wait_for_selector('h1', timeout=15000); pg.wait_for_timeout(800)
        ok('staff: shown when the client has more than 1,000 people', pg.locator('main table tbody tr').count() == 2 and pg.locator('text=Anita Pawar').count() >= 1)
        ctx.set_offline(True); pg.wait_for_timeout(300)
        ok('no offline mode: says so when the connection drops', pg.locator('[role=status]', has_text='Offline mode is off on this site').count() == 1)
        ctx.close(); NEW['person'], NEW['person_pii'] = keep

        # Staff & assignments
        ctx, pg = page(1280, 900); pg.goto(base + '/staff'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('staff: list shows staff members', pg.locator('main table tbody tr').count() == 2)
        ok('staff: current work shown', 'Teacher' in pg.locator('main table tbody').inner_text())
        ok('staff: classes without a teacher flagged', pg.locator('text=have no teacher this year').count() == 1)
        ok('staff: menu tab current', pg.locator('header nav a[aria-current=page]').inner_text().strip() == 'Staff')
        pg.screenshot(path='/tmp/mod_staff_list.png', full_page=True)
        pg.goto(base + '/staff/new'); pg.wait_for_selector('h1')
        pg.get_by_label('Mobile number').fill('12345'); pg.get_by_role('button', name='Save staff member').click(); pg.wait_for_timeout(300)
        ok('staff new: name and phone checked', pg.locator('text=Enter their name.').count() >= 1 and pg.locator('text=Enter a 10-digit mobile number').count() >= 1)
        lab(pg, 'Full name').fill('Anita Pawar'); pg.wait_for_timeout(300)
        ok('staff new: warns about a possible duplicate', pg.locator('text=is already on staff').count() == 1)
        lab(pg, 'Full name').fill('Kavita Shinde'); pg.get_by_label('Mobile number').fill('9822003333'); bodies.clear()
        pg.get_by_role('button', name='Save staff member').click(); pg.wait_for_url(re.compile(r'/staff/[0-9a-f-]+\?saved=1'), timeout=10000)
        tabs_ = Counter(b_[1] for b_ in bodies)
        ok('staff new: person, personal details and staff enrollment saved', tabs_['person'] >= 1 and tabs_['person_pii'] >= 1 and tabs_['enrollment'] >= 1)
        enr_ = [r for b_ in bodies if b_[1] == 'enrollment' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('staff new: enrollment role is staff', enr_ and enr_[0]['role'] == 'staff')
        pg.wait_for_selector('text=Kavita Shinde', timeout=10000)
        pg.get_by_role('button', name='Add an assignment').click()
        pg.get_by_role('button', name='Save assignment').click(); pg.wait_for_timeout(300)
        ok('staff assignment: school required (role defaults to teacher)', pg.locator('[aria-invalid=true]').count() == 1 and pg.get_by_label(re.compile(r'^Role')).first.input_value() == 'teacher')
        pg.get_by_label(re.compile(r'^Role')).first.select_option('teacher')
        pg.get_by_role('combobox', name=re.compile('^School or center')).click(); pg.locator('[cmdk-item]', has_text=[x['name'] for x in F['site'] if x['id'] == CLS_SITE][0]).click()
        lab(pg, 'Class').click(); pg.locator('[cmdk-item]', has_text=[c['name'] for c in F['cohort'] if c['id'] == CLS][0]).click()
        bodies.clear(); pg.get_by_role('button', name='Save assignment').click(); pg.wait_for_selector('text=Assignment saved.')
        ab = [r for b_ in bodies if b_[1] == 'assignment' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('staff assignment: saved for the class and year', ab and ab[0]['cohort_id'] == CLS and ab[0]['assignment_role'] == 'teacher' and ab[0]['end_date'] is None)
        pg.get_by_role('button', name='End this').first.click(); bodies.clear(); pg.get_by_role('button', name='End assignment').click(); pg.wait_for_timeout(800)
        eb = [r for b_ in bodies if b_[1] == 'assignment' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('staff assignment: ended with a date, not deleted', eb and eb[0].get('end_date') == today.isoformat() and not any(w[0] == 'DELETE' for w in writes))
        pg.screenshot(path='/tmp/mod_staff_detail.png', full_page=True)
        ctx.close()

        # Users and roles (Admin)
        ctx, pg = page(1280, 900); pg.goto(base + '/admin/users'); pg.wait_for_selector('text=Everyone who can sign in', timeout=15000)
        ok('users: tab current', pg.locator('header nav a[aria-current=page]').inner_text().strip() == 'Users and roles')
        ok('users: own row locked', pg.get_by_label('Role, Swapneel').is_disabled())
        ok('users: system account hidden', pg.locator('main', has_text='System').locator('text=System').count() == 0)
        pg.get_by_label('Status, Priya Kulkarni').select_option('suspended'); bodies.clear()
        pg.get_by_role('button', name=re.compile(r'^Save changes')).click(); pg.wait_for_selector('text=Saved changes for 1 users')
        ub = [r for b_ in bodies if b_[1] == 'app_user' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('users: suspended by status', ub and ub[0].get('status') == 'suspended')
        pg.get_by_role('button', name='Add a user').click(); pg.get_by_label('Name staff see').fill('Meena Sawant'); pg.get_by_label('Google sign-in email').fill('priya')
        pg.get_by_role('button', name='Save user').click(); pg.wait_for_timeout(300)
        ok('users: email checked; role defaults to field staff', pg.locator('text=Enter an email address like').count() == 1 and pg.get_by_label(re.compile(r'^Role')).first.locator('option:checked').inner_text() == 'Field staff')
        pg.get_by_label('Google sign-in email').fill('meena@example.org'); pg.get_by_label(re.compile(r'^Role')).first.select_option(label='Field staff')
        bodies.clear(); pg.get_by_role('button', name='Save user').click(); pg.wait_for_selector('text=can now sign in with meena@example.org')
        tabs_ = Counter(b_[1] for b_ in bodies)
        ok('users: account and role saved', tabs_['app_user'] == 1 and tabs_['user_role'] == 1)
        pg.screenshot(path='/tmp/mod_users.png', full_page=True)
        pg.goto(base + '/admin/employers'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('admin employers: only employers listed, as a table', pg.locator('main table tbody tr').count() == 1 and 'Deccan Logistics' in pg.locator('main table').inner_text())
        pg.goto(base + '/admin/retention'); pg.wait_for_selector('text=Retention checks', timeout=15000)
        ok('admin retention: months shown as choices', pg.get_by_label('12 months').count() == 1)
        ctx.close()

        # Jobs & placements
        ctx, pg = page(1280, 900); pg.goto(base + '/jobs'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('jobs: open opening listed with places filled', 'Warehouse assistant' in pg.locator('main table').inner_text() and '1 of 3' in pg.locator('main table').inner_text())
        ok('jobs: closing soon counted', pg.locator('text=close this week').count() == 1)
        pg.screenshot(path='/tmp/mod_jobs.png', full_page=True)
        pg.goto(base + '/jobs/new'); pg.wait_for_selector('h1')
        pg.get_by_label('Pay a month, from (₹)').fill('15000'); pg.get_by_label('Pay a month, up to (₹)').fill('12000')
        ok('money: pay range in words', pg.locator('[data-amount-words]', has_text='Fifteen Thousand').count() == 1 and pg.locator('[data-amount-words]', has_text='Twelve Thousand').count() == 1)
        pg.get_by_role('button', name='Save job opening').click(); pg.wait_for_timeout(300)
        ok('job new: title, employer and pay range checked', pg.locator('text=Enter the job title.').count() == 1 and pg.locator('text=Choose the employer.').count() == 1 and pg.locator('text=can’t be below the bottom').count() == 1)
        pg.goto(base + f'/jobs/{JOB}'); pg.wait_for_selector('h1:has-text("Warehouse assistant")', timeout=15000)
        ok('job: candidates listed', pg.locator('main li', has_text='Interviewed').count() >= 1)
        cand = pg.locator('main li', has=pg.get_by_role('button', name='Move')).filter(has_text='Interviewed').first
        cand.get_by_role('button', name='Move').click(); pg.get_by_label('New stage').select_option('joined'); pg.get_by_label('Starting pay a month (₹)').fill('13000')
        ok('job move: says when checks will be booked', pg.locator('text=months after this date').count() == 1)
        bodies.clear(); pg.get_by_role('button', name='Save', exact=True).click(); pg.wait_for_selector('text=moved to Joined')
        pb = [r for b_ in bodies if b_[1] == 'placement' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        fb = [r for b_ in bodies if b_[1] == 'follow_up' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('job move: stage, date and pay saved', pb and pb[0]['stage'] == 'joined' and pb[0]['joined_on'] == today.isoformat() and pb[0]['monthly_pay'] == 13000)
        ok('job move: 1, 3 and 6-month checks booked', len(fb) == 3 and sorted(x['attributes']['months'] for x in fb) == [1, 3, 6] and all(x['follow_up_type'] == 'employment' for x in fb))
        pg.screenshot(path='/tmp/mod_job_detail.png', full_page=True)
        pg.goto(base + '/jobs/placements'); pg.wait_for_selector('text=Retention checks due', timeout=15000)
        ok('placements: overdue check shown', pg.locator('text=Overdue since').count() >= 1)
        ok('placements: tab current', pg.locator('header nav a[aria-current=page]').inner_text().strip() == 'Placements')
        pg.get_by_role('button', name='Log check').first.click(); pg.get_by_label('Did you reach them?').select_option('reached')
        pg.get_by_role('button', name='Save check').click(); pg.wait_for_timeout(300)
        ok('placements: still working asked', pg.locator('text=Say whether they’re still working there.').count() == 1)
        pg.get_by_text('No, they left', exact=True).click(); pg.get_by_label('Why they left').fill('Moved to Mumbai')
        bodies.clear(); pg.get_by_role('button', name='Save check').click(); pg.wait_for_selector('text=Check saved for')
        pl = [r for b_ in bodies if b_[1] == 'placement' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('placements: leaving closes the placement', pl and pl[0]['stage'] == 'left' and pl[0]['left_on'] is not None)
        pg.screenshot(path='/tmp/mod_placements.png', full_page=True)
        ctx.close()
        ctx, pg = page(360, 780); pg.goto(base + '/jobs'); pg.wait_for_selector('main h1', timeout=15000); pg.wait_for_timeout(500)
        ok('jobs phone: no sideways scroll', no_overflow(pg)); pg.screenshot(path='/tmp/mod_jobs_phone.png', full_page=True)
        pg.goto(base + '/staff'); pg.wait_for_selector('main h1'); pg.wait_for_timeout(500)
        ok('staff phone: no sideways scroll', no_overflow(pg)); pg.screenshot(path='/tmp/mod_staff_phone.png', full_page=True)
        ctx.close()

        # Tooltips, record history, quick-add employer, setup lists inside modules
        ctx, pg = page(1280, 900); pg.goto(base + '/jobs/new'); pg.wait_for_selector('h1', timeout=15000)
        lid = pg.locator('label[id]', has_text=re.compile('^Places')).get_attribute('id')
        places_tip = pg.locator(f'button[aria-describedby="{lid}"]')
        ok('tooltip: button named for screen readers', places_tip.get_attribute('aria-label') == 'What does this mean?')
        places_tip.click(); pg.wait_for_timeout(200)
        ok('tooltip: Places explained on tap', pg.locator('[data-slot=popover-content]', has_text='wants to hire').count() == 1)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        ok('tooltip: field still labelled', pg.get_by_label('Places').count() == 1)
        pg.get_by_role('button', name='Add a new employer').click(); pg.get_by_role('group', name='Add a new employer').get_by_label('Name').fill('Deccan Logistics')
        pg.get_by_role('button', name='Save employer').click(); pg.wait_for_timeout(200)
        ok('quick employer: duplicate name refused', pg.locator('text=There is already an employer with this name').count() == 1)
        pg.get_by_role('group', name='Add a new employer').get_by_label('Name').fill('Pune Auto Components'); bodies.clear()
        pg.get_by_role('button', name='Save employer').click(); pg.wait_for_timeout(800)
        ob = [r for b_ in bodies if b_[1] == 'organisation' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('quick employer: saved as an employer and picked', ob and ob[0]['roles'] == ['employer'] and pg.get_by_role('combobox', name='Employer: Pune Auto Components').count() == 1)
        pg.goto(base + '/jobs/employers'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('jobs employers tab: listed inside the module', 'Deccan Logistics' in pg.locator('main').inner_text() and pg.locator('header nav a[aria-current=page]').inner_text().strip() == 'Employers')
        pg.goto(base + '/grants/setup'); pg.wait_for_selector('main [data-config-rows] > li', timeout=15000)
        ok('grants setup: grants, budget lines and organizations inside the module', pg.locator('nav[aria-label="Funders and grants"] a').count() == 2 and 'Foundational literacy 2026-27' in pg.locator('main').inner_text())
        pg.goto(base + '/grants/organisations'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('grants organizations: own tab, listed as a table', 'Sahyadri Education Foundation' in pg.locator('main table').inner_text() and pg.locator('header nav a[aria-current=page]').inner_text().strip() == 'Organizations')
        # several roles at once: open an organization in the side panel, tick Employer as well, save
        pg.locator('main table tbody tr', has_text='Sahyadri Education Foundation').get_by_role('button').first.click(); pg.wait_for_selector('[role=dialog] h2')
        dlg = pg.get_by_role('dialog')
        ok('org panel: roles are ticked, several allowed', dlg.locator('input[type=checkbox]').count() >= 6)
        ok('read mode: organization opens for reading', dlg.locator('[data-readmode]').count() == 1 and dlg.get_by_role('button', name='Save changes').count() == 0)
        dlg.locator('button[data-edit]').click(); pg.wait_for_timeout(200)
        dlg.get_by_label('Employer', exact=True).check(); bodies.clear(); dlg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(800)
        orb = [r for b_ in bodies if b_[1] == 'organisation' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('org panel: saved with both roles', orb and 'employer' in orb[0]['roles'] and len(orb[0]['roles']) >= 2)
        pg.screenshot(path='/tmp/mod_orgs.png', full_page=True)
        pg.goto(base + f'/jobs/{JOB}'); pg.wait_for_selector('h1:has-text("Warehouse assistant")', timeout=15000)
        hist = pg.locator('dl[aria-label="Record history"]')
        ok('record history: who made it and who changed it last', hist.count() == 1 and 'Priya Kulkarni' in hist.inner_text() and 'Swapneel (you)' in hist.inner_text())
        pg.screenshot(path='/tmp/mod_audit.png', full_page=True)
        ctx.close()

        # Correct a row of stock history
        ctx, pg = page(1280, 900); pg.goto(base + '/stock'); pg.wait_for_selector('section[aria-labelledby=moves-h] table tbody tr', timeout=15000)
        pg.locator('section[aria-labelledby=moves-h] table tbody tr a').first.click(); pg.wait_for_url(re.compile(r'/stock/changes/'), timeout=10000)
        pg.wait_for_selector('h1'); pg.wait_for_timeout(500)
        ok('stock change: opens a correction form', pg.locator('h1', has_text='Correct:').count() == 1)
        pg.get_by_label('How many').fill('0'); pg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(200)
        ok('stock change: quantity checked', pg.locator('[aria-invalid=true]').count() == 1)
        pg.get_by_label('How many').fill('2'); pg.get_by_label('Note').fill('Two copies given, not one'); bodies.clear()
        pg.get_by_role('button', name='Save changes').click(); pg.wait_for_url(re.compile(r'/stock\?edited=1'), timeout=10000)
        sb = [b_ for b_ in bodies if b_[1] == 'stock_movement']
        ok('stock change: row updated in place, not added', len(sb) == 1 and sb[0][0] == 'PATCH' and sb[0][2]['quantity'] == 2 and sb[0][2]['attributes']['note'] == 'Two copies given, not one')
        pg.wait_for_selector('text=Stock change corrected.', timeout=10000)
        ok('stock change: confirmation shown', pg.locator('text=Stock change corrected.').count() == 1)
        pg.screenshot(path='/tmp/mod_stock_change.png', full_page=True)
        ctx.close()

        # Users: create a staff record while adding a sign-in
        ctx, pg = page(1280, 900); pg.goto(base + '/admin/users'); pg.wait_for_selector('text=Everyone who can sign in', timeout=15000)
        pg.get_by_role('button', name='Add a user').click(); pg.get_by_label('Name staff see').fill('Ravi Kale'); pg.get_by_label('Google sign-in email').fill('ravi@example.org')
        pg.get_by_role('combobox', name=re.compile(r'^Staff record: ')).first.click(); pg.wait_for_selector('[cmdk-item]')
        ok('users: create-staff shortcut at the top of the lookup', pg.locator('[cmdk-item]').first.inner_text().strip() == 'Create a staff record for them')
        pg.locator('[cmdk-item]').first.click()
        ok('users: new staff record shown as the choice', pg.get_by_role('combobox', name='Staff record: New staff record: Ravi Kale').count() == 1)
        bodies.clear(); pg.get_by_role('button', name='Save user').click(); pg.wait_for_selector('text=can now sign in with ravi@example.org')
        order = [b_[1] for b_ in bodies]
        au = [b_[2] for b_ in bodies if b_[1] == 'app_user'][0]; au = au[0] if isinstance(au, list) else au
        pp = [b_[2] for b_ in bodies if b_[1] == 'person'][0]; pp = pp[0] if isinstance(pp, list) else pp
        ok('users: staff record saved and linked to the sign-in', 'person_pii' in order and 'enrollment' in order and order.index('person') < order.index('app_user') and au['person_id'] == pp['id'])
        ctx.close()

        # Visits & meetings
        ctx, pg = page(1280, 900); pg.goto(base + '/visits'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('browser tab: IDS and the module name', pg.title() == 'IDS · Visits')
        heads = [x.strip() for x in pg.locator('[data-sidebar="group-label"]').all_inner_texts()]
        ok('menu: grouped by theory-of-change stage', heads[:4] == ['Reach', 'Inputs and activities', 'Outcomes and impact', 'Feedback'])
        ok('menu: Case work joins cases and visits', pg.locator('header nav a', has_text='Cases').count() == 1 and pg.locator('header nav a', has_text='Visits').count() == 1 and 'Case work' in pg.locator('header').inner_text())
        items = [x.strip() for x in pg.locator('[data-sidebar="menu-button"]').all_inner_texts()]
        ok('menu: order follows the theory of change', items.index('Participants') < items.index('Case work') < items.index('Assessments') < items.index('Feedback & complaints') and 'Resources' in items and 'Visits & meetings' not in items)
        ok('visits: list with filters and count', pg.locator('main table tbody tr').count() == 2 and pg.locator('text=Showing 2 of 2').count() == 1)
        ok('visits: schools not visited flagged', pg.locator('text=Not visited for 30 days or more').count() == 1)
        pg.get_by_role('button', name='Log a visit').click(); pg.wait_for_selector('[role=dialog] h2')
        dlg = pg.get_by_role('dialog')
        dlg.get_by_role('button', name='Save visit').click(); pg.wait_for_timeout(300)
        ok('visit form: kind of visit required', dlg.locator('text=Choose the kind of visit.').count() == 1)
        dlg.get_by_label(re.compile(r'^Kind of visit')).select_option('home_visit')
        ok('visit form: a home visit asks who', dlg.get_by_role('combobox', name=re.compile(r'^Participant')).count() == 1)
        dlg.get_by_label(re.compile(r'^Kind of visit')).select_option('meeting')
        ok('visit form: a meeting asks how many came, not who', dlg.get_by_role('combobox', name=re.compile(r'^Participant')).count() == 0 and dlg.get_by_label('People who came').count() == 1)
        dlg.get_by_role('combobox', name=re.compile(r'^School or center')).click(); pg.locator('[cmdk-item]').nth(0).click()
        dlg.get_by_label('People who came').fill('18'); dlg.get_by_label(re.compile(r'^Topics')).fill('Parents meeting on the new term')
        bodies.clear(); dlg.get_by_role('button', name='Save visit').click(); pg.wait_for_selector('text=Visit logged.')
        vb = [r for b_ in bodies if b_[1] == 'interaction' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('visit form: saved with headcount and date', vb and vb[0]['interaction_type'] == 'meeting' and vb[0]['headcount'] == 18 and vb[0]['occurred_on'] == today.isoformat() and vb[0]['person_id'] is None)
        pg.screenshot(path='/tmp/mod_visits.png', full_page=True)
        ctx.close()

        # Feedback & complaints
        ctx, pg = page(1280, 900); pg.goto(base + '/feedback'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('feedback: open items shown by default', pg.locator('main table tbody tr').count() == 1 and pg.get_by_role('button', name=re.compile('^Remove filter Status: Not closed')).count() == 1)
        pg.wait_for_selector('text=oldest waiting', timeout=10000); body_ = pg.locator('body').inner_text(); ok('feedback: high priority and waiting time stand out', re.search(r'oldest waiting (19|20|21) days', body_) and 'high priority' in body_)
        pg.locator('main table tbody tr').first.get_by_role('link').click(); pg.wait_for_selector('[role=dialog] h2')
        dlg = pg.get_by_role('dialog')
        ok('read mode: feedback opens for reading', dlg.locator('fieldset[disabled]').count() >= 1 and dlg.get_by_role('button', name='Save changes').count() == 0)
        pg.wait_for_timeout(500); pg.screenshot(path='/tmp/mod_read_feedback.png')
        dlg.locator('button[data-edit]').click(); pg.wait_for_timeout(200)
        dlg.get_by_role('button', name='Cancel').click(); pg.wait_for_timeout(200)
        ok('read mode: Cancel goes back to reading, panel stays open', dlg.locator('button[data-edit]').count() == 1 and pg.get_by_role('dialog').count() == 1)
        dlg.locator('button[data-edit]').click(); pg.wait_for_timeout(200)
        dlg.get_by_text('Resolved', exact=True).click()
        ok('feedback: resolving asks when and what was done', dlg.get_by_label(re.compile(r'^Resolved on')).input_value() == today.isoformat() and dlg.get_by_label(re.compile(r'^What was done')).count() == 1)
        dlg.get_by_role('button', name='Save changes').click(); pg.wait_for_timeout(300)
        ok('feedback: a complaint needs what was done', dlg.locator('text=Say what was done about the complaint.').count() == 1)
        dlg.get_by_label(re.compile(r'^What was done')).fill('Moved the pick-up earlier and told the parent.'); bodies.clear()
        dlg.get_by_role('button', name='Save changes').click(); pg.wait_for_selector('text=Changes saved.')
        fbb = [r for b_ in bodies if b_[1] == 'feedback' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('feedback: resolved with date and note', fbb and fbb[0]['status'] == 'resolved' and fbb[0]['resolved_on'] == today.isoformat() and fbb[0]['attributes']['resolution'].startswith('Moved'))
        pg.goto(base + '/feedback/new'); pg.wait_for_selector('h2')
        pg.get_by_text('Survey response', exact=True).click()
        ok('feedback: a survey answer asks for a rating, not a priority', pg.get_by_role('radiogroup', name=re.compile('^Rating')).count() == 1 and pg.get_by_role('radiogroup', name=re.compile('^Priority')).count() == 0)
        pg.screenshot(path='/tmp/mod_feedback.png', full_page=True)
        ctx.close()

        # Content & resources
        ctx, pg = page(1280, 900); pg.goto(base + '/content'); pg.wait_for_selector('main table tbody tr', timeout=15000)
        ok('content: library with use rate', pg.locator('main table tbody tr').count() == 2 and '20%' in pg.locator('main table').inner_text() and pg.locator('text=1 never shared').count() == 1)
        pg.locator('main table tbody tr', has_text='Phonics').get_by_role('link').click(); pg.wait_for_url(re.compile(r'/content/'), timeout=10000)
        pg.wait_for_selector('h1:has-text("Phonics")')
        ok('content: item shows shared, received and used', '60%' in pg.locator('main dl').inner_text())
        pg.get_by_role('combobox', name=re.compile(r'^Class')).first.click(); pg.locator('[cmdk-item]', has_text=[c['name'] for c in F['cohort'] if c['id'] == CLS][0]).first.click()
        ok('content: says how many it will share with, skipping those who have it', pg.locator('text=already have it').count() >= 1)
        bodies.clear(); pg.get_by_role('button', name='Share', exact=True).click(); pg.wait_for_selector('text=Shared with', timeout=10000)
        cb = [r for b_ in bodies if b_[1] == 'content_delivery' for r in (b_[2] if isinstance(b_[2], list) else [b_[2]])]
        ok('content: one row per child, none twice', cb and len({r['person_id'] for r in cb}) == len(cb) and not ({r['person_id'] for r in cb} & set(kids[:5])))
        pg.get_by_role('checkbox', name=re.compile(r'^Select the \d+ on this page')).check()
        ok('content: bulk bar shows the count', pg.locator('[role=region][aria-label="Selected people"]').count() == 1)
        bodies.clear(); pg.get_by_role('button', name='Mark used today').click(); pg.wait_for_selector('text=marked as used')
        ok('content: marks only update existing rows', bodies and all(b_[0] == 'PATCH' for b_ in bodies if b_[1] == 'content_delivery'))
        pg.wait_for_timeout(500); pg.get_by_role('checkbox', name=re.compile(r'^Select the \d+ on this page')).check(); bodies.clear()
        pg.get_by_role('button', name='Mark used today').click(); pg.wait_for_selector('text=Nothing changed: all', timeout=10000)
        ok('content: marking again skips, reports, and writes nothing', not [b_ for b_ in bodies if b_[1] == 'content_delivery'])
        pg.screenshot(path='/tmp/mod_content.png', full_page=True)
        ctx.close()
        for path_ in ('/visits', '/feedback', '/content'):
            ctx, pg = page(360, 780); pg.goto(base + path_); pg.wait_for_selector('main h1', timeout=15000); pg.wait_for_timeout(400)
            ok(f'{path_} phone: no sideways scroll, header pinned', no_overflow(pg) and pg.evaluate("getComputedStyle(document.querySelector('header')).position") == 'sticky')
            pg.screenshot(path=f'/tmp/mod{path_.replace("/", "_")}_phone.png', full_page=False)
            ctx.close()
    else:
        ctx, pg = page(390, 844, 'en')
        pg.goto(base + '/'); pg.wait_for_function('!!window._powersync', timeout=15000)
        pg.wait_for_function('navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true)', timeout=20000)
        pg.reload(); pg.wait_for_function('!!navigator.serviceWorker.controller', timeout=20000); pg.wait_for_timeout(1500)
        n = pg.evaluate(SEED, [F, NEW, UID, APP_USER['id']]); ok('offline: seeded', n == 3)
        # Coming back to the tab (Supabase re-announces the sign-in) must not blank the screen or restart the download
        pg.evaluate("localStorage.setItem('ids.synced', '1')"); pg.reload(); pg.wait_for_selector('main h1', timeout=20000); pg.wait_for_timeout(1000)
        pg.evaluate('''() => { window._flashes = 0; new MutationObserver(() => { const t = document.body.innerText; if (/Loading|Downloading your data/.test(t)) window._flashes++ }).observe(document.body, { subtree: true, childList: true, characterData: true }) }''')
        claims0 = len(CLAIMS)
        for _ in range(3):
            pg.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); window.dispatchEvent(new Event('visibilitychange'))")
            pg.wait_for_timeout(200)
            pg.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); window.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus'))")
            pg.wait_for_timeout(800)
        ok('tab switch: account not reloaded', len(CLAIMS) == claims0)
        ok('tab switch: no loading screen or download notice', pg.evaluate('window._flashes') == 0)
        ctx.set_offline(True); pg.reload(); pg.wait_for_selector('main', timeout=20000)
        pg.goto(base + '/sessions')
        try: pg.wait_for_selector('main ul li a', timeout=20000)
        except Exception:
            print('BODY', pg.locator('body').inner_text()[:800]); print('ERRS', errs[:5])
            print('Q', pg.evaluate("async () => [await window._powersync.getAll('SELECT count(*) n FROM session'), await window._powersync.getAll('SELECT * FROM client_config')]")); raise
        ok('offline: sessions from device copy', pg.locator('main ul li a').count() == 3)
        pg.goto(base + f'/sessions/new?class={CLS}')
        try: pg.wait_for_selector('#roster-h', timeout=15000)
        except Exception: print('BODY2', pg.locator('body').inner_text()[:800]); print('ERRS', errs[:3]); raise
        pg.get_by_label('Topic').fill('Offline phonics'); pg.locator('section[aria-labelledby=roster-h] ul > li').nth(1).get_by_text('Absent', exact=True).click()
        pg.get_by_role('button', name='Save session').click(); pg.wait_for_url(re.compile(r'/sessions\?saved=1'), timeout=10000)
        q = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: session and attendance queued', q.count('session') == 1 and q.count('attendance') == len(kids))
        try: pg.wait_for_function("document.querySelectorAll('main ul li a').length === 4", timeout=8000)
        except Exception: pass
        ok('offline: new session in the list', pg.locator('main ul li a').count() == 4)
        pg.goto(base + f'/assessments/{MID}?class={CLS}'); pg.wait_for_selector('main ul li a')
        pg.locator('main ul li a').first.click(); pg.wait_for_selector('text=Total 0 / 16')
        for q_ in Q: pg.locator(f'input[name="q-{q_["id"]}"][value="1"]').locator('xpath=..').click()
        pg.get_by_role('button', name=re.compile('^Save')).first.click(); pg.wait_for_timeout(1500)
        q = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: assessment and four answers queued', q.count('assessment') == 1 and q.count('assessment_response') == 4)
        lvl = pg.evaluate(f"async () => (await window._powersync.get(\"SELECT level, score FROM assessment WHERE assessment_round_id = '{MID}'\"))")
        ok('offline: level worked out on the device', lvl['level'] == 'beginner' and lvl['score'] == 4)
        pg.goto(base + f'/cases/{CASE_OVERDUE}'); pg.wait_for_selector('text=Follow-ups', timeout=15000)
        pg.get_by_role('button', name='Log this follow-up').click(); pg.get_by_label('Did you reach them?').select_option('not_reached')
        pg.get_by_label('What happened').fill('Nobody home; will try again.'); pg.get_by_role('button', name='Save follow-up').click(); pg.wait_for_selector('text=Follow-up saved.')
        q = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: follow-up and case status queued', q.count('follow_up') == 1 and q.count('case') == 1)
        pg.goto(base + f'/indicators/enter?month={CUR_M["id"]}&school={SITES[1]}'); pg.wait_for_selector('text=Enter monthly values', timeout=15000)
        pg.get_by_label(re.compile('^Children absent')).fill('3'); pg.get_by_role('button', name='Save draft').click(); pg.wait_for_selector('text=Saved a draft')
        q = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: indicator values queued', q.count('indicator_value') == 2)
        cls_name = [c['name'] for c in F['cohort'] if c['id'] == CLS][0]
        pg.goto(base + '/stock/distribute'); pg.wait_for_selector('h1:has-text("Give to a class")', timeout=15000)
        lab(pg, 'Item').click(); pg.locator('[cmdk-item]', has_text='Reading workbook').click()
        lab(pg, 'Class').click(); pg.locator('[cmdk-item]', has_text=cls_name).click(); pg.wait_for_selector('#dist-h')
        pg.get_by_role('button', name=re.compile('^Save: give')).click(); pg.wait_for_selector('text=Recorded Reading workbook')
        q = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: items given out queued', q.count('stock_movement') == len(kids) - (1 if all_kids[0] in kids else 0))
        pg.goto(base + '/grants'); pg.wait_for_selector('text=Foundational literacy 2026-27', timeout=15000)
        ok('offline: grant totals from device copy', '₹1,08,000' in pg.locator('main').inner_text())
        pg.goto(base + '/staff'); pg.wait_for_selector('main h1', timeout=15000)
        try: pg.wait_for_selector('text=Anita Pawar', timeout=10000)
        except Exception: pass
        ok('offline: staff from device copy', pg.locator('text=Anita Pawar').count() >= 1)
        pg.goto(base + '/jobs/placements'); pg.wait_for_selector('text=Retention checks due', timeout=15000)
        pg.get_by_role('button', name='Log check').first.click(); pg.get_by_label('Did you reach them?').select_option('reached')
        pg.get_by_text('Yes, still working', exact=True).click(); pg.get_by_label('Pay a month now (₹)').fill('13000')
        pg.get_by_role('button', name='Save check').click(); pg.wait_for_selector('text=Check saved for')
        q = pg.evaluate("async () => (await window._powersync.getAll('SELECT data FROM ps_crud')).map(r => JSON.parse(r.data).type)")
        ok('offline: retention check queued', q and q[-1] == 'follow_up')
        pg.screenshot(path='/tmp/mod_offline.png', full_page=True)
        # Every page opens from the device copy with no connection: no endless "Loading…" and no error
        for path_ in ('/', '/sessions', '/assessments', '/cases', '/cases/new', '/visits', '/visits/new', '/content', '/stock', '/stock/distribute', '/stock/move', '/grants', '/grants/transactions', '/staff', '/staff/new', '/jobs', '/jobs/placements', '/indicators', '/feedback', '/admin', '/enroll'):
            pg.goto(base + path_)
            try: pg.wait_for_selector('main h1, main h2', timeout=10000); pg.wait_for_timeout(500)
            except Exception: pass
            txt = pg.locator('body').inner_text()
            good = pg.locator('main h1, main h2').count() > 0 and 'Loading' not in txt and 'Couldn’t load' not in txt
            if not good: print('OFFLINE', path_, txt[:300].replace('\n', ' | '))
            ok(f'offline: {path_} opens', good)
        opts = pg.locator('main select:enabled').evaluate_all("els => els.map(e => [e.labels[0]?.innerText ?? '', e.options.length])")
        print('OFFLINE dropdowns', opts)
        ok('offline: dropdowns have their choices', opts and all(n_ > 1 for _, n_ in opts))
        ctx.close()
    b.close()
srv.terminate()
for n, c in checks: print('PASS' if c else 'FAIL', n)
print('page errors', errs[:5])
sys.exit(1 if any(not c for _, c in checks) else 0)
