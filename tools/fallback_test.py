"""No service may bring the game down or hold it up: each in turn hangs without a word, answers rubbish, or answers with an error. Needs the network for those that are left."""
import json, re, sys, time
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, '' if ok else info, flush=True); None if ok else FAILED.append(what)
WHO = {'heights': 'wcs.geonorge', 'map': 'wms.geonorge', 'roads': 'nvdbapiles', 'rivers': 'kart.nve', 'rail': 'banenettverk|hoydedata', 'weather': 'api.met.no', 'all': 'geonorge|nvdbapi|nve.no|met.no'}
HOW = {'who': None, 'mode': ''}; held = []
def route(r):
    if not HOW['who'] or not re.search(WHO[HOW['who']], r.request.url): return r.continue_()
    if HOW['mode'] == 'hangs': held.append(r); return
    if HOW['mode'] == 'rubbish': return r.fulfill(status=200, headers={'access-control-allow-origin': '*', 'content-type': 'image/tiff' if 'GeoTIFF' in r.request.url else 'image/png' if 'GetMap' in r.request.url else 'application/json xml'}, body='{"a":')
    r.fulfill(status=503, body='x')
def fail(who, mode=''): HOW.update(who=who, mode=mode)
FLY = '''async (secs) => { const g = skybound, i = g.inspect; g.manual = false; const t0 = performance.now(), s0 = i.session.stats.time; while (performance.now() - t0 < secs * 1000) await new Promise((r) => setTimeout(r, 50)); g.manual = true; const s = i.world.squares ?? { list: [] }; return { mode: i.mode, flown: i.session.stats.time - s0, grades: s.list.filter((q) => q.state === 'here').map((q) => q.grade).join('') }; }'''
def driver():
    d = Driver(300, 220); d.page.set_default_timeout(200000); d.page.evaluate("(() => { const r = skybound.inspect.renderer; r.render = () => undefined; })()"); d.page.context.route(lambda u: u.startswith('https'), route); return d
def begin(d, e=80000, n=6800000, craft='paraglider'):
    t = time.time(); d.setup(near='norge', site='', craft=craft, launch='planeDrop', seed=5, weather='live', aloft={'agl': 900, 'at': {'e': e, 'n': n, 'name': ''}}); return time.time() - t
errors = []
def bad(d): return [e for e in d.errors if not re.search('Access to|Failed to load|Mismatch between', e)]
for who in WHO:
    for mode in ('hangs', 'rubbish', 'error') if who in ('heights', 'all') else ('hangs',):
        d = driver(); fail(who, mode); t = begin(d); r = d.page.evaluate(FLY, 5)
        check(f'{who} {mode}: the flight begins within 25 s and goes on', t < 25 and r['mode'] == 'flying' and r['flown'] > 3 and len(r['grades']) > 20, (round(t, 1), r)); errors += bad(d)
        if who == 'heights' and mode == 'rubbish': fail(None); begin(d, 90000, 6800000); begin(d); r = d.page.evaluate(FLY, 20); check('rubbish is not kept: the real ground comes once the service is well', '2' in r['grades'], r)
        fail(None); [x.abort() for x in held]; held.clear(); d.close()
# All of them fall silent in the middle of a flight, which then runs out of its map.
d = driver(); p = d.page; begin(d, 253500, 6782000, 'threeaxis'); fail('all', 'hangs')
p.evaluate("(() => { const i = skybound.inspect, f = i.world.field.map.frame, b = i.session.craft.body.position; b.set(f.x(0, 20500), 0, f.z(0, 20500)); b.y = i.world.field.top(b.x, b.z) + 900; })()")
old = p.evaluate("skybound.inspect.world.field.map.module.pack"); stops = p.evaluate('''async () => { const g = skybound; g.manual = false; let t = performance.now(), stop = 0, was = 0; const end = t + 70000, old = g.inspect.world.field.map.module.pack; while (performance.now() < end) { await new Promise((r) => setTimeout(r, 50)); const now = performance.now(); if (g.inspect.mode === 'flying' && !g.inspect.building) { stop = Math.max(stop, was); was = 0; if (g.inspect.world.field.map.module.pack !== old) break; } else was += now - t; t = now; } g.manual = true; return Math.max(stop, was); }''')
r = p.evaluate(FLY, 5); check('without any contact one flies on into the next piece of country', p.evaluate("skybound.inspect.world.field.map.module.pack") != old and r['mode'] == 'flying' and r['flown'] > 3 and len(r['grades']) > 20, r); check('and is not held up long', stops < 15000, stops)
errors += bad(d); [x.abort() for x in held]; d.close()
check('no errors', not errors, errors[:4]); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
