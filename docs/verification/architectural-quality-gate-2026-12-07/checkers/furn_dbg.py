import json, math, sys
sys.path.insert(0, '.')
from shapely.geometry import Polygon, box
from app.geometry.furniture_v3 import _door_zones, _box
base = '/mnt/c/Users/kogul/AppData/Local/Temp/claude/s/224683267200/scratchpad/api-capture/'
g = json.load(open(base + 'c18.json'))['geometry']
fl = g['floors'][0]
walls = {w['id']: w for w in fl['walls']}
for sp in fl['spaces']:
    if sp['name'] != 'Living room': continue
    print('space', sp['name'], sp['id'][:8], 'wallIds', len(sp['wallIds']))
    for o in fl['openings']:
        if o['kind'] != 'door' or o['wallId'] not in sp['wallIds']: continue
        w = walls[o['wallId']]
        print(' door', o['typeMark'], o['id'][:8], 'wall', (w['start']['x'], w['start']['y'], w['end']['x'], w['end']['y']), 'off', o['offsetM'], 'w', o['widthM'], 'swing', o['swing'] and (o['swing']['intoSpaceId'][:8], o['swing']['hingeAtOffsetStart']))
    for oid, zone, here in _door_zones(fl, walls, sp):
        print(' engine zone', oid[:8], 'swings_here', here, [round(v, 2) for v in zone.bounds] if not zone.is_empty else 'EMPTY')
    for f in fl['furniture']:
        if f['spaceId'] == sp['id'] and f['item'] in ('sofa',):
            print(' sofa', f['x0'], f['y0'], f['x1'], f['y1'])
