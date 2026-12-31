"""Packs baked tree frames into one alpha atlas (WebP). Usage: pack_trees.py IN OUT"""
import sys, json, cv2, numpy as np
src, out = sys.argv[1:3]
meta = json.load(open(f'{src}/meta.json')); S = 256
names = list(meta); atlas = np.zeros((S * 4, S * len(names), 4), np.uint8)
for c, n in enumerate(names):
    for r in range(4):
        im = cv2.imread(f'{src}/{n}_{r}.png', cv2.IMREAD_UNCHANGED)
        im = cv2.resize(im, (S - 8, S - 8), interpolation=cv2.INTER_AREA)
        cell = np.zeros((S, S, 4), np.uint8); cell[4:-4, 4:-4] = im
        # Bleed colour into transparent texels so mipmaps have no dark halos.
        rgb = cell[..., :3].astype(np.float32); a = (cell[..., 3:] / 255.).astype(np.float32)
        acc, wt = rgb * a, a.copy()
        for k in (3, 9, 27, 81):
            b, w = cv2.blur(acc, (k, k)), cv2.blur(wt, (k, k))[..., None]
            fill = b / np.maximum(w, 1e-4); m = (wt < .05) & (w > 1e-3)
            acc = np.where(m, fill, acc); wt = np.where(m, 1, wt)
        col = acc / np.maximum(wt, 1e-3)
        cell[..., :3] = np.where(a > .5, cell[..., :3], np.clip(col, 0, 255)); atlas[r * S:(r + 1) * S, c * S:(c + 1) * S] = cell
cv2.imwrite(f'{out}/trees.webp', atlas, [cv2.IMWRITE_WEBP_QUALITY, 82])
json.dump([dict(id=n, **meta[n]) for n in names], open(f'{out}/trees.json', 'w'), indent=1)
bg = np.full_like(atlas[..., :3], 150); al = atlas[..., 3:] / 255.; cv2.imwrite('/tmp/w/atlas.jpg', bg * (1 - al) + atlas[..., :3] * al)
