"""What timetables need of a map: bus routes along its roads, sidings and platforms of its stations, and names for its ferries.

The times are in src/maps/<map>/timetable.ts; here is only where things run. Positions in dm from the centre."""
import glob, heapq, math
import xml.etree.ElementTree as ET
from pyproj import Transformer

geo = Transformer.from_crs(4258, 25833, always_xy=True)
dm = lambda p: [[round(v[k] * 10) for v in p] for k in (0, 1)]
gap = lambda a, b: math.hypot(a[0] - b[0], a[1] - b[1])


def ways(folder, P):
    """Every way of OpenStreetMap that has to do with stations: id, tags and points from the centre."""
    seen = {}
    for f in sorted(glob.glob(f'{folder}/osm_*.osm')):
        root = ET.parse(f).getroot(); at = {k.get('id'): (float(k.get('lon')), float(k.get('lat'))) for k in root.iter('node')}
        for w in root.iter('way'):
            t = {x.get('k'): x.get('v') for x in w.findall('tag')}
            if t.get('railway') not in ('rail', 'platform'): continue
            p = [at[x.get('ref')] for x in w.findall('nd') if x.get('ref') in at]
            if len(p) > 1: seen.setdefault(w.get('id'), (t, [(e - P['e'], n - P['n']) for e, n in zip(*geo.transform(*zip(*p)))]))
    return seen


def stations(folder, P, head):
    """Sidings, with the track numbers given for the stations of `map.toml`, and platforms."""
    where = [(s[2] / 10, s[3] / 10) for s in head['stations'] if s[1] == 'S']; W = ways(folder, P); yard, platforms, used = [], [], set()
    near = lambda p: any(gap(q, s) < 1100 for q in p for s in where)
    for k in P.get('sidings', []):
        line = []
        for i in k['osm']:
            a = W[i][1]; used.add(i)
            if line and gap(a[-1], line[-1]) < gap(a[0], line[-1]): a = a[::-1]
            elif line and min(gap(a[0], line[0]), gap(a[-1], line[0])) < min(gap(a[0], line[-1]), gap(a[-1], line[-1])): line.reverse(); a = a[::-1] if gap(a[-1], line[-1]) < gap(a[0], line[-1]) else a
            line += a[1:] if line else a
        yard.append(dict(p=dm(line), track=k['track'], station=k['station']))
    for i, (t, p) in W.items():
        if i in used or not near(p): continue
        if t['railway'] == 'platform':
            if gap(p[0], p[-1]) < 1 and len(p) > 3: platforms.append(dm(p[:-1]))
        elif t.get('service') and t.get('usage') != 'main': yard.append(dict(p=dm(p)))
    return yard, platforms


def buses(P, head):
    """The shortest way by road between the stops, in the order they are called at."""
    if 'buses' not in P: return []
    nodes, links, grid, tips = [], [], {}, set()
    for r in head['routes']:
        if r['c'] == 'S' and r['k'] == 'track': continue
        e, n = [], []   # a point every few metres, so that side roads find the one they join
        for a, b in zip(zip(*r['p'][:2]), list(zip(*r['p'][:2]))[1:]):
            k = max(1, math.ceil(gap(a, b) / 80)); e += [a[0] + (b[0] - a[0]) * i / k for i in range(k)]; n += [a[1] + (b[1] - a[1]) * i / k for i in range(k)]
        e.append(r['p'][0][-1]); n.append(r['p'][1][-1]); cost = {'E': 1, 'R': 1, 'F': 1.05, 'K': 1.25}.get(r['c'], 2.2); first = len(nodes); tips |= {first, first + len(e) - 1}
        for i in range(len(e)):
            nodes.append((e[i] / 10, n[i] / 10)); links.append([]); k = first + i; grid.setdefault((int(e[i] // 80), int(n[i] // 80)), []).append(k)
            if i:
                d = gap(nodes[k], nodes[k - 1]) * cost; links[k - 1].append((k, d))
                links[k].append((k - 1, d * (6 if r['one'] else 1)))
    around = lambda p, reach: (k for i in range(-reach, reach + 1) for j in range(-reach, reach + 1) for k in grid.get((int(p[0] * 10 // 80) + i, int(p[1] * 10 // 80) + j), []))
    for k, p in enumerate(nodes):   # roads that meet
        end = k in tips   # an end may stop short of a roundabout or a wide road
        for q in around(p, 5 if end else 1):
            d = gap(p, nodes[q])
            if q != k and d < (36 if end else 8): links[k].append((q, d * 2 + 3)); links[q].append((k, d * 2 + 3))
    group = [-1] * len(nodes); size = {}   # yards and drives that hang together with nothing are left out
    for k in range(len(nodes)):
        if group[k] >= 0: continue
        todo = [k]; group[k] = k
        while todo:
            q = todo.pop(); size[k] = size.get(k, 0) + 1
            for j, _ in links[q]:
                if group[j] < 0: group[j] = k; todo.append(j)
    main = max(size, key=size.get); whole = [k for k in range(len(nodes)) if group[k] == main]
    out = []
    for b in P['buses']:
        path, calls = [], []
        spots = [(e - P['e'], n - P['n']) for _, e, n in b['stops']]
        ends = [min(whole, key=lambda k: gap(nodes[k], s)) for s in spots]
        for j, (a, c) in enumerate(zip(ends, ends[1:])):
            best, back, queue = {a: 0}, {}, [(0, a)]
            while queue:
                d, k = heapq.heappop(queue)
                if k == c: break
                if d > best[k]: continue
                for q, w in links[k]:
                    if d + w < best.get(q, 1e9): best[q] = d + w; back[q] = k; heapq.heappush(queue, (d + w, q))
            assert c in back or a == c, (b['id'], b['stops'][j], b['stops'][j + 1], 'no way by road')
            leg = [c]
            while leg[-1] != a: leg.append(back[leg[-1]])
            leg = [nodes[k] for k in reversed(leg)]; calls.append(len(path) - (1 if path else 0)); path += leg[1:] if path else leg
        calls.append(len(path) - 1); keep, index = [], {}
        for k, p in enumerate(path):
            if k in calls or not keep or gap(p, keep[-1]) > 2.5: keep.append(p)
            index[k] = len(keep) - 1
        length = sum(gap(p, q) for p, q in zip(keep, keep[1:])); print('  bus', b['id'], f'{length / 1000:.1f} km,', [round(gap(nodes[e], s)) for e, s in zip(ends, spots)], 'm from the stops')
        out.append(dict(id=b['id'], p=dm(keep), stops=[[s[0], index[k]] for s, k in zip(b['stops'], calls)]))
    return out


def transit(P, folder, head):
    """Adds all of it to the header of a pack."""
    head['yard'], head['platforms'] = stations(folder, P, head); head['buses'] = buses(P, head)
    for f, q in zip(head['ferries'], P.get('ferries', [])):
        for k in ('id', 'names'):
            if k in q: f[k] = q[k]
    return head
