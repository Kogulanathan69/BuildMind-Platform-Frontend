import json, math, sys
sys.path.insert(0,'.')
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union
def P(l): return [(p['x'],p['y']) for p in l]
for tag,env,land,edges,rev in [('irregular','c10','c5','c6','c18'),('rect','c27','c22','c23','c35')]:
    d='api-capture/'
    E=json.load(open(d+env+'.json'))['envelope']; L=json.load(open(d+land+'.json')); ED=json.load(open(d+edges+'.json')); G=json.load(open(d+rev+'.json'))['geometry']
    ring=P(L['exterior']); 
    if ring[0]==ring[-1]: ring=ring[:-1]
    parcel=Polygon(ring)
    sp=[Polygon(P(r['polygon'])) for f in G['floors'] for r in f['spaces']]
    wl=[ (w) for f in G['floors'] for w in f['walls']]
    fpoly=unary_union(sp).buffer(0.115,join_style=2)
    allf=unary_union(sp)
    print('==',tag,'parcel area %.1f footprint area %.1f within parcel %s'%(parcel.area,fpoly.area,parcel.contains(fpoly)))
    req={ (s['edgeIndex']):(s['category'],s['distanceM']) for s in E['layers']['setbacks']}
    print(' envelope containment: footprint within envelope polygon:', end=' ')
    envp=unary_union([Polygon(P(r)) for r in E['layers']['envelope']]) if E['layers']['envelope'] else None
    print(envp.buffer(1e-6).contains(fpoly) if envp is not None else 'n/a')
    for i,e in enumerate(ED['edges']):
        a,b=e['start'],e['end']; seg=LineString([tuple(a),tuple(b)])
        dist=fpoly.distance(seg); dall=allf.distance(seg)
        r=req.get(i)
        ok=None if r is None else dist+1e-6>=r[1]
        print('  edge %d role=%-14s len=%.2f bearing=%.1f  min clearance(footprint)=%.2f m  (rooms %.2f)  required=%s  %s'%(i,e['role'],e['lengthM'],e['gridBearingDeg'],dist,dall,r,'OK' if ok else ('n/a' if ok is None else 'SHORT')))
    # building principal axis vs frontage
    mrr=fpoly.minimum_rotated_rectangle; c=list(mrr.exterior.coords)
    ang=[(math.degrees(math.atan2(c[i+1][0]-c[i][0],c[i+1][1]-c[i][1]))%180) for i in range(2)]
    fr=[e for e in ED['edges'] if e['role']=='ROAD_FRONTAGE'][0]
    print('  building MRR edge bearings(mod180)=%s ; frontage bearing mod180=%.1f'%([round(a,1) for a in ang], fr['gridBearingDeg']%180))
