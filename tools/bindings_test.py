"""Keys and buttons for each craft by itself: any craft can be set up from anywhere, the advanced controls can be shown, and a lever counts from end to end."""
import sys
from drive import Driver
FAILED = []
def check(what, ok, info=''): print('ok  ' if ok else 'FAIL', what, info, flush=True); None if ok else FAILED.append(what)
d = Driver(377, 709); d.init_tele(); p = d.page; p.set_default_timeout(200000)
PAD = '''() => { window.fake = null; navigator.getGamepads = () => [window.fake]; window.plug = (n) => { window.fake = { id: 'Test Quadrant', connected: true, mapping: '', axes: Array(n).fill(0), buttons: Array.from({ length: 12 }, () => ({ value: 0, pressed: false })) }; }; }'''
p.evaluate(PAD)
def up(craft, launch, free): d.setup(near='fjord', craft=craft, launch=launch, seed=5, wind=2, thermals=0, turbulence=0, aloft={'agl': 1500}); mode(free)
def mode(free): p.evaluate('(f) => skybound.applyPreferences({ ...skybound.data.preferences, assist: !f })', free); d.run(.2)
def open_(): p.keyboard.press('KeyP'); p.get_by_role('button', name='Innstillinger').click(); p.get_by_role('button', name='Taster og knapper').click(); p.wait_for_selector('.binds')
def close(): p.locator('.dialog header .round').click(); p.locator('.dialog header .round').click(); p.locator('.dialog .primary').first.click(); d.run(.1)
cell = lambda name, side='Tastatur': p.get_by_role('button', name=f'{name}, {side}', exact=True)
def pick(craft): p.locator('#f-bind-craft').select_option(craft)
def show(all_): p.get_by_role('radio', name='Også avanserte' if all_ else 'Vanlige', exact=True).click()
def choose(name, key): cell(name).click(); p.keyboard.press(key)
get = lambda i: p.evaluate('(i) => skybound.inspect.session.controls.get(i)', i)
own = lambda: p.evaluate('skybound.data.preferences.bindings')
def hold(key, what, sec=.6): p.keyboard.down(key); d.run(sec); v = get(what); p.keyboard.up(key); d.run(.6); return v

up('sailplane', 'aerotow', False); open_()
check('opens on the craft being flown', p.locator('#f-bind-craft').input_value() == 'sailplane')
check('with help: the usual controls', cell('Stikke →').count() == 1 and cell('Hjul inn').count() == 0)
show(True); check('the advanced ones can be shown', cell('Hjul inn').count() == 1 and p.get_by_text('Avansert', exact=True).count() == 1)
EXPECT = {'paraglider': ['B-stall', 'Klapp V', 'C-risere', 'Venstre brems', 'Trimmer +', 'Gass +'], 'parachute': ['Fold slider', 'Bakre risere'], 'threeaxis': ['Trim +'], 'trike': ['Nesehjul →'], 'gyrocopter': ['Trim +'], 'hangglider': ['VG-snor +'], 'wingsuit': [], 'balloon': ['Gass +']}
for craft, names in EXPECT.items():
    pick(craft); n = p.locator('.binds button').count(); some = [x for x in names if cell(x).count() != 1]
    check(f'{craft}: everything is listed without flying it', n > 16 and not some, (n, some, p.locator('.binds .what').all_inner_texts() if some else ''))
    over = p.evaluate("() => { const c = document.querySelector('.dialog .card'); return c.scrollWidth - c.clientWidth; }"); check(f'{craft}: fits the width', over <= 0, over)
pick('paraglider'); p.screenshot(path='/tmp/bind_pg.png'); check('the flight goes on with the same craft', p.evaluate('skybound.inspect.session.kind') == 'sailplane')

pick('threeaxis'); choose('Stikke →', 'KeyJ'); pick('sailplane')
check('a choice belongs to one craft', cell('Stikke →').inner_text() != 'J' and list(own()) == ['threeaxis:stick.right'], own())
choose('Sideror →', 'KeyU')
close(); mode(True); r = hold('KeyU', 'rudder'); check('its own key works while flying', r > .9, r); check('the key of the other craft does nothing here', hold('KeyJ', 'stickX') == 0)
up('threeaxis', 'runway', False); check('but there', hold('KeyJ', 'stickX') > .9)

# The same key twice.
open_(); choose('Stikke ←', 'KeyJ'); check('the same key twice is pointed out', 'clash' in cell('Stikke ←').get_attribute('class') and 'clash' in cell('Stikke →').get_attribute('class'))
pick('paraglider'); show(True); choose('Styr ←', 'KeyZ'); check('not when the two are never there together', 'clash' not in (cell('Styr ←').get_attribute('class') or ''), cell('Klapp V').inner_text())

# To every craft, and back.
pick('threeaxis'); p.get_by_role('button', name='Bruk disse valgene på alle farkoster').click(); pick('sailplane'); check('the choices can go to every craft with that control', cell('Stikke →').inner_text() == 'J' and 'trike:stick.right' not in own())
p.get_by_role('button', name='Tilbakestill denne farkosten').click(); check('one craft can be reset', cell('Stikke →').inner_text() != 'J' and 'threeaxis:stick.right' in own() and not [k for k in own() if k.startswith('sailplane:')])
p.get_by_role('button', name='Tilbakestill alle').click(); check('and all', own() == {})

# A lever.
p.evaluate('plug(7)'); d.run(.1); pick('threeaxis'); cell('Gass hele spaken', 'Spillkontroller').click(); p.evaluate('fake.axes[5] = -1'); p.evaluate('skybound.advance(1/30, false)')
check('the lower end taken for full if moved there', cell('Gass hele spaken', 'Spillkontroller').inner_text() != '–', cell('Gass hele spaken', 'Spillkontroller').inner_text())
cell('Gass hele spaken', 'Spillkontroller').click(); p.evaluate('fake.axes[5] = 1'); p.evaluate('skybound.advance(1/30, false)'); check('and the upper', own().get('threeaxis:throttle.lever', {}).get('pad') == ['Axis5+'], own())
close(); d.run(.2); seen = []
for a in (-1, -.5, 0, .5, 1): p.evaluate('(a) => { fake.axes[5] = a; }', a); d.run(.1); seen.append(round(get('throttle'), 2))
check('the lever sets the throttle from end to end', seen[0] == 0 and seen[-1] == 1 and abs(seen[2] - .5) < .02 and seen == sorted(seen), seen)
r = hold('KeyS', 'throttle', .5); check('keys still work while it rests', r < .7, r)

# From before, when all crafts shared.
p.evaluate("skybound.applyPreferences({ ...skybound.data.preferences, bindings: { 'stick.right': { key: ['KeyJ'] }, camera: { key: ['KeyU'] } } })"); d.page.wait_for_timeout(500); p.reload(); d.wait()
o = own(); check('older choices are kept for every craft', all(o.get(f'{c}:stick.right') == {'key': ['KeyJ']} for c in ('sailplane', 'threeaxis', 'gyrocopter')) and o.get('camera') == {'key': ['KeyU']} and 'stick.right' not in o, o)
errors = [e for e in d.errors if 'GL_INVALID' not in str(e)]; check('no errors', not errors, errors[:3]); d.close(); print('FAILED', FAILED) if FAILED else print('all good'); sys.exit(bool(FAILED))
