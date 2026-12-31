import * as THREE from 'three';
import { DEG } from '@/core/math';
import { t } from '@/i18n';
import { cameraModes, type CameraMode } from '@/game/cameraRig';
import type { Preferences } from '@/game/settings';
import type { Craft, Gauge } from '@/crafts/types';
import type { Session } from '@/game/session';
import type { World } from '@/world/world';
import { ControlPanel } from '@/controls/panel';
import { bindings, codeName } from '@/controls/bindings';
import { device, type Device } from '@/controls/device';
import { gamepad } from '@/controls/gamepad';
import type { ControlDef } from '@/controls/types';
import { Compass } from './compass';
import { h, icon, ICONS } from './dom';
import * as units from './units';

export interface HudEvents {
  camera(): CameraMode;
  choose(mode: CameraMode): void;
  /** Puts the view back to its usual angle and distance. Answers whether that changed anything. */
  recentre(): boolean;
  pause(): void;
  /** Opens the overview map. */
  map(): void;
  /** Toggles the airflow arrows and returns the new state. */
  airflow(): boolean;
  /** Changes between assisted and free control and tells whether it is free now. */
  mode(): boolean;
}

const fwd = new THREE.Vector3();

/** In-flight overlay: instruments on top, action button and controls below. */
export class Hud {
  readonly element = h('div', { class: 'hud' });
  private panel: ControlPanel | null = null;
  private session: Session | null = null;
  private phase = '';
  private craft: Craft | null = null;
  private free = false;
  private readonly cells = new Map<string, { value: HTMLElement; unit: HTMLElement; root: HTMLElement }>();
  private readonly action = h('button', { class: 'action', type: 'button', hidden: true });
  private readonly hint = h('p', { class: 'hint', role: 'status' });
  private readonly targetArrow = icon(ICONS.arrow);
  private readonly windArrow = icon(ICONS.arrow);
  private readonly targetText = h('span');
  private readonly goal = h('button', { class: 'bearing goal', type: 'button', onclick: () => this.events.map() }, this.targetArrow, this.targetText);
  private readonly windText = h('span');
  private readonly bottom = h('div', { class: 'bottom' });
  private readonly compass = new Compass();
  /** Levers and switches that are set, when the controls themselves are not on the screen. */
  private readonly readout = h('div', { class: 'readout', hidden: true });
  private defs: readonly ControlDef[] = [];
  private device: Device = 'touch';
  /** List of cameras, folded away until asked for. */
  private readonly views = h('div', { class: 'views', role: 'menu', hidden: true });
  private toastTimer = 0;
  private refresh = 0;
  private actionLabel = '';

  private readonly airButton: HTMLButtonElement;

  constructor(private readonly events: HudEvents, airflow: boolean) {
    this.airButton = h('button', { class: 'round', type: 'button', 'aria-label': t('hud.airflow'), onclick: () => this.toggleAirflow() }, icon(ICONS.airflow));
    this.showAirflow(airflow);
    const cell = (id: string): HTMLElement => {
      const value = h('strong', {}, '0'), unit = h('small');
      const root = h('div', { class: `cell ${id}` }, h('span', {}, `${t(`hud.${id}`)} `, unit), value);
      this.cells.set(id, { value, unit, root });
      return root;
    };
    this.element.append(
      h('div', { class: 'top' },
        this.compass.element,
        h('div', { class: 'instruments' }, cell('speed'), cell('vario'), cell('agl'), cell('altitude'), cell('glide')),
        h('div', { class: 'subrow' },
          this.goal,
          h('div', { class: 'bearing wind', title: t('hud.wind') }, this.windArrow, this.windText),
          h('span', { class: 'gap' }),
          h('button', { class: 'round', type: 'button', 'aria-label': t('hud.map'), onclick: () => events.map() }, icon(ICONS.map)),
          this.airButton,
          this.viewButton(),
          h('button', { class: 'round', type: 'button', 'aria-label': t('hud.pause'), onclick: () => events.pause() }, icon(ICONS.pause)),
          this.views,
        ),
        this.hint,
      ),
      this.bottom,
    );
    const press = (on: boolean) => (e: Event): void => {
      e.preventDefault();
      this.act(on);
      this.action.classList.toggle('active', on);
    };
    this.action.addEventListener('pointerdown', (e) => {
      try { this.action.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
      press(true)(e);
    });
    this.action.addEventListener('pointerup', press(false));
    this.action.addEventListener('pointercancel', press(false));
    this.action.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** A tap puts the view back as it was from the start; held down it lists the views. */
  private viewButton(): HTMLElement {
    let timer = 0, listed = false;
    const list = (): void => { clearTimeout(timer); if (listed) return; listed = true; this.toggleViews(true); };
    return h('button', {
      class: 'round', type: 'button', 'aria-label': t('hud.camera'), 'aria-haspopup': 'menu', title: t('hud.cameraHow'),
      onpointerdown: (e: PointerEvent) => { listed = false; clearTimeout(timer); if (e.button === 0) timer = window.setTimeout(list, 420); },
      onpointerup: () => clearTimeout(timer),
      onpointercancel: () => clearTimeout(timer),
      onpointerleave: () => clearTimeout(timer),
      // Right click, the menu key, and a long press where the system tells of it itself.
      oncontextmenu: (e: Event) => { e.preventDefault(); list(); },
      onclick: () => {
        if (listed) { listed = false; return; }
        this.toggleViews(false);
        if (!this.events.recentre()) this.toast(t('hud.cameraHow'), 2.5);
      },
    }, icon(ICONS.view));
  }

  private toggleViews(open = this.views.hidden): void {
    this.views.hidden = !open;
    if (!open) return;
    const now = this.events.camera();
    this.views.replaceChildren(...cameraModes.map((id) => h('button', {
      class: id === now ? 'on' : '', type: 'button', role: 'menuitemradio', 'aria-checked': String(id === now),
      onclick: () => { this.toggleViews(false); this.events.choose(id); },
    }, t(`camera.${id}`))));
    // A touch anywhere else folds it again.
    const away = (e: Event): void => {
      if (this.views.contains(e.target as Node)) return;
      window.removeEventListener('pointerdown', away, true);
      if (!(e.target as Element).closest?.('[aria-haspopup]')) this.toggleViews(false);
    };
    window.addEventListener('pointerdown', away, true);
  }

  toggleAirflow(): void {
    const on = this.events.airflow();
    this.showAirflow(on);
    this.toast(t(on ? 'airflow.on' : 'airflow.off'), on ? 5 : 2);
  }

  toggleMode(): void { this.toast(t(this.events.mode() ? 'mode.free.hint' : 'mode.assisted.hint'), 4); }

  private showAirflow(on: boolean): void {
    this.airButton.classList.toggle('on', on);
    this.airButton.setAttribute('aria-pressed', String(on));
  }

  act(on: boolean): void { this.session?.launch?.onAction(on); }

  bind(session: Session): void {
    this.session = session;
    this.phase = '';
    this.panel = new ControlPanel(session.controls);
    this.bottom.replaceChildren(this.action, this.readout, this.panel.element);
    this.toastTimer = 0;
  }

  toast(text: string, seconds = 3): void {
    this.hint.textContent = text;
    this.hint.classList.add('show');
    this.toastTimer = seconds;
  }

  update(dt: number, camera: THREE.Camera, world: World, prefs: Preferences): void {
    const s = this.session;
    if (!s) return;
    const { craft } = s;
    if (craft.phase !== this.phase || craft !== this.craft || craft.free !== this.free) {
      const { free } = craft, changed = free !== this.free;
      this.craft = craft;
      this.phase = craft.phase;
      this.free = free;
      const defs = (this.defs = craft.controls());
      s.controls.setDefs(defs, s.kind);
      if (changed) s.controls.tidy();
      const mode = h('button', { class: `chip mode${free ? ' free' : ''}`, type: 'button', 'aria-pressed': String(free), onclick: () => this.toggleMode() }, t(free ? 'mode.free' : 'mode.assisted'));
      this.panel!.build(defs, mode);
    }
    const now = device.now;
    if (now !== this.device) {
      this.device = now;
      this.panel!.element.hidden = now !== 'touch';
      this.readout.hidden = now === 'touch';
    }
    if (now === 'touch') this.panel!.paint();
    if (craft.message) {
      this.toast(t(craft.message), 4);
      craft.message = null;
    }
    const action = s.launch?.action ?? null;
    const by = now === 'touch' ? '' : bindings.action('action', now === 'pad' ? 'pad' : 'key')[0];
    const label = action ? `${t(action.label)}${by ? `  (${codeName(by, gamepad.name)})` : ''}` : '';
    if (label !== this.actionLabel) {
      this.actionLabel = label;
      this.action.textContent = label;
      this.action.hidden = !label;
    }
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) {
      const text = s.launch?.hint ? t(s.launch.hint) : '';
      if (this.hint.textContent !== text && text) this.hint.textContent = text;
      this.hint.classList.toggle('show', !!text);
    }

    camera.getWorldDirection(fwd);
    const view = Math.atan2(fwd.x, -fwd.z), { body } = craft, north = world.north;
    const target = s.waypoint ?? world.field.target, bearing = (x: number, z: number): number => (Math.atan2(x - body.position.x, body.position.z - z) - north) / DEG;
    this.compass.update((view - north) / DEG, {
      waypoint: s.waypoint ? bearing(s.waypoint.x, s.waypoint.z) : null,
      target: bearing(world.field.target.x, world.field.target.z),
      // Where the wind comes from, as in a forecast.
      wind: Math.hypot(s.wind.x, s.wind.z) > 0.3 ? (Math.atan2(-s.wind.x, s.wind.z) - north) / DEG : null,
    });

    this.refresh -= dt;
    if (this.refresh > 0) return;
    this.refresh = 0.12;
    if (now !== 'touch') this.report(s);
    const u = prefs.units;
    this.set('speed', units.speed(craft.grounded || craft.attached ? body.velocity.length() : body.airspeed, u));
    this.set('vario', units.climb(craft.attached ? 0 : s.vario, u));
    this.set('agl', units.height(Math.max(0, s.agl - craft.gear.height), u));
    this.set('altitude', units.height(body.position.y, u));
    this.gauge(craft.gauge);
    const g = Math.hypot(body.velocity.x, body.velocity.z) / Math.max(-s.vario, 0.01);
    if (!craft.gauge) this.set('glide', [craft.grounded || craft.attached ? '–' : s.vario > -0.1 || g > 99 ? '∞' : g.toFixed(g < 10 ? 1 : 0), '']);
    const v = this.cells.get('vario')!.root;
    v.classList.toggle('up', s.vario > 0.3);
    v.classList.toggle('sink', s.vario < -3.5);

    this.goal.classList.toggle('set', !!s.waypoint);
    const goal = t(s.waypoint ? 'hud.waypoint' : 'hud.target');
    if (this.goal.title !== goal) { this.goal.title = goal; this.goal.setAttribute('aria-label', `${goal}. ${t('hud.map')}`); }
    const dx = target.x - body.position.x, dz = target.z - body.position.z;
    this.turn(this.targetArrow, Math.atan2(dx, -dz) - view);
    this.targetText.textContent = units.distance(Math.hypot(dx, dz), u).join(' ');
    this.turn(this.windArrow, Math.atan2(s.wind.x, -s.wind.z) - view);
    this.windText.textContent = units.speed(Math.hypot(s.wind.x, s.wind.z), u).join(' ');
  }

  private report(s: Session): void {
    const parts = [t(this.free ? 'mode.free' : 'mode.assisted')];
    for (const d of this.defs) {
      const v = s.controls.get(d.id);
      if (d.widget === 'toggle' && v > 0.5) parts.push(t(d.label));
      else if (d.widget === 'vslider' && !d.spring && (d.id === 'throttle' || Math.abs(v - (d.neutral ?? 0)) > 0.02)) parts.push(`${t(d.label)} ${d.step ? Math.round(v) : `${Math.round(v * 100)} %`}`);
    }
    const text = parts.join(' · ');
    if (this.readout.textContent !== text) this.readout.textContent = text;
  }

  /** Some crafts show something more useful than the glide ratio. */
  private gauge(g: Gauge | null | undefined): void {
    const { root } = this.cells.get('glide')!, name = root.querySelector('span')!.firstChild!, label = `${t(g ? g.label : 'hud.glide')} `;
    if (name.textContent !== label) name.textContent = label;
    if (g) this.set('glide', [Math.round(g.value).toString(), g.unit]);
  }

  private set(id: string, [value, unit]: [string, string]): void {
    const c = this.cells.get(id)!;
    if (c.value.textContent !== value) c.value.textContent = value;
    if (c.unit.textContent !== unit) c.unit.textContent = unit;
  }

  private turn(el: SVGElement, angle: number): void { el.style.transform = `rotate(${angle.toFixed(3)}rad)`; }

  /** Part of the screen height covered by the bottom panel, 0..1. */
  get coverage(): number { return this.bottom.offsetHeight / Math.max(1, this.element.offsetHeight); }
}
