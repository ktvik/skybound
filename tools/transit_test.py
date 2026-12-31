"""Trains, buses and ferries: whether they stand at their stops when the timetable says so, are on their way afterwards, and keep apart. Run `npm run build` first."""
import sys
from drive import Driver

d = Driver(600, 400); d.init_tele(); p = d.page; failed = 0
W = 'skybound.inspect.world'
def check(name, ok, info=''):
    global failed
    failed += not ok; print('ok  ' if ok else 'FAIL', name, info, flush=True)
def start(near, hhmmss, **k):
    h, m, s = (list(map(int, hhmmss.split(':'))) + [0])[:3]
    d.setup(near=near, craft='paraglider', launch='hillFoot', seed=5, weather='custom', wind=2, month=6, hour=h + m / 60 + s / 3600, **k); d.shot('/tmp/transit.jpg', frames=2)
def there(kind):
    """Middle of everything of a kind that is drawn, on the map."""
    return p.evaluate(f"""(kind) => {{ const w = {W}, f = w.field.map.frame, out = []; for (const g of [w.traffic, w.scenery]) {{ const l = g.group.children.find((c) => c.name === kind); if (!l) continue;
      l.traverse((m) => {{ if (m.isInstancedMesh && m.visible) for (let i = 0; i < m.count; i++) {{ const a = m.instanceMatrix.array, x = a[i * 16 + 12], z = a[i * 16 + 14]; if (Math.hypot(a[i * 16], a[i * 16 + 2]) > .05) out.push([f.east(x, z), f.north(x, z), a[i * 16 + 13]]); }} }}); }} return out; }}""", kind)
near = lambda all, at, r: [q for q in all if (q[0] - at[0]) ** 2 + (q[1] - at[1]) ** 2 < r * r]
def passes(near_, site, kind, stop, at, leaves, reach=70, count=1, after=70, **k):
    h, m = map(int, leaves.split(':')); t = h * 3600 + m * 60 - 6
    start(near_, f'{t // 3600}:{t % 3600 // 60}:{t % 60}', **({'site': site} if site else {}), **k)
    a = near(there(kind), at, reach); p.evaluate(f'{W}.forecast.advance({6 + after})'); d.shot('/tmp/transit.jpg', frames=2); b = near(there(kind), at, reach * .5)
    check(f'{near_}: {kind} {leaves} from {stop}', len(a) >= count and len(b) < len(a), (len(a), len(b)))
E, V = (-11905, -9745), (-2565, -788)
passes('egersund', 'vardberg', 'trains', 'Egersund (L5)', E, '08:17', count=4)
passes('egersund', 'vardberg', 'trains', 'Egersund (F5)', E, '13:40', count=4)
passes('egersund', 'vardberg', 'buses', 'Egersund stasjon (83)', (-11911, -9793), '14:52', reach=40, after=60)
passes('voss', None, 'trains', 'Voss (F4)', V, '09:19', count=5)
passes('voss', None, 'trains', 'Voss (R40)', V, '14:07', count=4)
passes('voss', None, 'buses', 'Voss stasjon (950)', (-2466, -823), '12:10', reach=40)
passes('sogndal', None, 'ferries', 'Fodnes', (14112, -9764), '10:40', reach=40, after=150)
passes('sogndal', None, 'ferries', 'Mannheller', (11777, -8196), '10:40', reach=40, after=150)
passes('balestrand', None, 'ferries', 'Hella towards Dragsvik', (-2118, 3418), '11:55', reach=40, after=150)
passes('balestrand', None, 'ferries', 'Vangsnes', (-440, -429), '12:15', reach=40, after=150)
passes('reine', None, 'ferries', 'Reine', (245, 1), '10:00', reach=40, after=60)
passes('reine', None, 'ferries', 'Moskenes', (-2080, -4090), '08:00', reach=40, after=150)
passes('reine', None, 'buses', 'Reine (742)', (-54, -79), '11:23', reach=40)
# Two green trains and the express stand side by side.
start('voss', '16:53:00'); d.shot('/tmp/transit.jpg', frames=2); cars = near(there('trains'), V, 85); lanes = sorted({round((-.1283 * (q[0] - V[0]) + .9917 * (q[1] - V[1])) / 3) for q in cars})
check('trains that meet have a track each', len(lanes) >= 3, (len(cars), lanes))
# In made-up country they run as they please.
d.setup(near='hills', craft='paraglider', launch='hillFoot', seed=7); d.run(2); d.shot('/tmp/transit.jpg', frames=2); check('trains in made-up country', p.evaluate(f"{W}.traffic.group.children.some((c) => c.name === 'trains')"))
errors = [e for e in d.errors if 'GL Driver Message' not in e]
print('page errors:', [e[:400] for e in errors[:3]]); d.close(); raise SystemExit(1 if failed or errors else 0)
