import json, math
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union
P=lambda l:[(p['x'],p['y']) for p in l]
J=lambda f:json.load(open(f))
cases=[('irregular','api-capture/c18.json','api-capture-after/c5.json','api-capture/c10.json','api-capture-after/c10.json','api-capture-after/c4.json'),
       ('rect','api-capture/c35.json','api-capture-after/c21.json','api-capture/c27.json','api-capture-after/c26.json','api-capture-after/c22.json')]
for tag,rev,land,before,after,edges in cases:
    G=J(rev)['geometry']; L=J(land); ED=J(edges)['edges']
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
    area=lambda f: unary_union([Polygon(P(r)) for r in J(f)['envelope']['layers']['envelope']])
    b=area(before); a=area(after); g=unary_union([Polygon(P(p)) for p in G['envelope']['parts']])
    print(f"{tag}: land {parcel.area:.2f} | independent {res.area:.3f} | BEFORE live {b.area:.3f} | AFTER live {a.area:.3f} | generator-saved {g.area:.3f}")
    print(f"   symdiff independent~after {res.symmetric_difference(a).area:.4f}  independent~before {res.symmetric_difference(b).area:.3f}  after~generator {a.symmetric_difference(g).area:.4f}")
