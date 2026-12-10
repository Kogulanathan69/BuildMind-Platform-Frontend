"""Proof (scratch, no repo change): is the engine validator blind because it measures opening offsets from min(start,end)?"""
import json, collections, sys
sys.path.insert(0, '.')
from shapely.geometry import Polygon, box
import app.geometry.furniture_v3 as fv
base = '/mnt/c/Users/kogul/AppData/Local/Temp/claude/s/224683267200/scratchpad/api-capture/'

def start_based(floor, walls, space):
    poly = Polygon([(p["x"], p["y"]) for p in space["polygon"]]); out = []
    for o in floor["openings"]:
        if o["kind"] != "door" or o["wallId"] not in space["wallIds"]: continue
        w = walls[o["wallId"]]; sx, sy, ex, ey = w["start"]["x"], w["start"]["y"], w["end"]["x"], w["end"]["y"]
        horizontal = abs(sy - ey) < 1e-9
        d = 1 if (ex - sx if horizontal else ey - sy) > 0 else -1          # walk direction from wall.start
        a = (sx if horizontal else sy) + d * o["offsetM"]; b = a + d * o["widthM"]; lo, hi = min(a, b), max(a, b)
        here = bool(o["swing"]) and o["swing"]["intoSpaceId"] == space["id"]; depth = o["widthM"] if here else fv.PASSAGE_M
        if horizontal:
            zone = box(lo, sy, hi, sy + depth) if poly.centroid.y > sy else box(lo, sy - depth, hi, sy)
        else:
            zone = box(sx, lo, sx + depth, hi) if poly.centroid.x > sx else box(sx - depth, lo, sx, hi)
        out.append((o["id"], zone.intersection(poly), here))
    return out

for tag, rev in (('irregular', 'c18'), ('rect', 'c35')):
    g = json.load(open(base + rev + '.json'))['geometry']
    rev_doors = 0; doors = 0
    for fl in g['floors']:
        walls = {w['id']: w for w in fl['walls']}
        for o in fl['openings']:
            if o['kind'] != 'door': continue
            w = walls[o['wallId']]; doors += 1
            rev_doors += (w['end']['x'] - w['start']['x'] < 0) if abs(w['start']['y'] - w['end']['y']) < 1e-9 else (w['end']['y'] - w['start']['y'] < 0)
    before = fv.validate_furniture(g)
    orig = fv._door_zones; fv._door_zones = start_based
    after = fv.validate_furniture(g); fv._door_zones = orig
    c = lambda r: dict(collections.Counter(i['code'] for i in r['issues']))
    print(f"{tag}: doors={doors} on reversed walls={rev_doors} | engine as shipped: {c(before) or 'no issues'} | offsets measured from wall.start: {c(after) or 'no issues'}")
