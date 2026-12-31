/**
 * Starts new content from something that already works, so there are no templates to fall behind.
 *
 *   npm run new                               lists the kinds and what there is of each
 *   npm run new -- boat pilotboat             copies the usual example of its kind
 *   npm run new -- boat pilotboat ferry       copies the one you name
 *   npm run new -- landmark loen/bridge       a building or structure on a mapped area
 *   npm run new -- map lysebotn 24500 6592300 59.05 6.65 "1133_Strand"
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), src = join(root, 'src');

/** Where each kind lives and what to copy. A folder holds an index.ts and its own texts; a file stands alone. */
const KINDS = {
  boat: { at: 'models/boats', from: 'snekke', next: 'Change the hull, the model, and `cruise` and `moored`, which decide where it is seen.' },
  carrier: { at: 'models/ropeways', from: 'chair', next: 'Name it as `body` of a ropeway in the index.ts of a map.' },
  train: { at: 'models/trains', from: 'class72', next: 'Name it as `vehicle` of a line in the timetable.ts of a map; `roams` lets it run in made-up country.' },
  bus: { at: 'models/buses', from: 'skyss', next: 'Name it as `vehicle` of a line in the timetable.ts of a map.' },
  craft: { at: 'crafts', from: 'hangglider', folder: true, next: 'Shape in model/, flying qualities in craft.ts, choices in index.ts.' },
  launch: { at: 'launches', from: 'cliff', folder: true, next: 'Add its id to `launches` of the crafts and take-offs that may use it.' },
  near: { at: 'landscapes/near', from: 'hills', folder: true, next: 'Change height() and surface().' },
  horizon: { at: 'landscapes/horizon', from: 'hills', folder: true, next: 'Change height() and surface().' },
  prop: { at: 'world/props/kinds', from: 'boulder', next: 'geometry() comes from a file in models/; place() decides where it stands.' },
  scenery: { at: 'world/scenery/kinds', from: 'tanks', next: 'What the maps have. Draw it with a file in models/.' },
  traffic: { at: 'world/traffic/kinds', from: 'tractors', next: 'What moves everywhere. Draw it with a file in models/.' },
  landmark: { at: 'maps', from: 'varbergMast', next: 'Give its position in UTM 33N (e, n), its course and its shape.' },
};

const fail = (text) => { console.error(text); process.exit(1); };
const camel = (id) => id.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const what = (k) => {
  if (k.at === 'maps') return readdirSync(join(src, 'maps')).flatMap((m) => (existsSync(join(src, 'maps', m, 'landmarks')) ? readdirSync(join(src, 'maps', m, 'landmarks')).map((f) => `${m}/${f.replace('.ts', '')}`) : []));
  return readdirSync(join(src, k.at)).filter((f) => (k.folder ? existsSync(join(src, k.at, f, 'index.ts')) : f.endsWith('.ts') && f !== 'index.ts')).map((f) => f.replace('.ts', ''));
};

/** Gives a copy its own id, name and place in the menu. */
function rename(path, from, to, order) {
  let s = readFileSync(path, 'utf8');
  if (path.endsWith('.json')) {
    const texts = Object.entries(JSON.parse(s)).filter(([k]) => k.split('.').includes(from));
    s = JSON.stringify(Object.fromEntries(texts.map(([k, v]) => [k.split('.').map((p) => (p === from ? to : p)).join('.'), /name$|landscape/.test(k) ? to : v])), null, 2) + '\n';
  } else {
    s = s.replace(new RegExp(`(\\bid: ')${from}'`, 'g'), `$1${to}'`).replace(new RegExp(`(\\bconst |export default )${from}\\b`, 'g'), `$1${camel(to)}`);
    if (order) s = s.replace(/\border: \d+/, `order: ${order}`);
  }
  writeFileSync(path, s);
}
const lastOrder = (dir) => Math.max(0, ...files(dir).filter((f) => f.endsWith('.ts')).map((f) => Number(readFileSync(f, 'utf8').match(/\border: (\d+)/)?.[1] ?? 0)));

const MAP_TOML = (e, n, lat, lon, n50) => `# What to fetch and build for this map: see tools/maps. Positions are EUREF89 / UTM 33N unless told otherwise.

# Centre of the map.
e = ${e}
n = ${n}
lat = ${lat}
lon = ${lon}

# Municipalities to fetch the topographic map of (number_Name, as in the file names of Kartverket).
n50 = [${n50.map((k) => `"${k}"`).join(', ')}]

# Half side of the square round the centre to fetch from OpenStreetMap.
core = 2500

# Take-offs. \`heading\` is the true course away from the start, \`launches\` the ways to leave (folders of src/launches).
# \`python3 tools/maps/scout.py\` helps to find slopes, edges and fields.
[[sites]]
id = "ID"
launches = ["planeDrop", "meadow"]
e = ${e}
n = ${n}
heading = 0
landing = { e = ${e}, n = ${n} }
`;

const [kind, id, ...rest] = process.argv.slice(2);
if (!kind) {
  console.log('npm run new -- <kind> <id> [copy of]\n');
  for (const [name, k] of Object.entries(KINDS)) console.log(`${name.padEnd(9)} src/${k.at}\n          ${what(k).join(', ')}`);
  console.log('map       src/maps          npm run new -- map <id> <e> <n> <lat> <lon> <municipality>...\nlanguage  src/i18n/locales  npm run new -- language <code>');
  process.exit();
}
if (!id || !/^[a-z][\w/-]*$/i.test(id)) fail('Give it an id: letters and digits, as in "pilotboat".');

if (kind === 'map') {
  const [e, n, lat, lon, ...n50] = rest, dir = join(src, 'maps', id);
  if (!n50.length) fail('npm run new -- map <id> <e> <n> <lat> <lon> <municipality>...   (UTM 33N, degrees, "1133_Strand")');
  if (existsSync(dir)) fail(`${id} is there already`);
  mkdirSync(join(dir, 'locales'), { recursive: true });
  writeFileSync(join(dir, 'map.toml'), MAP_TOML(e, n, lat, lon, n50).replace('"ID"', `"${id}Field"`));
  writeFileSync(join(dir, 'index.ts'), `import { nordic } from '@/landscapes/common/palettes';\nimport type { MapLook } from '../types';\n\nconst look: MapLook = {\n  order: ${lastOrder(join(src, 'maps')) + 10},\n  palette: { ...nordic }, trees: [0.2, 0.2, 0.2, 0.4, 0], birch: 500, bare: 1000, valley: 5, snowline: 1500,\n};\nexport default look;\n`);
  for (const l of ['no', 'en']) writeFileSync(join(dir, 'locales', `${l}.json`), JSON.stringify({ [`place.${id}`]: id, [`site.${id}Field`]: id }, null, 2) + '\n');
  console.log(`src/maps/${id} is ready to be filled in. Then, with a folder for raw data:\n  cd tools/maps && python3 fetch.py ${id} <raw> && python3 build.py ${id} <raw>\nIt is in the menu once survey.json is written.`);
} else if (kind === 'language') {
  const path = join(src, 'i18n/locales', `${id}.json`);
  if (existsSync(path)) fail(`${id} is there already`);
  const all = files(src).filter((f) => /locales[\\/]en\.json$/.test(f)).reduce((o, f) => Object.assign(o, JSON.parse(readFileSync(f, 'utf8'))), {});
  writeFileSync(path, JSON.stringify(all, null, 2) + '\n');
  console.log(`Translate ${relative(root, path)}: every text of the game, in English for now.`);
} else {
  const k = KINDS[kind] ?? fail(`Unknown kind "${kind}". npm run new lists them.`);
  let name = id, from = rest[0] ?? k.from, dir = join(src, k.at), source = dir;
  if (kind === 'landmark') {
    const [map, n] = id.split('/'), [m2, f2] = from.includes('/') ? from.split('/') : ['egersund', from];
    if (!n || !existsSync(join(dir, map))) fail('npm run new -- landmark <map>/<id>');
    source = join(dir, m2, 'landmarks'); dir = join(dir, map, 'landmarks'); name = n; from = f2;
    mkdirSync(dir, { recursive: true });
  }
  const end = k.folder ? '' : '.ts', a = join(source, from + end), b = join(dir, name + end);
  if (!existsSync(a)) fail(`Nothing called ${from}. There is: ${what(k).join(', ')}`);
  if (existsSync(b)) fail(`${id} is there already`);
  const order = kind === 'landmark' ? 0 : lastOrder(dir) + 10;
  cpSync(a, b, { recursive: true });
  for (const f of k.folder ? files(b) : [b]) rename(f, from, name, f.endsWith('index.ts') || !k.folder ? order : 0);
  console.log(`${relative(root, b)}, a copy of ${from}. It is in the game already.\n${k.next}`);
}
