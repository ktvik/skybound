"""Brings take-offs, place names, points of interest, single trees, bus routes and stations of a finished map up to date without building it anew:

    python3 refresh.py /path/to/cache egersund voss ...
"""
import json, struct, sys, zlib
from maps import pack, read
from names import names
from pois import pois
from survey import survey
from transit import transit


def trees(P): return [[round((e - P['e']) * 10), round((n - P['n']) * 10), round(h * 10)] for e, n, h in P.get('trees', [])]


if __name__ == '__main__':
    cache = sys.argv[1]
    for name in sys.argv[2:]:
        path = pack(name); P = read(name)
        b = zlib.decompress(open(path, 'rb').read()); size = struct.unpack('<I', b[:4])[0]; head = json.loads(b[4:4 + size])
        raw, half = f'{cache}/{name}', head['planes'][0]['side'] / 2
        head['names'] = names(raw, P['e'], P['n'], half); head['pois'] = pois(P, raw, half - 700); head['trees'] = trees(P); transit(P, raw, head); survey(name, cache)
        j = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
        with open(path, 'wb') as f: f.write(zlib.compress(struct.pack('<I', len(j)) + j + b[4 + size:], 9))
        if P.get('tiles'):
            from tiles import cut
            cut(name)
        print(name, len(head['names']), 'names,', len(head['pois']), 'points of interest')
