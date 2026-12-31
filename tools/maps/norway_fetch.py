"""Fetches what the coarse map of all of Norway is made of: heights every 128 m, and the N250 map series.

    python3 norway_fetch.py /path/to/cache
"""
import io, os, sys, time, urllib.parse, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import rasterio

BLOCK, CELLS = 65536, 512                        # side of a block, m, and heights along it
WEST, EAST, SOUTH, NORTH = -2, 17, 98, 121       # blocks counted from 0, 0 of UTM zone 33


def get(url, timeout=180):
    for k in range(6):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'skybound-maps/1.0'}), timeout=timeout).read()
        except Exception as x: err = x; time.sleep(2 + 3 * k)
    raise err


def heights(out, i, j):
    path = f'{out}/dtm_{i}_{j}.npy'
    if os.path.exists(path): return
    q = dict(service='WCS', version='1.0.0', request='GetCoverage', coverage='nhm_dtm_topo_25833', crs='EPSG:25833', bbox=f'{i*BLOCK},{j*BLOCK},{(i+1)*BLOCK},{(j+1)*BLOCK}', width=CELLS, height=CELLS, format='GeoTIFF')
    for k in range(5):
        b = get('https://wcs.geonorge.no/skwms1/wcs.hoyde-dtm-nhm-25833?' + urllib.parse.urlencode(q))
        if b[:2] in (b'II', b'MM'): break
        time.sleep(3)
    else: print('no heights', i, j, b[:120]); return
    np.save(path, rasterio.open(io.BytesIO(b)).read(1).astype('f4'))


if __name__ == '__main__':
    out = f'{sys.argv[1]}/norge'; os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(4) as pool: list(pool.map(lambda p: heights(out, *p), [(i, j) for i in range(WEST, EAST + 1) for j in range(SOUTH, NORTH + 1)]))
    print('heights done', flush=True)
    if not os.path.exists(f'{out}/n250.zip'):
        b = get('https://nedlasting.geonorge.no/geonorge/Basisdata/N250Kartdata/GML/Basisdata_0000_Norge_25833_N250Kartdata_GML.zip', 1500)
        open(f'{out}/n250.zip', 'wb').write(b)
    os.makedirs(f'{out}/n250', exist_ok=True)
    with zipfile.ZipFile(f'{out}/n250.zip') as z:
        for f in z.infolist():
            if f.filename.endswith('.gml'):
                with open(f'{out}/n250/{os.path.basename(f.filename)}', 'wb') as o: o.write(z.read(f))
                print(f.filename, f.file_size // 1000000, 'MB', flush=True)
