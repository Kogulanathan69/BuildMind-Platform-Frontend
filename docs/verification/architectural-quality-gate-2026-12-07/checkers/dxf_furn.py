import ezdxf, math, sys
doc=ezdxf.readfile(sys.argv[1]); msp=doc.modelspace()
def pts(e):
    return [(v.dxf.location.x,v.dxf.location.y) for v in e.vertices]
def bb(P): xs=[p[0] for p in P]; ys=[p[1] for p in P]; return (min(xs),min(ys),max(xs),max(ys))
areas=[bb(pts(e)) for e in msp.query('POLYLINE[layer=="A-AREA"]')]
furn=[bb(pts(e)) for e in msp.query('POLYLINE[layer=="A-FURN"]')]
circ=[(e.dxf.center.x-e.dxf.radius,e.dxf.center.y-e.dxf.radius,e.dxf.center.x+e.dxf.radius,e.dxf.center.y+e.dxf.radius) for e in msp.query('CIRCLE[layer=="A-FURN"]')]
lines=[ (min(e.dxf.start.x,e.dxf.end.x),min(e.dxf.start.y,e.dxf.end.y),max(e.dxf.start.x,e.dxf.end.x),max(e.dxf.start.y,e.dxf.end.y)) for e in msp.query('LINE[layer=="A-FURN"]')]
arcs=[(e.dxf.center.x,e.dxf.center.y,e.dxf.radius,e.dxf.start_angle,e.dxf.end_angle) for e in msp.query('ARC[layer=="A-DOOR"]')]
items=furn+circ
print('rooms',len(areas),'furniture polylines',len(furn),'circles',len(circ),'door arcs',len(arcs))
def inter(a,b,t=0.02): return a[0]<b[2]-t and b[0]<a[2]-t and a[1]<b[3]-t and b[1]<a[3]-t
def contained(a,b,t=0.05): return a[0]>=b[0]-t and a[1]>=b[1]-t and a[2]<=b[2]+t and a[3]<=b[3]+t
# furniture inside some room area
out=[i for i in items if not any(contained(i,r) for r in areas)]
print('furniture not inside any single room outline:',len(out))
# overlaps
ov=[(i,j) for i in range(len(items)) for j in range(i+1,len(items)) if inter(items[i],items[j])]
print('furniture-furniture overlaps:',len(ov))
# door swing intrusion (sector sampling)
def in_sector(px,py,a):
    cx,cy,r,s,e=a; d=math.hypot(px-cx,py-cy)
    if d>r or d<1e-6: return False
    ang=math.degrees(math.atan2(py-cy,px-cx))%360; s%=360; e%=360
    return (s<=ang<=e) if s<=e else (ang>=s or ang<=e)
bad=0
for it in items:
    hit=False
    x=it[0]
    while x<=it[2] and not hit:
        y=it[1]
        while y<=it[3]:
            if any(in_sector(x,y,a) for a in arcs): hit=True;break
            y+=0.05
        x+=0.05
    bad+=hit
print('furniture items intruding into a door swing:',bad,'of',len(items))
