import json, math, sys
from shapely.geometry import Polygon, box, Point, LineString
from shapely.ops import unary_union
def P(l): return [(p['x'],p['y']) for p in l]
tot={'items':0,'outside':0,'overlap':0,'door':0,'blocked':0}
for tag,rev in [('irregular','c18'),('rect','c35')]:
    G=json.load(open('api-capture/%s.json'%rev))['geometry']
    print('==',tag)
    for fl in G['floors']:
        sp={s['id']:s for s in fl['spaces']}; poly={i:Polygon(P(s['polygon'])) for i,s in sp.items()}
        walls={w['id']:w for w in fl['walls']}
        fu=[dict(x,box=box(x['x0'],x['y0'],x['x1'],x['y1'])) for x in fl['furniture']]
        tot['items']+=len(fu)
        # swing sectors
        sectors={}
        for o in fl['openings']:
            if o['kind']!='door' or not o.get('swing'): continue
            w=walls[o['wallId']]; ax,ay=w['start']['x'],w['start']['y']; bx,by=w['end']['x'],w['end']['y']
            L=math.hypot(bx-ax,by-ay); ux,uy=(bx-ax)/L,(by-ay)/L
            h0=o['offsetM'] if o['swing']['hingeAtOffsetStart'] else o['offsetM']+o['widthM']
            hx,hy=ax+ux*h0,ay+uy*h0
            sp_=poly[o['swing']['intoSpaceId']]
            dx,dy=((ux,uy) if o['swing']['hingeAtOffsetStart'] else (-ux,-uy))   # closed leaf direction from hinge
            n1=(-dy,dx); n2=(dy,-dx); wd=o['widthM']
            mid=(hx+dx*wd/2,hy+dy*wd/2)
            nx,ny=n1 if sp_.buffer(0.01).contains(Point(mid[0]+n1[0]*0.3,mid[1]+n1[1]*0.3)) else n2
            pts=[(hx,hy)]+[(hx+wd*(dx*math.cos(t)+nx*math.sin(t)),hy+wd*(dy*math.cos(t)+ny*math.sin(t))) for t in [k*math.pi/2/24 for k in range(25)]]
            sec=Polygon(pts)
            sectors.setdefault(o['swing']['intoSpaceId'],[]).append((o['typeMark'],sec))
        for i,f in enumerate(fu):
            s=poly[f['spaceId']]
            if not s.buffer(0.02).contains(f['box']): tot['outside']+=1; print('  L%d OUTSIDE room %s: %s'%(fl['level'],sp[f['spaceId']]['name'],f['item']))
            for g in fu[i+1:]:
                if f['box'].intersection(g['box']).area>1e-3 and not (f['box'].contains(g['box']) or g['box'].contains(f['box']) or {f['item'],g['item']}<= {'kitchenCounter','sink','stove'}) : tot['overlap']+=1; print('  L%d OVERLAP %s/%s in %s'%(fl['level'],f['item'],g['item'],sp[f['spaceId']]['name']))
            for mk,sec in sectors.get(f['spaceId'],[]):
                if f['box'].intersection(sec).area>1e-3: tot['door']+=1; print('  L%d DOOR-SWING %s hits %s in %s (%.2f m2)'%(fl['level'],mk,f['item'],sp[f['spaceId']]['name'],f['box'].intersection(sec).area))
        # passage: 0.6 m wide free route between door landings within each room that has furniture
        for sid,s in poly.items():
            items=[f['box'] for f in fu if f['spaceId']==sid]
            if not items: continue
            free=s.difference(unary_union(items)); core=free.buffer(-0.3)
            doors=[o for o in fl['openings'] if o['kind']=='door' and sid in o['connects']]
            comps=list(core.geoms) if core.geom_type=='MultiPolygon' else ([core] if not core.is_empty else [])
            need=[]
            for o in doors:
                w=walls[o['wallId']]; ax,ay=w['start']['x'],w['start']['y']; bx,by=w['end']['x'],w['end']['y']; L=math.hypot(bx-ax,by-ay); ux,uy=(bx-ax)/L,(by-ay)/L
                c=o['offsetM']+o['widthM']/2; pt=Point(ax+ux*c,ay+uy*c)
                need.append((o['typeMark'],pt))
            # which component each door mouth touches (within 0.45 m)
            touch=[]
            for mk,pt in need:
                idx=[k for k,cm in enumerate(comps) if cm.distance(pt)<0.6]
                touch.append((mk,idx))
            ok = len(comps)>0 and all(t[1] for t in touch) and len({k for t in touch for k in t[1]})<=1
            if not ok: tot['blocked']+=1; print('  L%d PASSAGE (0.6 m clear route) not confirmed in %s: comps=%d doors=%s'%(fl['level'],sp[sid]['name'],len(comps),touch))
print(tot)
