"""Independent deterministic floor-plan checks on saved candidate geometry (design heuristics, NOT regulations).
usage: python plancheck.py <json> [<json> ...]
"""
import collections, json, math, sys

HAB = {'bedroom', 'livingRoom', 'living', 'kitchen', 'diningRoom', 'dining', 'study'}
PRIVATE = {'bedroom', 'bathroom', 'toilet'}
CIRC = {'hallway', 'foyer', 'circulation', 'corridor'}
ENTRY_OK = CIRC | {'livingRoom', 'living', 'porch', 'verandah'}
MIN_DOOR, MIN_CORRIDOR = 0.75, 0.9  # design preferences used only to flag oddities


def pip(pt, poly):
    x, y = pt; inside = False
    for i in range(len(poly) - 1 if poly[0] == poly[-1] else len(poly)):
        a = poly[i]; b = poly[(i + 1) % len(poly)]
        if (a['y'] > y) != (b['y'] > y) and x < (b['x'] - a['x']) * (y - a['y']) / (b['y'] - a['y']) + a['x']:
            inside = not inside
    return inside


def bbox(poly):
    xs = [p['x'] for p in poly]; ys = [p['y'] for p in poly]
    return min(xs), min(ys), max(xs), max(ys)


def overlap_area(a, b, step=0.1):
    ax0, ay0, ax1, ay1 = bbox(a['polygon']); bx0, by0, bx1, by1 = bbox(b['polygon'])
    x0, y0, x1, y1 = max(ax0, bx0), max(ay0, by0), min(ax1, bx1), min(ay1, by1)
    if x1 - x0 < 0.05 or y1 - y0 < 0.05: return 0.0
    n = 0; x = x0 + step / 2
    while x < x1:
        y = y0 + step / 2
        while y < y1:
            if pip((x, y), a['polygon']) and pip((x, y), b['polygon']): n += 1
            y += step
        x += step
    return n * step * step


def check_floor(f, level, ground_rooms_info):
    errs, warns = [], []
    rooms = {r['id']: r for r in f['rooms']}
    walls = {w['id']: w for w in f['walls']}
    owners = collections.defaultdict(list)
    for r in f['rooms']:
        for w in r['wallIds']:
            if w not in walls: errs.append(f"room {r['name']} references missing wall")
            owners[w].append(r['id'])
    for w in walls:
        if not owners[w]: errs.append('orphan wall (belongs to no room)')
        if len(owners[w]) > 2: errs.append('wall shared by >2 rooms')
    # no overlapping rooms
    rl = f['rooms']
    for i in range(len(rl)):
        for j in range(i + 1, len(rl)):
            a = overlap_area(rl[i], rl[j])
            if a > 0.05: errs.append(f"rooms overlap {rl[i]['name']}/{rl[j]['name']} {a:.2f} m2")
    adj = collections.defaultdict(set); entrance = []; win = collections.defaultdict(int)
    swings = collections.defaultdict(list)
    for o in f['openings']:
        w = walls.get(o['wallId'])
        if not w: errs.append('opening on missing wall'); continue
        L = math.dist((w['start']['x'], w['start']['y']), (w['end']['x'], w['end']['y']))
        if o['offset'] < -1e-6 or o['offset'] + o['width'] > L + 1e-6: errs.append('opening exceeds wall length')
        ow = owners[o['wallId']]
        if o['type'] == 'door':
            if o['width'] < MIN_DOOR: warns.append(f"door width {o['width']} < {MIN_DOOR}")
            if len(ow) == 2: adj[ow[0]].add(ow[1]); adj[ow[1]].add(ow[0])
            elif len(ow) == 1: entrance.append(ow[0])
            else: errs.append('door on wall belonging to no room')
        else:
            if len(ow) == 1: win[ow[0]] += 1
            elif len(ow) == 2: errs.append('window on interior wall')
    # overlapping openings on same wall
    byw = collections.defaultdict(list)
    for o in f['openings']: byw[o['wallId']].append(o)
    for ws, ol in byw.items():
        ol.sort(key=lambda o: o['offset'])
        for a, b in zip(ol, ol[1:]):
            if a['offset'] + a['width'] > b['offset'] + 1e-6: errs.append('openings overlap on a wall')
    seeds = list(entrance) if level == 0 else [r['id'] for r in f['rooms'] if r['type'] in ('staircase', 'stairs')]
    if level == 0 and not entrance: errs.append('no entrance door on ground floor')
    seen = set(seeds); q = list(seeds)
    while q:
        a = q.pop()
        for b in adj[a]:
            if b not in seen: seen.add(b); q.append(b)
    for r in f['rooms']:
        if r['id'] not in seen and r['type'] not in ('staircase', 'stairs'):
            errs.append(f"{r['name']} not reachable by doors from {'the entrance' if level == 0 else 'the staircase'}")
    for r in f['rooms']:
        if r['type'] in HAB and win[r['id']] == 0: errs.append(f"{r['name']} (habitable) has no exterior window")
    # entrance placement
    for e in entrance:
        if level == 0 and rooms[e]['type'] not in ENTRY_OK:
            errs.append(f"entrance opens into {rooms[e]['name']} ({rooms[e]['type']}), not a circulation/living space")
    # adjacency heuristics
    types = {r['id']: r['type'] for r in f['rooms']}
    def touches(a, b):
        return any(set(rooms[a]['wallIds']) & set(rooms[b]['wallIds']) for _ in [0])
    for r in f['rooms']:
        t = r['type']
        if t == 'kitchen':
            ok = any(types[n] in ('diningRoom', 'dining', 'livingRoom', 'living') for n in adj[r['id']]) or any(
                types[o] in ('diningRoom', 'dining', 'livingRoom', 'living') and touches(r['id'], o) for o in rooms if o != r['id'])
            if not ok: warns.append('kitchen not next to dining/living')
        if t in ('bathroom', 'toilet'):
            for n in adj[r['id']]:
                if types[n] in ('kitchen', 'diningRoom', 'dining'): errs.append(f"{r['name']} opens directly onto {rooms[n]['name']}")
        if t == 'bedroom':
            for n in adj[r['id']]:
                if types[n] == 'bedroom': warns.append(f"{r['name']} opens through another bedroom")
        if t in CIRC:
            xs0, ys0, xs1, ys1 = bbox(r['polygon'])
            if min(xs1 - xs0, ys1 - ys0) < MIN_CORRIDOR: warns.append(f"{r['name']} narrower than {MIN_CORRIDOR} m")
    return errs, warns


def main():
    total = collections.Counter()
    for path in sys.argv[1:]:
        d = json.load(open(path))
        print('==', path.split('/')[-1].split('\\')[-1], d['algorithmVersion'])
        for c in d['candidates']:
            allerr, allwarn = [], []
            for f in c['geometry']['floors']:
                e, w = check_floor(f, f['level'], None)
                allerr += [f"L{f['level']}: {x}" for x in e]; allwarn += [f"L{f['level']}: {x}" for x in w]
            codes = [x['code'] for x in c['validation']['diagnostics']]
            tag = 'PASS' if not allerr else 'FAIL'
            total[tag] += 1
            print(f"  cand#{c['ordinal']} rank {c['rank']} {tag} errors={len(allerr)} warnings={len(allwarn)} engineFlags={[x for x in codes if x in ('ENTRANCE_NOT_ROAD_FACING','FURNITURE_LAYOUT_INCOMPLETE','ROOM_PROPORTION_ELONGATED')]}")
            for x in allerr: print('     ERR ', x)
            for x in allwarn[:6]: print('     warn', x)
    print('TOTAL', dict(total))


main()
