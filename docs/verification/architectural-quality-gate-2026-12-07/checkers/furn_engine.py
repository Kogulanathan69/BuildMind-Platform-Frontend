import json, collections, sys
sys.path.insert(0, '.')
from app.geometry.furniture_v3 import validate_furniture
base = '/mnt/c/Users/kogul/AppData/Local/Temp/claude/s/224683267200/scratchpad/api-capture/'
for tag, rev in (('irregular', 'c18'), ('rect', 'c35')):
    g = json.load(open(base + rev + '.json'))['geometry']
    r = validate_furniture(g)
    c = collections.Counter(i['code'] for i in r['issues'])
    print(tag, 'issues:', dict(c), 'keys:', [k for k in r if k != 'issues'])
    for i in r['issues'][:12]:
        print('   ', i['code'], i['spaceName'], i['item'], i['detail'])
    emb = g.get('validation') or g.get('furnitureValidation')
    print('   embedded in revision:', json.dumps(emb)[:300] if emb else 'none')
