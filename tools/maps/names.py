"""Place names from Kartverket N50 for the overview map, as [name, kind, e, n] (dm from the centre). See refresh.py for packs that are already built.
"""
import glob, re

KINDS = {
    'town': ('by', 'tettsted', 'tettsteddel', 'bygdelagBygd', 'bydel', 'grend'), 'hamlet': ('boligfelt', 'grendBygdedel', 'gardsgruppe', 'tettbebyggelse', 'industriområde'),
    'peak': ('fjell', 'topp', 'fjellområde', 'fjellkjede', 'høyde', 'nut', 'egg', 'rygg'), 'hill': ('ås', 'haug', 'hei', 'vidde', 'berg', 'li', 'fjellside', 'stup', 'skar'),
    'water': ('vann', 'fjord', 'vikISjø', 'vågISjø', 'sundISjø', 'sund', 'havområde', 'elv', 'innsjø', 'gruppeAvVann', 'foss', 'havn'), 'tarn': ('tjern', 'vik', 'bekk', 'gruppeAvTjern', 'lon'),
    'land': ('øyISjø', 'øy', 'halvøyISjø', 'nesISjø', 'dal', 'dalføre', 'isbre'), 'farm': ('gard', 'bruk', 'navnegard', 'seterStøl', 'holmeISjø'),
}
KIND = {t: k for k, l in KINDS.items() for t in l}


def spots(folder, e0, n0, half, kinds):
    """Names of the wanted types as (name, kind, e, n), m from the centre, each once within some 400 m."""
    seen = set()
    for f in glob.glob(f'{folder}/*N50Stedsnavn_GML.gml'):
        for x in open(f, encoding='utf8').read().split('<gml:featureMember>')[1:]:
            tag = lambda k: (m := re.search(rf'<app:{k}[^>]*>([^<]+)<', x)) and m.group(1).strip()
            kind, text = kinds.get(tag('navneobjekttype') or ''), tag('fulltekst') or tag('streng')
            m = re.search(r'<gml:pos(?:List)?[^>]*>([^<]+)', x)
            if not kind or not m or not text or text.replace(' ', '').isdigit(): continue
            v = [float(q) for q in m.group(1).split()]
            e, n = sum(v[::2]) / len(v[::2]) - e0, sum(v[1::2]) / len(v[1::2]) - n0; key = (text, round(e / 400), round(n / 400))
            if max(abs(e), abs(n)) > half or key in seen: continue
            seen.add(key); yield text, kind, e, n


def names(folder, e0, n0, half): return [[t, k, round(e * 10), round(n * 10)] for t, k, e, n in spots(folder, e0, n0, half, KIND)]
