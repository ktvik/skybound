"""Shared headless driver: opens the built game and steps it deterministically."""
import os, threading, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

def serve():
    """The maps of real places are fetched, so the build is served over HTTP."""
    global SERVER
    if SERVER is None:
        quiet = type('Quiet', (SimpleHTTPRequestHandler,), {'log_message': lambda *a: None})
        SERVER = ThreadingHTTPServer(('127.0.0.1', 0), partial(quiet, directory=os.environ.get('DIST', str(Path(__file__).parent.parent / 'dist'))))
        threading.Thread(target=SERVER.serve_forever, daemon=True).start()
    return f'http://localhost:{SERVER.server_port}/index.html' + os.environ.get('QUERY', '')
SERVER = None

class Driver:
    def __init__(self, w=390, h=780, setup=None, prefs=None, locale='nb-NO', dpr=1):
        self.p = sync_playwright().start()
        self.b = self.p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        self.page = self.b.new_context(viewport={'width': w, 'height': h}, locale=locale, device_scale_factor=dpr, has_touch=True).new_page()
        self.errors = []
        self.page.on('console', lambda m: self.errors.append(m.text) if m.type in ('error', 'warning') and 'net::' not in m.text and 'GPU stall' not in m.text and 'GL Driver Message' not in m.text else None)
        self.page.on('pageerror', lambda e: self.errors.append('PAGEERROR ' + str(e)))
        self.page.route('**/fonts.g*', lambda r: r.abort())
        self.page.goto(serve())
        self.wait()
        self.page.evaluate('skybound.manual = true')
        if setup is not None: self.setup(**setup)
    def wait(self):
        t = time.time()
        while time.time() - t < 120:
            if self.page.evaluate('!!window.skybound && !skybound.inspect.building'): return
            if any('PAGEERROR' in e for e in self.errors): break
            time.sleep(.3)
        else: raise SystemExit('timeout: ' + '\n'.join(self.errors[:6]))
        if self.errors: print('ERRORS', self.errors[:6])
    def setup(self, **s):
        """Start a flight with the given partial setup. Weather is made by hand unless a kind is asked for."""
        s = {'weather': 'custom', 'changing': False, 'month': 7, 'day': 12, 'hour': 14, 'cover': 0, 'base': 1300, 'rain': 0, **s}
        return self.page.evaluate('''async (s) => { const g = skybound; await g.restart({...g.data.setup, craftOptions:{}, launchOptions:{}, ...s}); }''', s)
    def set(self, **c):
        self.page.evaluate('(c) => { const k0 = skybound.inspect.session.controls; for (const k in c) { k0.set(k, c[k]); const id = k.replace(/[XY]$/, ""); if (c[k]) { k0.touched.add(k); k0.touched.add(id); } else { k0.touched.delete(k); k0.touched.delete(id); } } }', c)
    def act(self, on): self.page.evaluate('(v) => skybound.inspect.session.launch?.onAction(v)', on)
    def press(self, i): self.page.evaluate('(v) => skybound.inspect.session.controls.press(v)', i)
    def run(self, sec, log=0):
        return self.page.evaluate('''([sec, log]) => { const out = []; const g = skybound; const n = Math.round(sec * 30);
          for (let i = 0; i < n; i++) { g.advance(1/30, false); if (log && i % Math.round(log * 30) === 0) out.push(g.tele()); }
          out.push(g.tele()); return out; }''', [sec, log])
    def init_tele(self):
        self.page.evaluate('''() => { skybound.tele = function () { const s = this.inspect.session, b = s.craft.body, d = 180/Math.PI;
          return { t:+s.stats.time.toFixed(1), y:Math.round(b.position.y), agl:Math.round(s.agl), x:Math.round(b.position.x), z:Math.round(b.position.z), v:+(b.airspeed*3.6).toFixed(0), vs:+b.velocity.y.toFixed(1), a:+(b.alpha*d).toFixed(1), be:+(b.beta*d).toFixed(1), pi:+(b.pitch*d).toFixed(0), bk:+(b.bank*d).toFixed(0), hd:+(b.heading*d).toFixed(0), g:+b.gForce.toFixed(1), gr:s.craft.grounded, ph:s.craft.phase, td:s.craft.touchdown, m:this.inspect.mode }; } }''')
    def shot(self, path, frames=2, warm=True):
        self.page.evaluate('''async ([n, warm]) => { const g = skybound; const i = g.inspect; if (warm) await i.world.warmUp(i.renderer.camera.position, () => {}); for (let k = 0; k < n; k++) g.advance(1/60, true); }''', [frames, warm])
        # Copy the canvas in the same task as the draw, then composite with the interface.
        self.page.evaluate('''() => { skybound.advance(0.001, true); const c = document.querySelector('canvas.view'); let i = document.getElementById('snap'); if (!i) { i = document.createElement('img'); i.id = 'snap'; i.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none'; c.after(i); } i.src = c.toDataURL('image/jpeg', .92); return i.decode(); }''')
        self.page.screenshot(path=path, type='jpeg', quality=88)
        self.page.evaluate("document.getElementById('snap').remove()")
    def close(self): self.b.close(); self.p.stop()

def show(rows, keys='t y agl z v vs a be pi bk g gr ph td'.split()):
    for r in rows: print(' '.join(f'{k}={r[k]}' for k in keys if r[k] not in (None, False)))
