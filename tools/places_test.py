"""Takes off from every site of every real place in a headless browser. Run `npm run build` first; `python3 places_test.py sogndal` tests one."""
import glob, json, os, re, sys
from drive import Driver

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'maps')
CRAFTS = {'hillFoot': ['paraglider', 'hangglider'], 'runway': ['threeaxis'], 'aerotow': ['sailplane'], 'planeDrop': ['parachute'], 'cliff': ['wingsuit'], 'meadow': ['balloon']}
d = Driver(700, 440); d.init_tele(); failed = 0
for file in sorted(glob.glob(f'{ROOT}/*/survey.json')):
    pack = os.path.basename(os.path.dirname(file))
    for s in json.load(open(file))['sites']:
        place = s.get('area', pack)
        if sys.argv[1:] and place not in sys.argv[1:]: continue
        for launch in s['launches']:
            for craft in CRAFTS[launch]:
                d.setup(near=place, site=s['id'], craft=craft, launch=launch, seed=5, weather='custom', wind=3)
                if launch == 'runway':
                    for _ in range(3): d.act(True); d.run(2.2); d.act(False); d.run(.5)
                    d.set(throttle=1); r = d.run(35)[-1]
                elif launch == 'meadow': r = d.run(5)[-1]
                else:
                    d.act(True); d.run(1)
                    if launch != 'hillFoot': d.act(False)
                    r = d.run(20)[-1]
                there = d.page.evaluate('() => skybound.inspect.world.field.map?.frame.site.id')
                ok = there == s['id'] and not r['td'] and (launch == 'meadow' or (not r['gr'] and r['agl'] > (5 if launch == 'aerotow' else 15)))
                failed += not ok
                print('ok  ' if ok else 'FAIL', place, s['id'], craft, round(r['agl']), 'm above ground', flush=True)
errors = [e for e in d.errors if 'GL Driver Message' not in e]
print('page errors:', errors[:5]); d.close()
raise SystemExit(1 if failed or errors else 0)
