"""Prepares CC0 Poly Haven sources: detail/normal tiles, sky panoramas and sky metadata.
Usage: python3 build_textures.py SOURCE_ROOT OUT_DIR"""
import sys, os, json, cv2, numpy as np
src, out = sys.argv[1:3]
os.makedirs(out + '/terrain', exist_ok=True); os.makedirs(out + '/sky', exist_ok=True)
LAYERS = [  # order matters: matches LAYER ids in src/world/terrainMaterial.ts
    ('grass', 't5/sparse_grass'), ('forest', 't2/forrest_ground_01'), ('rock', 'st1/aerial_rocks_02'),
    ('cliff', 'st1/cliff_side'), ('snow', 't5/snow_02'), ('sand', 't5/sand_01'), ('soil', 't2/farm_soil')]
for name, path in LAYERS:
    n = os.path.basename(path)
    d = cv2.imread(f'{src}/{path}/1k/{n}_diff_1k.jpg'); m = cv2.imread(f'{src}/{path}/1k/{n}_nor_gl_1k.jpg')
    d = cv2.resize(d, (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32)
    # Normalise to a mid-grey mean so each landscape can tint the layer with its own palette.
    lum = d @ np.array([.114, .587, .299], np.float32)
    low = cv2.GaussianBlur(np.tile(lum, (3, 3)), (0, 0), 60)[512:1024, 512:1024]
    d = d / d.mean((0, 1), keepdims=True) * (0.7 * lum.mean() / low + .3)[..., None] * 118
    # Keep only a hint of hue variation; hue comes from the palette.
    g = d @ np.array([.114, .587, .299], np.float32); d = g[..., None] * .72 + d * .28
    cv2.imwrite(f'{out}/terrain/{name}_d.jpg', np.clip(d, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 80])
    cv2.imwrite(f'{out}/terrain/{name}_n.jpg', cv2.resize(m, (512, 512), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 78])
SKIES = [('cumulus', 'kloofendal_48d_partly_cloudy_puresky'), ('clear', 'kloofendal_43d_clear_puresky'),
         ('golden', 'kloppenheim_06_puresky'), ('sunset', 'belfast_sunset_puresky'), ('misty', 'kloofendal_misty_morning_puresky')]
meta = {}
for name, n in SKIES:
    h = cv2.imread(f'{src}/sky/{n}/{n}_2k.hdr', cv2.IMREAD_UNCHANGED)[:, :, ::-1]
    H, W, _ = h.shape
    lum = h @ np.array([.2126, .7152, .0722], np.float32)
    b = cv2.GaussianBlur(lum, (0, 0), 4)[:H // 2 + 6]
    y, x = np.unravel_index(np.argmax(b), b.shape)
    up = h[:H // 2]
    scale = dict(cumulus=.4, clear=.34, golden=.5, sunset=.5, misty=.62)[name] / np.percentile(lum[:H // 2], 55)
    def tm(c):
        c = np.maximum(c * scale, 0); c = c * (1 + c / 9) / (1 + c * .78)
        return np.where(c < .0031308, c * 12.92, 1.055 * np.power(np.clip(c, 0, 1), 1 / 2.4) - .055)
    img = (np.clip(tm(up), 0, 1) * 255).astype(np.uint8)
    # A little extra saturation counters the flat look of the tone curve.
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV).astype(np.float32); hsv[..., 1] = np.clip(hsv[..., 1] * 1.25, 0, 255)
    img = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)
    cv2.imwrite(f'{out}/sky/{name}.jpg', img[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, 86])
    hz = tm(h[int(H * .455):int(H * .485)]).mean((0, 1)); zen = tm(h[:int(H * .2)]).mean((0, 1))
    sun = h[max(0, y - 3):y + 4, max(0, x - 3):x + 4].reshape(-1, 3).mean(0)
    meta[name] = dict(sunU=round(x / W, 4), sunElevation=round(90 - 180 * y / H, 2), sunColor=[round(float(v), 3) for v in sun / sun.max()],
                      sunPeak=round(float(sun.max() * scale), 1), horizon=[round(float(v), 3) for v in hz], zenith=[round(float(v), 3) for v in zen])
    print(name, meta[name])
json.dump(meta, open(out + '/sky/meta.json', 'w'), indent=1)
