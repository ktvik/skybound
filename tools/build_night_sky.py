"""Builds src/assets/sky from: the ESO/S. Brunier panorama (eso0932a), d3-celestial's stars.8.json, and NASA's CGI Moon Kit maps.
usage: build_night_sky.py panorama.jpg stars.8.json moon_color.jpg moon_height.jpg"""
import base64, json, struct, sys
import cv2, numpy as np
pano, stars, colour, height = sys.argv[1:5]
out = 'src/assets/sky/'

# Milky Way: the glow alone. Stars are taken out, since the game draws every one of them as a point of its own.
img = cv2.imread(pano); H, W = img.shape[:2]
wide = np.concatenate([img[:, -64:], img, img[:, :64]], 1)
fine, coarse = cv2.medianBlur(wide, 7), cv2.medianBlur(wide, 41)
spots = (fine.max(2).astype(int) - coarse.max(2) > 34).astype(np.uint8)
spots = cv2.dilate(spots, np.ones((9, 9), np.uint8))
# Keep the bright structure along the band; only lone blobs well away from it are stars.
lat = np.abs(np.arange(H) / H - .5) * 180
spots[lat < 14] = 0
soft = cv2.GaussianBlur(spots.astype(np.float32), (0, 0), 3)[..., None]
glow = fine * (1 - soft) + coarse * soft
# Towards the poles of the map everything is smeared sideways: blur along with it.
rough = cv2.GaussianBlur(cv2.medianBlur(glow.astype(np.uint8), 15), (0, 0), 14)
k = np.clip((lat - 38) / 22, 0, 1)[:, None, None]
glow = cv2.GaussianBlur(glow.astype(np.float32) * (1 - k) + rough * k, (0, 0), .8)[:, 64:-64]
floor = np.percentile(glow[lat > 60], 60, axis=(0, 1))
glow = np.clip(glow - floor, 0, 255) * 255 / (255 - floor)
cv2.imwrite(out + 'milkyway.jpg', cv2.resize(glow, (2048, 1024), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 84])

rows = []
for f in json.load(open(stars))['features']:
    mag, (ra, dec) = f['properties']['mag'], f['geometry']['coordinates']
    if mag > 7.5: continue
    try: bv = float(f['properties']['bv'])
    except ValueError: bv = .6
    rows.append((mag, struct.pack('<HhBB', round((ra % 360) / 360 * 65535), round(dec / 90 * 32767), int(np.clip(round((mag + 1.5) * 28), 0, 255)), int(np.clip(round((bv + .4) * 100), 0, 255)))))
rows.sort(key=lambda r: r[0])
json.dump({'source': 'd3-celestial (BSD-3-Clause), Hipparcos stars to magnitude 7.5', 'data': base64.b64encode(b''.join(r[1] for r in rows)).decode()}, open(out + 'stars.json', 'w'))
print(len(rows), 'stars')

# Moon: longitudes -100..100, all that ever turns our way, wobble included.
for src, name, w in ((colour, 'moon.jpg', 1138), (height, 'moonheight.jpg', 568)):
    m = cv2.imread(src); a = m.shape[1]
    m = cv2.resize(m[:, round(a * 80 / 360):round(a * 280 / 360)], (w, w * 180 // 200), interpolation=cv2.INTER_AREA if a > w * 2 else cv2.INTER_LINEAR)
    if 'height' in name: m = m[..., 0]
    cv2.imwrite(out + name, m, [cv2.IMWRITE_JPEG_QUALITY, 86])
