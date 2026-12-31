"""The mapped areas: what `map.toml` in each folder of src/maps says."""
import glob, os, tomllib

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
FOLDER = os.path.join(ROOT, 'src', 'maps')
PACKS = os.path.join(ROOT, 'public', 'maps')
WHOLE = os.path.join(ROOT, 'packs')      # whole maps that are cut into squares before the game gets them
WIDE, WIDE_N = 98304, 1024      # surroundings: side in m, and points along it


def read(name):
    with open(os.path.join(FOLDER, name, 'map.toml'), 'rb') as f: return tomllib.load(f)


def every(): return sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(FOLDER, '*', 'map.toml')))


def grid(p):
    """Detailed area, cell of the ground the game gets, and cell of the raw scan, m. The ratio of the last two is always 4."""
    return p.get('side', 16384), p.get('cell', 8), p.get('fine', 2)


def pack(name):
    """Where the whole map is kept. One with `tiles = true` is cut up by tiles.py afterwards."""
    return os.path.join(WHOLE if read(name).get('tiles') else PACKS, f'{name}.bin')
