import json, math
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
P=lambda l:[(p['x'],p['y']) for p in l]
for tag,rev,land,env,edges in [('irregular','c18','c5','c10','c6'),('rect','c35','c22','c27','c23')]:
    G=json.load(open('api-capture/%s.json'%rev))['geometry']; L=json.load(open('api-capture/%s.json'%land)); E=json.load(open('api-capture/%s.json'%env))['envelope']; ED=json.load(open('api-capture/%s.json'%edges))['edges']
    ring=P(L['exterior']); ring=ring[:-1] if ring[0]==ring[-1] else ring
    parcel=Polygon(ring); res=parcel
    dist={'ROAD_FRONTAGE':3.0,'REAR':2.0,'SIDE':1.0}
    for e in ED:
        a,b=e['start'],e['end']; dx,dy=b[0]-a[0],b[1]-a[1]; Ln=math.hypot(dx,dy); ux,uy=dx/Ln,dy/Ln; nx,ny=uy,-ux
        mx,my=(a[0]+b[0])/2,(a[1]+b[1])/2
        if not parcel.contains(Point(mx+nx*0.05,my+ny*0.05)): nx,ny=-nx,-ny
        d=dist[e['role']]; px,py=a[0]+nx*d,a[1]+ny*d; B=1e4
        half=Polygon([(px-ux*B,py-uy*B),(px+ux*B,py+uy*B),(px+ux*B+nx*B,py+uy*B+ny*B),(px-ux*B+nx*B,py-uy*B+ny*B)])
        res=res.intersection(half)
    plan_env=unary_union([Polygon(P(p)) for p in G['envelope']['parts']]); live=unary_union([Polygon(P(r)) for r in E['layers']['envelope']])
    print(tag,'independent half-plane envelope %.1f | live /envelope API %.1f | plan-saved %.1f m2'%(res.area,live.area,plan_env.area))
    print('   symdiff independent vs live %.3f ; vs plan-saved %.3f ; live vs plan-saved %.3f'%(res.symmetric_difference(live).area,res.symmetric_difference(plan_env).area,live.symmetric_difference(plan_env).area))
