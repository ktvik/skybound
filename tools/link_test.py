"""A flight told in the address. One part looks places up and needs the network."""
import json, sys, time
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, '' if ok else info, flush=True); None if ok else FAILED.append(what)
d = Driver(390, 780); p = d.page; p.set_default_timeout(90000); home = p.url.split('?')[0]; QUIET = "(() => { const r = skybound.inspect.renderer; r.render = () => undefined; })()"
def go(q):
    p.goto(home + q); d.wait(); p.evaluate(QUIET)
    return p.evaluate("(() => { const s = skybound.data.setup, m = skybound.inspect.world.field.map, c = skybound.inspect.session.craft.body.position; return { ...s, e: m && m.module.survey.e + m.frame.east(c.x, c.z), n: m && m.module.survey.n + m.frame.north(c.x, c.z), agl: skybound.inspect.session.craft.body.position.y - skybound.inspect.world.field.top(c.x, c.z), warning: document.querySelector('.warning')?.textContent ?? '' }; })()")
s = go('?loc=61.63645,8.31248&alt=800&date=2027-01-02&time=15:16&craft=sailplane&weather=fair')
check('point, height, date, time, craft and weather', (s['near'], s['month'], s['day'], round(s['hour'], 3), s['craft'], s['weather'], s['warning']) == ('norge', 1, 2, 15.267, 'sailplane', 'fair', ''), s)
# Galdhoepiggen, as Kartverket's own service turns these degrees into metres.
check('over the right mountain', abs(s['e'] - 146001.8) < 3 and abs(s['n'] - 6851890.5) < 3 and abs(s['agl'] - 800) < 30, (s['e'], s['n'], s['agl']))
back = p.evaluate("(async () => { document.querySelector('.share button').click(); await new Promise((r) => setTimeout(r, 300)); return document.querySelector('.address').value; })()")
check('the button gives the same flight back', all(k in back for k in ('loc=61.636', ',8.312', 'alt=800', '-01-02', 'time=15:16', 'craft=sailplane', 'weather=fair')), back)
s2 = go(back[back.index('?'):]); check('and it opens as the same', all(s[k] == s2[k] for k in ('near', 'month', 'day', 'hour', 'craft', 'weather')) and abs(s['e'] - s2['e']) < 3 and abs(s['n'] - s2['n']) < 3, (s, s2))
p.select_option('#f-month', '7'); check('the address is let go of when something else is chosen', 'loc=' not in p.url, p.url)
s = go('?loc=voss&craft=hangglider'); check('a place with take-offs begins on the ground', s['near'] == 'voss' and s['aloft'] is None and s['site'], s)
s = go('?loc=voss&alt=1200&wind=6&from=270&cover=50'); check('weather by hand', (s['weather'], s['wind'], s['windFrom'], s['cover'], s['aloft']['agl']) == ('custom', 6, 270, .5, 1200), s)
s = go('?loc=1,2&date=2027-13-40&time=25:00&craft=ufo&alt=99999&weather=<b>x</b>'); check('nonsense is left out and told of', all(k in s['warning'] for k in ('loc=', 'date=', 'time=', 'craft=', 'weather=')) and p.locator('.warning b').count() == 0 and s['aloft'] and s['aloft']['agl'] == 4000, s)
for q in ('?loc=6.4145,60.6286', '?lat=60.6286&lon=6.4145', '?loc=60.6286%206.4145'):
    s = go(q + '&alt=600'); check('coordinates as ' + q, s['near'] == 'voss' and abs(s['agl'] - 600) < 30 and not s['warning'], s)
s = go('?date=1.5&time=9'); check('only date and time', (s['month'], s['day'], s['hour'], s['warning']) == (5, 1, 9, ''), s)
s = go('?loc=3550&alt=500'); check('postcode', s['near'] == 'norge' and 'Gol' in s['aloft']['at']['name'], s['aloft'])
s = go('?loc=Geiranger&weather=live'); check('name of a place, and the weather now', s['aloft'] and s['aloft']['at'] and s['aloft']['at']['name'].startswith('Geiranger') and s['weather'] == 'live', (s['near'], s['aloft'], s['weather']))
s = go('?perf'); check('other words in the address are no flight', s['warning'] == '', s['warning'])
# The first pictures after a reload complain of shadow textures in this browser, and always have.
errors = [e for e in d.errors if 'Access to fetch' not in e and 'Failed to load resource' not in e and 'Mismatch between texture format' not in e and 'too many errors' not in e]; check('no errors', not errors, errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
