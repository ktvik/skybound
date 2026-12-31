"""Points of interest, as [name, e, n, height of the label over the ground, kind] (dm from the centre): those in `map.toml` first,
then OpenStreetMap, then the topographic map. The kinds are those of src/maps/common/poi.ts."""
import glob, math
import xml.etree.ElementTree as ET
from pyproj import Transformer
from names import spots

OSM = [('man_made', 'lighthouse', 'lighthouse'), ('amenity', 'place_of_worship', 'church'), ('building', 'church', 'church'), ('waterway', 'waterfall', 'waterfall'), ('tourism', 'museum', 'museum'), ('tourism', 'gallery', 'museum'),
       ('tourism', 'viewpoint', 'view'), ('tourism', 'alpine_hut', 'hut'), ('tourism', 'wilderness_hut', 'hut'), ('tourism', 'hotel', 'hotel'), ('tourism', 'hostel', 'hotel'), ('tourism', 'camp_site', 'camp'), ('tourism', 'attraction', 'sight'),
       ('historic', 'memorial', 'sight'), ('historic', 'monument', 'sight'), ('historic', 'archaeological_site', 'sight'), ('historic', 'ruins', 'sight'), ('amenity', 'school', 'school'), ('amenity', 'university', 'school'), ('amenity', 'ferry_terminal', 'harbour'),
       ('leisure', 'marina', 'harbour'), ('amenity', 'townhall', 'sight'), ('leisure', 'sports_centre', 'sport'), ('aeroway', 'aerodrome', 'airfield'), ('natural', 'peak', 'peak'), ('landuse', 'winter_sports', 'ski')]
N50 = {'kirke': 'church', 'fyrstasjon': 'lighthouse', 'turisthytte': 'hut', 'foss': 'waterfall', 'museum': 'museum', 'severdighet': 'sight', 'annenKulturdetalj': 'sight', 'fornøyelsespark': 'sight', 'hotell': 'hotel', 'skole': 'school', 'bru': 'bridge',
       'alpinanlegg': 'ski', 'idrettsanlegg': 'sport', 'flyplass': 'airfield', 'kai': 'harbour'}
UP = {'church': 32, 'lighthouse': 40, 'peak': 16, 'bridge': 40}
geo = Transformer.from_crs(4258, 25833, always_xy=True)


def from_osm(folder, e0, n0):
    where, seen = {}, set()
    for f in sorted(glob.glob(f'{folder}/osm_*.osm')):
        root = ET.parse(f).getroot()
        for k in root.iter('node'): where[k.get('id')] = (float(k.get('lon')), float(k.get('lat')))
        for k in root:
            t = {x.get('k'): x.get('v') for x in k.findall('tag')}
            if 'name' not in t or k.get('id') in seen: continue
            kind = next((c for a, b, c in OSM if t.get(a) == b), None)
            at = [where[k.get('id')]] if k.tag == 'node' else [where[q.get('ref')] for q in k.findall('nd') if q.get('ref') in where]
            if not kind or not at: continue
            seen.add(k.get('id')); e, n = geo.transform(sum(p[0] for p in at) / len(at), sum(p[1] for p in at) / len(at))
            yield t['name'], e - e0, n - n0, kind


def pois(P, folder, half):
    out = []

    def add(name, e, n, up, kind, reach):
        """A thing is taken once, however many maps show it."""
        if max(abs(e), abs(n)) > half: return
        for q in out:
            d = math.hypot(q[1] / 10 - e, q[2] / 10 - n)
            if d < reach and (q[4] == kind or q[0].lower() == name.lower()) or d < 1500 and q[0].lower() == name.lower(): return
        out.append([name, round(e * 10), round(n * 10), up, kind])
    for name, e, n, up, *kind in P.get('pois', []): add(name, e - P['e'], n - P['n'], up, *(kind or ['sight']), 0)
    for name, e, n, kind in from_osm(folder, P['e'], P['n']): add(name, e, n, UP.get(kind, 22), kind, 120)
    for name, kind, e, n in spots(folder, P['e'], P['n'], half, N50): add(name, e, n, UP.get(kind, 22), kind, 300)
    return out
