"""Build the Upsala exterior assets in a separate Blender scene.

Run in Blender through runpy.run_path, or blender --background --python this.py.
XY is the course east/north frame, Z is RH2000 until final mesh creation.
The live user's scene, selection and saved file are deliberately not replaced.

Revision of 1 December 2026 (models-2026-12-01). The reviewed inputs are September's,
unchanged: the plan, the laser roof planes and the visible roof facets in
models-2026-09-10. What changed is how they are drawn, from the club's photographs
(reference-2026-09-10/web-photo-manifest.json, fetched again on 1 December):
- the clubhouse's blue-grey frame on white panel walls: corner boards, posts between
  the bays, a belt at eave height across every gable, and the gable apex window under
  its crossed boards on the wings' gables as on the raised one;
- fascia boards and gutters on every eave, barge boards on every rake, and no dark line
  on ridges, hips and valleys (an edge with roof on both sides is not an edge);
- terracotta tile in courses at a tile's gauge, stepped so a low sun draws them, the
  parking barn's salmon-red tile, standing seams on the dark metal roofs;
- windows in casings with a sill, downpipes, the clock on the terrace gable, the gabled
  entrance canopy on the parking-side gable and the porch on the south wing's gable,
  a chimney and the vent housing on the north wing;
- white trim on the red buildings, as Swedish red buildings have it;
- the terrace pavilion, traced off the 2025 orthophoto (models-2026-12-01/pavilion-trace.json).
"""
import collections
import hashlib
import json
import math
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

ROOT = Path(__file__).resolve().parents[2]
IN = ROOT / 'upsalabuild/facilities/models-2026-09-10'    # reviewed inputs, unchanged since September
OUT = ROOT / 'upsalabuild/facilities/models-2026-12-01'   # this revision's model, export and review
PLAN = json.loads((IN / 'model-plan.json').read_text(encoding='utf-8'))
ROOFS = json.loads((IN / 'roof-measurements.json').read_text(encoding='utf-8'))
FACETS = json.loads((IN / 'roof-facets.json').read_text(encoding='utf-8'))
PAVILION = json.loads((OUT / 'pavilion-trace.json').read_text(encoding='utf-8'))
AX, AZ = PLAN['anchorLocalXZ']
AH = PLAN['anchorHeightRH2000']
# Colours as the photographs give them (median samples in reference-2026-09-10's photos,
# exposure judged by eye): white panel walls, blue-grey trim, terracotta tile.
PALETTE = dict(plaster=0xE8E5D9, white=0xF1F0EA, trim=0x4A5058, glass=0x34474F,
               tile=0xC47B4B, tileLine=0x8E4E2E, tileRidge=0xAD6A40,
               barnTile=0xC0705D, barnTileLine=0x8C4637, barnTileRidge=0xA75F4F,
               roof=0x3F444A, roofLine=0x2C3035,
               red=0x8F3B2E, redLine=0x74302A, wood=0x8B795F, stone=0x8D887C,
               metal=0x858B87, steel=0xB4B9BB, brick=0x8A4A37, vent=0xC29EA0,
               mat=0x315D40, terrace=0xB28A74)

def xy(p): return (p[0], -p[1])
def add(a,b): return tuple(x+y for x,y in zip(a,b))
def sub(a,b): return tuple(x-y for x,y in zip(a,b))
def mul(a,t): return tuple(x*t for x in a)
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def unit(a): return mul(a,1/math.sqrt(sum(x*x for x in a)))
def lerp(a,b,t): return add(mul(a,1-t),mul(b,t))
def area(r): return sum(p[0]*r[(i+1)%len(r)][1]-r[(i+1)%len(r)][0]*p[1] for i,p in enumerate(r))/2
def ccw(r):
    r=list(r)
    if r[0]==r[-1]: r=r[:-1]
    return r if area(r)>0 else r[::-1]
def inside(p,r):
    yes=False
    for i,a in enumerate(r):
        b=r[(i+1)%len(r)]
        if (a[1]>p[1])!=(b[1]>p[1]) and p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]:yes=not yes
    return yes
def plane_h(p,pt):
    ox,oz=p['originLocalXZ']
    return p['a']*(pt[0]-ox)+p['b']*(pt[1]+oz)+p['c']
def component_h(c,pt): return min(plane_h(p,pt) for p in c['roofPlanes'])
def roof_h(components,pt):
    heights=[component_h(c,pt) for c in components if inside(pt,[xy(p) for p in c['domainRoofRingLocalXZ']])]
    # Municipal outlines can denote roof edges, and interpreted eaves have .8m uncertainty.
    if not heights:
        nearest=min(components,key=lambda c:min(math.dist(pt,xy(p)) for p in c['domainRoofRingLocalXZ']))
        heights=[component_h(nearest,pt)]
    return max(heights)

def ray_to_ring(ring,origin,direction):
    """Distance along a plan ray to the first crossing of a ring (the wall under a roof edge)."""
    best=None
    for i,a in enumerate(ring):
        b=ring[(i+1)%len(ring)];e=sub(b,a);den=direction[0]*e[1]-direction[1]*e[0]
        if abs(den)<1e-9:continue
        w=sub(a,origin);t=(w[0]*e[1]-w[1]*e[0])/den;s=(w[0]*direction[1]-w[1]*direction[0])/den
        if t>1e-6 and -1e-6<=s<=1+1e-6 and (best is None or t<best):best=t
    return best

# Roof facets lie 25 mm over their measured plane; whatever closes up to a roof goes 3 mm further.
ROOF_LIFT = .028
STYLE_TRIM = dict(club=PALETTE['trim'], light=PALETTE['trim'], red=PALETTE['white'])

class Builder:
    def __init__(self, asset, scene):
        self.asset=asset;self.scene=scene;self.groups=collections.defaultdict(lambda:[[],[]]);self.foundations=[]
        self.collection=bpy.data.collections.new(asset['id']);scene.collection.children.link(self.collection)
    def mesh(self,label,color,vertices,faces):
        vs,fs=self.groups[(label,color)];n=len(vs);vs.extend(tuple(p) for p in vertices)
        fs.extend(tuple(i+n for i in f) for f in faces)
    def quad(self,label,color,a,b,c,d):self.mesh(label,color,[a,b,c,d],[(0,1,2,3)])
    def polygon(self,label,color,points):
        if len(points)<3:return
        points=[Vector(p) for p in points]
        triangles=tessellate_polygon([points])
        for t in triangles:self.mesh(label,color,[points[i] for i in t] if isinstance(t[0],int) else t,[(0,1,2)])
    def box(self,label,color,center,size,axis=(1,0)):
        u=axis;v=(-u[1],u[0]);l,w,h=size
        verts=[(center[0]+u[0]*s*l/2+v[0]*t*w/2,center[1]+u[1]*s*l/2+v[1]*t*w/2,center[2]+q*h/2) for q in (-1,1) for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))]
        self.mesh(label,color,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    def beam(self,label,color,a,b,width=.08,depth=None):
        d=Vector(b)-Vector(a)
        if d.length<.0001:return
        u=d.normalized();helper=Vector((0,0,1)) if abs(u.z)<.98 else Vector((1,0,0))
        v=u.cross(helper).normalized()*width/2;w=u.cross(v).normalized()*(depth or width)/2
        vs=[Vector(p)+s*v+t*w for p in (a,b) for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))]
        self.mesh(label,color,vs,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    def board(self,label,color,face,normal,depth):
        """A board standing proud of a surface. `face` is its outline on that surface and
        `normal` the outward direction (plan or 3D); the hidden back is left out."""
        n=Vector((*normal,0) if len(normal)==2 else normal).normalized()*depth
        back=[Vector(p) for p in face];front=[p+n for p in back]
        self.mesh(label,color,back+front,[(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)])
    def wall_board(self,label,color,p,q,zp0,zq0,zp1,zq1,normal,depth=.035):
        self.board(label,color,[(*p,zp0),(*q,zq0),(*q,zq1),(*p,zp1)],normal,depth)
    def upright(self,label,color,c,u,normal,z0,z1,width,depth=.035):
        self.wall_board(label,color,add(c,mul(u,-width/2)),add(c,mul(u,width/2)),z0,z0,z1,z1,normal,depth)
    def batten(self,label,color,c,u,normal,z0,z1,width=.045,depth=.02):
        """A cladding batten: its face and two sides only, six triangles."""
        a,b=add(c,mul(u,-width/2)),add(c,mul(u,width/2));o=mul(normal,depth)
        a2,b2=add(a,o),add(b,o)
        self.mesh(label,color,[(*a,z0),(*b,z0),(*b,z1),(*a,z1),(*a2,z0),(*b2,z0),(*b2,z1),(*a2,z1)],
                  [(4,5,6,7),(0,4,7,3),(1,2,6,5)])
    def slab(self,label,color,ring,base,top):
        ring=ccw(ring);n=len(ring)
        self.polygon(label,color,[(x,y,top) for x,y in ring])
        for i,p in enumerate(ring):
            q=ring[(i+1)%n];self.mesh(label,color,[(p[0],p[1],base),(q[0],q[1],base),(q[0],q[1],top),(p[0],p[1],top)],[(0,1,2,3)])
    def foundation(self,ring,top):
        self.foundations.append(dict(ring=[[x,-y] for x,y in ring],topHeightRH2000=top,color=PALETTE['stone'],maxGroundGapMetres=6))
    def walls(self,label,ring,base,height,color,windows=False,doors=False,cladding=False,style='club',
              posts=False,pipes=False,ornament=False,door_edges=None,openings=()):
        """Walls up to the roof over each outline edge, with their trim.
        style: 'club' (blue-grey frame on white), 'light' (dark corners only) or 'red' (white trim).
        openings: (plan point, half width) of doors drawn afterwards, which cladding leaves clear."""
        trim=STYLE_TRIM[style];ring=ccw(ring);blocked=list(openings)
        directions=[unit(sub(ring[(i+1)%len(ring)],p)) for i,p in enumerate(ring)]
        # A corner board stops at the lowest eave beside it, so a jog in a gable keeps its board low.
        heights=[height(p) if callable(height) else height for p in ring];n=len(ring)
        caps=[min(heights[i-1],heights[i],heights[(i+1)%n]) for i in range(n)]
        # A step under 0.8 m between two parallel walls is a jog in the survey, not a corner.
        jogs=set()
        for i in range(n):
            if math.dist(ring[i],ring[(i+1)%n])<.8 and dot(directions[i-1],directions[(i+1)%n])>.94:jogs.update((i,(i+1)%n))
        for i,p in enumerate(ring):
            q=ring[(i+1)%len(ring)];length=math.dist(p,q);u=unit((q[0]-p[0],q[1]-p[1]));normal=(u[1],-u[0])
            # A vertex where the wall runs straight on is not a corner and takes no board.
            corners=(dot(directions[i-1],u)<.94 and i not in jogs,dot(u,directions[(i+1)%len(ring)])<.94 and (i+1)%len(ring) not in jogs)
            count=max(1,math.ceil(length/.8))
            top=lambda t:height(lerp(p,q,t)) if callable(height) else height
            tops=[top(j/count) for j in range(count+1)]
            for j in range(count):
                a,b=lerp(p,q,j/count),lerp(p,q,(j+1)/count)
                # Up to the tiles, which lie ROOF_LIFT over their plane: a wall stopped at the plane left a slit.
                self.mesh(label+' walls',color,[(a[0],a[1],base),(b[0],b[1],base),(b[0],b[1],tops[j+1]+ROOF_LIFT),(a[0],a[1],tops[j]+ROOF_LIFT)],[(0,1,2,3)])
            self.beam(label+' sill',PALETTE['stone'],(*p,base+.12),(*q,base+.12),.18,.2)
            eave=min(tops[0],tops[-1]);peak=max(tops);gable=peak>eave+.5 and length>2.5
            # Corner boards: one on each face of every corner, so a corner reads as an L.
            if length>.45:
                w=min(.16,length/3)
                for corner,cap,(t0,t1) in zip(corners,(caps[i],caps[(i+1)%n]),((0,w/length),(1-w/length,1))):
                    if not corner:continue
                    a,b=lerp(p,q,t0),lerp(p,q,t1);z=min(top(t0),top(t1),cap)-.02
                    self.wall_board(label+' corner boards',trim,a,b,base+.22,base+.22,z,z,normal)
            number=max(1,int((length-.9)/2.55)) if (length>3 and windows) else 0
            if style=='club' and gable:
                # The belt at eave height that every clubhouse gable carries in the photographs.
                self.wall_board(label+' gable belts',trim,p,q,eave-.2,eave-.2,eave,eave,normal,.04)
            if style=='club' and posts and number>=2:
                for j in range(1,number):
                    t=j/number;self.upright(label+' bay posts',trim,lerp(p,q,t),u,normal,base+.22,min(top(t),eave)-.02,.12)
            if number:
                mode=door_edges(p,q,normal) if door_edges else doors
                frame=PALETTE['white'] if style=='red' else PALETTE['trim']
                for j in range(number):
                    point=lerp(p,q,(j+.5)/number);door=mode=='all' or (mode and j==number//2)
                    cap=min(top((j+.5)/number),eave+1.2);sill=.16 if door else .95
                    h=min(2.2 if door else 1.4,cap-base-sill-.3)
                    width=min(1.45,length/(number+1)*.72)
                    if h>.7:self.window(label,point,u,normal,base+sill,width,h,frame,door=door);blocked.append((point,width/2+.14,base+sill-.15,base+sill+h+.12))
            if ornament and style=='club' and gable and peak-eave>2.2 and length>7:
                k=max(range(len(tops)),key=tops.__getitem__);self.apex(label+' gable apex',lerp(p,q,k/count),u,normal,eave,peak)
            if pipes and not gable and length>4.5:
                for t in ((.45/length,1-.45/length) if length>13 else (1-.45/length,)):
                    c=lerp(p,q,t);z=top(t)
                    self.upright(label+' downpipes',PALETTE['trim'],add(c,mul(normal,.03)),u,normal,base+.05,z-.32,.09,.09)
                    self.beam(label+' downpipes',PALETTE['trim'],(*add(c,mul(normal,.075)),z-.36),(*add(c,mul(normal,.34)),z-.08),.09)
            if cladding:
                for j in range(1,int(length/.48)):
                    t=j*.48/length;c=lerp(p,q,t);runs=[(base+.15,top(t)-.06)]
                    # A batten stops at the opening it meets and goes on above and below it.
                    for o,hw,z0,z1 in blocked:
                        if math.dist(c,o)<hw:runs=[r for a,b in runs for r in ((a,min(b,z0)),(max(a,z1),b)) if r[1]-r[0]>.2]
                    for z0,z1 in runs:self.batten(label+' board seams',PALETTE['redLine'],add(c,mul(normal,.002)),u,normal,z0,z1)
    def window(self,label,p,u,n,bottom,width,height,frame=None,door=False):
        """Glass a little behind a casing of four boards, a sill under a window, a mullion
        down a wide one and a transom across a tall one."""
        frame=frame or PALETTE['trim'];fw=.09;half=width/2;top=bottom+height
        c=add(p,mul(n,.02))
        self.quad(label+' glazing',PALETTE['glass'],(*add(c,mul(u,-half)),bottom),(*add(c,mul(u,half)),bottom),(*add(c,mul(u,half)),top),(*add(c,mul(u,-half)),top))
        for s in (-1,1):
            a,b=add(p,mul(u,s*half)),add(p,mul(u,s*(half+fw)))
            self.wall_board(label+' frames',frame,a,b,bottom-fw,bottom-fw,top+fw,top+fw,n,.06)
        self.wall_board(label+' frames',frame,add(p,mul(u,-half)),add(p,mul(u,half)),top,top,top+fw,top+fw,n,.06)
        if not door:
            self.wall_board(label+' sills',frame,add(p,mul(u,-half-fw-.04)),add(p,mul(u,half+fw+.04)),bottom-fw-.03,bottom-fw-.03,bottom,bottom,n,.09)
        if width>.8:self.upright(label+' mullions',frame,add(p,mul(n,.02)),u,n,bottom,top,.06,.04)
        if height>1.6:self.wall_board(label+' mullions',frame,add(p,mul(u,-half)),add(p,mul(u,half)),bottom+height*.72,bottom+height*.72,bottom+height*.72+.06,bottom+height*.72+.06,n,.04)
    def apex(self,label,c,u,n,eave,peak):
        """The small pointed window under two crossed boards, as in every clubhouse gable apex:
        high in the gable, its crossed boards reaching about a metre above it."""
        z=max(eave+.45,peak-2.1);w=.42;centre=add(c,mul(n,.02))
        points=[(*add(centre,mul(u,-w)),z),(*add(centre,mul(u,w)),z),(*add(centre,mul(u,w)),z+.55),(*centre,z+.95),(*add(centre,mul(u,-w)),z+.55)]
        self.polygon(label+' glazing',PALETTE['glass'],points)
        for i,a in enumerate(points):self.beam(label+' trim',PALETTE['trim'],add(a,(*mul(n,.04),0)),add(points[(i+1)%len(points)],(*mul(n,.04),0)),.075)
        for s in (-1,1):
            self.beam(label+' crossed boards',PALETTE['trim'],(*add(add(c,mul(n,.05)),mul(u,s*.46)),z+.42),(*add(add(c,mul(n,.05)),mul(u,-s*.98)),min(peak-.4,z+1.5)),.09)
    def railing(self,label,a,b,base,height=.95,cross=False,color=None):
        length=math.dist(a,b);count=max(1,math.ceil(length/1.55));c=color or PALETTE['wood']
        for j in range(count+1):
            p=lerp(a,b,j/count);self.beam(label+' posts',c,(*p,base),(*p,base+height),.09)
        for z in (base+.22,base+height):self.beam(label+' rails',c,(*a,z),(*b,z),.085)
        if cross:
            for j in range(count):
                p,q=lerp(a,b,j/count),lerp(a,b,(j+1)/count)
                self.beam(label+' cross rails',c,(*p,base+.23),(*q,base+height-.08),.055)
                self.beam(label+' cross rails',c,(*q,base+.23),(*p,base+height-.08),.055)
    def finalize(self):
        parts=[];triangles=0
        for (label,color),(vs,fs) in sorted(self.groups.items()):
            if not fs:continue
            mesh=bpy.data.meshes.new(self.asset['id']+' | '+label)
            mesh.from_pydata([(x-AX,y+AZ,z-AH) for x,y,z in vs],[],fs);mesh.update();mesh.calc_loop_triangles()
            obj=bpy.data.objects.new(self.asset['id']+' | '+label,mesh);self.collection.objects.link(obj)
            mat=material(color);mesh.materials.append(mat)
            obj['asset_id']=self.asset['id'];obj['color_srgb_hex']=color;obj['display_interpretation']=True
            positions=[round(c,4) for v in mesh.vertices for c in (v.co.x+AX,v.co.z+AH,AZ-v.co.y)]
            indices=[i for tri in mesh.loop_triangles for i in tri.vertices]
            triangles+=len(indices)//3;parts.append(dict(name=label,color=color,positions=positions,indices=indices))
        record={k:self.asset[k] for k in ('id','renderOnBuildingId','replaces')}
        evidence='Municipal plans + Lantmateriet 2025-06-14 orthophoto; coherent 2021 laser roof planes where available; club photos 2021-2026. Facade detail is a measured visual interpretation, not a surveyed as-built model.'
        if self.asset['id']=='upsala-clubhouse':evidence+=' The terrace pavilion is traced off the 2025 orthophoto (models-2026-12-01/pavilion-trace.json).'
        record.update(parts=parts,foundations=self.foundations,
                      referenceOutlines=[dict(sourceId=f['id']+'/municipal:'+str(f['sourceId']),ring=f['ring']) for f in self.asset['features']],
                      evidence=evidence)
        return record,triangles

_mats={}
def material(color):
    if color in _mats:return _mats[color]
    name='Upsala | #%06x'%color
    mat=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    s=[((color>>shift)&255)/255 for shift in (16,8,0)]
    linear=[c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in s]
    mat.diffuse_color=(*linear,1);bsdf=mat.node_tree.nodes.get('Principled BSDF') if mat.node_tree else None
    if bsdf:
        bsdf.inputs['Base Color'].default_value=(*linear,1)
        bsdf.inputs['Roughness'].default_value=.38 if color==PALETTE['glass'] else .8
    _mats[color]=mat;return mat

def gable_components(f,eave,rise):
    u=f['axisXY'];v=(-u[1],u[0]);c=f['centreXY'];l,w=f['length']+.5,f['width']+.5
    ring=[add(c,add(mul(u,s*l/2),mul(v,t*w/2))) for s,t in ((-1,-1),(1,-1),(1,1),(-1,1))]
    planes=[dict(id=f['id']+'-estimated-'+str(s),originLocalXZ=[c[0],-c[1]],a=s*v[0]*rise/(w/2),b=s*v[1]*rise/(w/2),c=eave+rise) for s in (-1,1)]
    return [dict(id=f['id']+'-estimated-gable',sourceBuildingIds=[f['id']],domainRoofRingLocalXZ=[[x,-y] for x,y in ring],roofPlanes=planes,ridgeAxisLocalXZ=[[p[0],-p[1]] for p in (add(c,mul(u,-l/2)),add(c,mul(u,l/2)))])]

def clip_half(poly,fn):
    out=[]
    for i,p in enumerate(poly):
        q=poly[(i+1)%len(poly)];a,b=fn(p),fn(q)
        if a>=-1e-8:out.append(p)
        if (a>=0)!=(b>=0):out.append(lerp(p,q,a/(a-b)))
    return out

HIDDEN_ROOFS=[]
def hidden_lower_roof(c,components):
    """A fitted lower roof inside a higher one that shows under 3 m2 of itself (B06's lean-to:
    1.06 m2 where its approximate plane rises a few decimetres through the main roof). A real
    lower roof cannot show through the roof above it, so it is not drawn at all: no facets, no
    trim and no wall closing the step."""
    saved=[f for f in FACETS['facets'] if f['componentId']==c['id']]
    if not saved or sum(abs(area([xy(v) for v in f.get('exteriorLocalXZ',f.get('ringLocalXZ'))])) for f in saved)>=3:return False
    ring=[xy(p) for p in c['domainRoofRingLocalXZ']];centre=tuple(sum(p[k] for p in ring)/len(ring) for k in (0,1))
    hidden=any(o is not c and inside(centre,[xy(p) for p in o['domainRoofRingLocalXZ']]) and component_h(o,centre)>component_h(c,centre)+.3 for o in components)
    if hidden and c['id'] not in HIDDEN_ROOFS:HIDDEN_ROOFS.append(c['id'])
    return hidden

def visible_facets(components):
    """(component, plane, plan ring, saved facet) for every visible piece of these roofs."""
    facets=[]
    hidden=[c for c in components if hidden_lower_roof(c,components)]
    centre=lambda c:tuple(sum(xy(p)[k] for p in c['domainRoofRingLocalXZ'])/len(c['domainRoofRingLocalXZ']) for k in (0,1))
    for component in [c for c in components if c not in hidden]:
        # A roof that lost a patch to a hidden lower roof in the precomputed union is drawn whole.
        whole=any(inside(centre(h),[xy(v) for v in component['domainRoofRingLocalXZ']]) for h in hidden)
        for p in component['roofPlanes']:
            # The precomputed union removes hidden faces at valleys/intersections.
            saved=[] if whole else [f for f in FACETS['facets'] if f['componentId']==component['id'] and f['planeId']==p['id']]
            polygons=[f.get('exteriorLocalXZ',f.get('ringLocalXZ')) for f in saved]
            if not saved:
                polygon=[xy(v) for v in component['domainRoofRingLocalXZ']]
                for other in component['roofPlanes']:
                    if other is not p:polygon=clip_half(polygon,lambda pt:plane_h(other,pt)-plane_h(p,pt))
                polygons=[[[x,-y] for x,y in polygon]] if len(polygon)>2 else []
            for index,ring in enumerate(polygons):
                facets.append((component,p,ccw([xy(v) for v in ring]),saved[index] if saved else None))
    return facets

def roof_steps(builder,components,color):
    """Close every step in the visible roof surface: wherever a piece of roof borders a lower
    one, a wall runs from the lower roof up to its edge. Walls along measured roof outlines
    missed steps where a visible piece runs past its own outline (the clubhouse's junction
    over the north wing) or where two buildings' roofs meet (the veranda under the terrace wing)."""
    facets=visible_facets(components)
    def surface(pt):
        return next((p for _,p,ring,_ in facets if inside(pt,ring)),None)
    for _,p,ring,_ in facets:
        for i,a in enumerate(ring):
            b=ring[(i+1)%len(ring)];length=math.dist(a,b)
            if length<.05:continue
            u=unit(sub(b,a));normal=(u[1],-u[0]);steps=max(1,math.ceil(length/.15))
            for j in range(steps):
                s,e=lerp(a,b,j/steps),lerp(a,b,(j+1)/steps);mid=lerp(s,e,.5)
                # Where the neighbour changes along a piece (three roofs at a corner), close down to the lowest.
                found=[q for q in (surface(add(lerp(s,e,t),mul(normal,.06))) for t in (.1,.5,.9)) if q is not None and q is not p]
                if not found:continue
                other=min(found,key=lambda q:plane_h(q,mid))
                hs,he,os_,oe=plane_h(p,s),plane_h(p,e),plane_h(other,s),plane_h(other,e)
                if max(hs-os_,he-oe)<.03:continue
                builder.quad('roof step walls',color,(*s,min(os_,hs)),(*e,min(oe,he)),(*e,he+ROOF_LIFT),(*s,hs+ROOF_LIFT))

def roof_geometry(builder,components,tiled=True,trim=None,tile='tile'):
    """Each roof plane's visible facets, the trim on their outer edges and their courses."""
    trim=trim or PALETTE['trim']
    facets=visible_facets(components)
    plan=[ring for _,_,ring,_ in facets]
    covered=lambda pt:any(inside(pt,r) for r in plan)
    for component,p,ring,facet in facets:
        uses_tile=tiled and component.get('roofMaterial')!='dark-metal'
        color=PALETTE[tile if uses_tile else 'roof'];line=PALETTE[tile+'Line' if uses_tile else 'roofLine']
        label=component['id']
        verts=[(x,y,plane_h(p,(x,y))+.025) for x,y in ring]
        if facet:builder.mesh(label+' roof',color,[(x,-z,h+.025) for x,h,z in facet['verticesCourseXYZ']],facet['triangles'])
        else:builder.polygon(label+' roof',color,verts)
        # Trim only where the roof ends: an edge with roof beyond it is a ridge, hip or valley.
        # A sliver of a lower roof showing past a higher one (a hull's margin) takes none.
        for i,a in enumerate(verts if abs(area(ring))>3 else ()):
            b=verts[(i+1)%len(verts)];pa,pb=a[:2],b[:2];length=math.dist(pa,pb)
            if length<.05:continue
            u=unit(sub(pb,pa));normal=(u[1],-u[0])
            if covered(add(lerp(pa,pb,.5),mul(normal,.3))):continue
            if abs(a[2]-b[2])<.08*length:
                builder.board(label+' fascia',trim,[(*pa,a[2]-.2),(*pb,b[2]-.2),(*pb,b[2]+.02),(*pa,a[2]+.02)],normal,.04)
                if length>1.2:builder.box(label+' gutters',trim,(*add(lerp(pa,pb,.5),mul(normal,.1)),(a[2]+b[2])/2-.1),(length,.13,.12),u)
            else:
                builder.board(label+' barge boards',trim,[(*pa,a[2]-.24),(*pb,b[2]-.24),(*pb,b[2]+.04),(*pa,a[2]+.04)],normal,.05)
        gradient=(p.get('a',0),p.get('b',0));slope=math.hypot(*gradient)
        if slope<.05:continue
        up=unit(gradient)
        if uses_tile and slope>=.15:
            # Tile courses at a 0.34 m gauge, each a 35 mm step whose riser faces down the slope.
            # Its tread runs back to where the roof itself has risen 35 mm, the next height line
            # across this same piece, so no tread leaves its roof (on a low pitch a fixed run
            # stood metres past the edge). A nearly flat roof takes no courses.
            def contour(z):
                hits=[]
                for i,a in enumerate(ring):
                    b=ring[(i+1)%len(ring)];ha,hb=plane_h(p,a),plane_h(p,b)
                    if (ha<=z<hb) or (hb<=z<ha):hits.append(lerp(a,b,(z-ha)/(hb-ha)))
                hits.sort(key=lambda v:v[0]*up[1]-v[1]*up[0])
                return [(hits[i],hits[i+1]) for i in range(0,len(hits)-1,2)]
            step=.34*slope/math.sqrt(1+slope*slope);lo=min(v[2] for v in verts);hi=max(v[2] for v in verts)
            for j in range(math.ceil((lo-.025)/step),math.floor((hi-.025)/step)+1):
                z=j*step;runs=contour(z);treads=contour(z+.035)
                for k,(h1,h2) in enumerate(runs):
                    if math.dist(h1,h2)<.1:continue
                    builder.quad(label+' roof courses',line,(*h1,z+.025),(*h2,z+.025),(*h2,z+.06),(*h1,z+.06))
                    if len(treads)==len(runs):
                        g1,g2=treads[k];builder.quad(label+' roof',color,(*h1,z+.06),(*h2,z+.06),(*g2,z+.06),(*g1,z+.06))
        elif not uses_tile:
            # Standing seams down the slope of a metal roof, 0.55 m apart.
            across=(-up[1],up[0]);ws=[dot(v,across) for v in ring]
            for j in range(math.ceil(min(ws)/.55),math.floor(max(ws)/.55)+1):
                w=j*.55;hits=[]
                for i,a in enumerate(ring):
                    b=ring[(i+1)%len(ring)];wa,wb=ws[i],ws[(i+1)%len(ring)]
                    if (wa<=w<wb) or (wb<=w<wa):hits.append(lerp(a,b,(w-wa)/(wb-wa)))
                hits.sort(key=lambda v:dot(v,up))
                for i in range(0,len(hits)-1,2):
                    h1,h2=hits[i],hits[i+1];z1,z2=plane_h(p,h1),plane_h(p,h2)
                    if math.dist(h1,h2)>.3:builder.quad(label+' roof seams',line,(*h1,z1+.025),(*h2,z2+.025),(*h2,z2+.065),(*h1,z1+.065))
    for component in components:
        ridge=component.get('ridgeAxisLocalXZ')
        if ridge:
            uses_tile=tiled and component.get('roofMaterial')!='dark-metal'
            a,b=[xy(v) for v in ridge]
            builder.beam(component['id']+' ridge',PALETTE[tile+'Ridge'] if uses_tile else PALETTE['roofLine'],(*a,component_h(component,a)+.09),(*b,component_h(component,b)+.09),.2,.14)

def gabled_porch(builder,label,centre,out,width,depth,base,eave,rise,tile='tile'):
    """A small gabled canopy on two posts, its ridge square to the wall it stands at."""
    along=(-out[1],out[0]);trim=PALETTE['trim']
    for s in (-1,1):
        edge=add(centre,mul(along,s*width/2))
        builder.quad(label+' roof',PALETTE[tile],(*edge,eave),(*add(edge,mul(out,depth)),eave),(*add(centre,mul(out,depth)),eave+rise),(*centre,eave+rise))
        builder.board(label+' barge boards',trim,[(*add(edge,mul(out,depth)),eave-.18),(*add(centre,mul(out,depth)),eave+rise-.18),(*add(centre,mul(out,depth)),eave+rise+.04),(*add(edge,mul(out,depth)),eave+.04)],out,.05)
        builder.box(label+' fascia',trim,(*add(edge,mul(out,depth/2)),eave-.08),(depth,.06,.18),out)
        post=add(add(centre,mul(along,s*(width/2-.12))),mul(out,depth-.12))
        builder.beam(label+' posts',trim,(*post,base),(*post,eave-.02),.12)
    front=add(centre,mul(out,depth-.02))
    builder.polygon(label+' gable',PALETTE['plaster'],[(*add(front,mul(along,-width/2)),eave),(*add(front,mul(along,width/2)),eave),(*front,eave+rise)])
    builder.box(label+' beam',trim,(*front,eave-.1),(width,.12,.2),along)

def facade_gable(builder,c,base):
    ridge=[xy(p) for p in c['ridgeAxisLocalXZ']];u=unit((ridge[1][0]-ridge[0][0],ridge[1][1]-ridge[0][1]));v=(-u[1],u[0]);w=c.get('roofWidthMetres',7.9)/2-.1
    trim=PALETTE['trim']
    for index,(end,normal) in enumerate(((ridge[0],mul(u,-1)),(ridge[1],u))):
        a,b=add(end,mul(v,-w)),add(end,mul(v,w));eave=min(component_h(c,a),component_h(c,b));peak=component_h(c,end)
        builder.polygon('central gable plaster',PALETTE['plaster'],[(*a,base),(*b,base),(*b,eave+ROOF_LIFT),(*end,peak+ROOF_LIFT),(*a,eave+ROOF_LIFT)])
        # The blue-grey frame: corner boards to the eaves, the storey band, the eave belt.
        for corner,inward in ((a,v),(b,mul(v,-1))):
            builder.wall_board('central gable corner boards',trim,corner,add(corner,mul(inward,.18)),base+.22,base+.22,eave-.02,eave-.02,normal)
        builder.wall_board('central gable storey band',trim,a,b,base+3.22,base+3.22,base+3.4,base+3.4,normal,.04)
        builder.wall_board('central gable belts',trim,a,b,eave-.2,eave-.2,eave,eave,normal,.04)
        # Three upper windows, the middle one narrower, with posts between their bays.
        for s,width in ((-1,1.3),(0,.85),(1,1.3)):
            builder.window('central upper floor',add(end,mul(v,s*2.05)),v,normal,base+3.68,width,1.45)
            builder.window('central entrance glazing',add(end,mul(v,s*2.05)),v,normal,base+.14,1.5,2.3,door=True)
        for s in (-1,1):builder.upright('central gable bay posts',trim,add(end,mul(v,s*1.03)),v,normal,base+3.4,eave-.2,.12)
        builder.apex('central gable apex',end,v,normal,eave,peak)
        if index==0:
            # The clock on the terrace gable, between the floors (2026 drone photograph).
            centre=add(end,mul(normal,.03));z=base+2.92
            for radius,color,offset in ((.36,trim,0),(.29,PALETTE['white'],.035)):
                ring=[(*add(add(centre,mul(normal,offset)),mul(v,radius*math.cos(k*math.pi/6))),z+radius*math.sin(k*math.pi/6)) for k in range(12)]
                builder.polygon('central gable clock',color,ring)
        else:
            # The gabled entrance canopy over the parking-side doors (photo of August 2025).
            gabled_porch(builder,'central entrance canopy',add(end,mul(normal,.02)),normal,3.0,1.7,base,base+2.6,.85)

def seg_dist(p,a,b):
    e=sub(b,a);t=max(0,min(1,dot(sub(p,a),e)/max(dot(e,e),1e-12)));return math.dist(p,add(a,mul(e,t)))

def sliver(c):
    """A closure strip along an outline edge (under half a metre wide): it can roof a seam but
    cannot close the side of a wall above it."""
    ring=[xy(p) for p in c['domainRoofRingLocalXZ']]
    return abs(area(ring))/max(math.dist(ring[i],ring[(i+1)%len(ring)]) for i in range(len(ring)))<.5

def roof_junction_walls(builder,components,base,color=None,close_upper_walls=False,walls_ring=None):
    """Close height steps where a taller roof domain ends above a lower wing. Closing a roof's
    own edges (close_upper_walls) is left out where the wall standing under the overhang reaches
    that roof, which would otherwise hide the wall's cladding behind a plain band."""
    under=ccw(walls_ring) if walls_ring else None
    visible=[c for c in components if not hidden_lower_roof(c,components)]
    def wall_reaches(mid,height):
        k=min(range(len(under)),key=lambda k:seg_dist(mid,under[k],under[(k+1)%len(under)]))
        a,b=under[k],under[(k+1)%len(under)];e=sub(b,a);t=max(0,min(1,dot(sub(mid,a),e)/max(dot(e,e),1e-12)))
        q=add(a,mul(e,t));return math.dist(mid,q)<.9 and roof_h(visible,q)>=height-.15
    for c in visible:
        ring=ccw([xy(p) for p in c['domainRoofRingLocalXZ']])
        for i,a in enumerate(ring):
            b=ring[(i+1)%len(ring)];steps=max(1,math.ceil(math.dist(a,b)/.35))
            direction=unit((b[0]-a[0],b[1]-a[1]));offset=(direction[1]*.04,-direction[0]*.04)
            for j in range(steps):
                p,q=lerp(a,b,j/steps),lerp(a,b,(j+1)/steps);mid=lerp(p,q,.5)
                others=[o for o in visible if o is not c and not sliver(o) and any(inside(test,[xy(v) for v in o['domainRoofRingLocalXZ']]) for test in (mid,add(mid,offset),add(mid,mul(offset,-1))))]
                if not others and 'central-raised' not in c['id'] and not close_upper_walls:continue
                if not others and under and wall_reaches(mid,component_h(c,mid)):continue
                bottom=lambda pt:max(component_h(o,pt) for o in others) if others else base+(2.4 if close_upper_walls else 3.32)
                if component_h(c,mid)<=bottom(mid)+.03:continue
                lowp,lowq=bottom(p),bottom(q);hip,hiq=component_h(c,p)+ROOF_LIFT,component_h(c,q)+ROOF_LIFT
                builder.mesh('roof intersection cheek walls',color or PALETTE['plaster'],[(*p,min(lowp,hip)),(*q,min(lowq,hiq)),(*q,hiq),(*p,hip)],[(0,1,2,3)])

def pavilion(builder):
    """The terrace pavilion: white boarded walls, a low dark metal gable, a lean-to awning
    toward the terrace and a steel flue at its north end."""
    t=PAVILION;corners=[xy(p) for p in t['roofCornersCourseXZ']];shape=t['interpretation']
    centre=tuple(sum(p[k] for p in corners)/4 for k in (0,1))
    u=unit(sub(lerp(corners[2],corners[3],.5),lerp(corners[0],corners[1],.5)))
    if u[1]<0:u=mul(u,-1)
    length,width=shape['wallsMetres']['length'],shape['wallsMetres']['width'];base=shape['floorRH2000']
    eave=base+shape['eaveAboveFloorMetres'];rise=shape['ridgeRiseMetres']
    feature=dict(id='P01-terrace-pavilion',axisXY=u,centreXY=centre,length=length,width=width)
    components=gable_components(feature,eave,rise)
    for component in components:component['roofMaterial']='dark-metal'
    v=(-u[1],u[0])
    ring=[add(centre,add(mul(u,s*length/2),mul(v,r*width/2))) for s,r in ((-1,-1),(1,-1),(1,1),(-1,1))]
    builder.foundation(ring,base+.05)
    builder.walls('terrace pavilion',ring,base,lambda p:roof_h(components,p),PALETTE['plaster'],True,True,style='light')
    roof_geometry(builder,components,False)
    east=v if v[0]>0 else mul(v,-1)
    wall=add(centre,mul(east,width/2));a,b=add(wall,mul(u,-1.9)),add(wall,mul(u,1.9))
    z0=roof_h(components,wall)-.15
    builder.polygon('terrace pavilion awning',PALETTE['roof'],[(*a,z0),(*b,z0),(*add(b,mul(east,1.3)),z0-.45),(*add(a,mul(east,1.3)),z0-.45)])
    builder.box('terrace pavilion awning',PALETTE['roofLine'],(*add(wall,mul(east,1.3)),z0-.5),(3.8,.05,.12),u)
    north=add(centre,mul(u,length/2-.6));z=roof_h(components,north)
    builder.box('terrace pavilion flue',PALETTE['steel'],(*north,z+.45),(.2,.2,1.2),u)
    builder.box('terrace pavilion flue',PALETTE['roofLine'],(*north,z+1.1),(.32,.32,.1),u)

def clubhouse(builder,asset):
    f=asset['features'][0];components=ROOFS['clubhouseComponents'];base=f['baseRH2000']
    west=next(c for c in components if 'west-terrace' in c['id']);ridge=[xy(p) for p in west['ridgeAxisLocalXZ']];u=unit((ridge[1][0]-ridge[0][0],ridge[1][1]-ridge[0][1]));out=(u[1],-u[0])
    # Confirm outward side points toward the photographed southwest terrace.
    if out[1]>0:out=mul(out,-1)
    def terrace_doors(p,q,normal):
        # The terrace wall is glazed doors between posts (2025 terrace and 2026 drone photographs).
        mid=lerp(p,q,.5);rel=sub(mid,ridge[0]);along=dot(rel,u)/math.dist(*ridge)
        return 'all' if dot(normal,out)>.85 and -.05<along<1.05 and 4<dot(rel,out)<9 else True
    builder.foundation(f['ringXY'],base+.12)
    builder.walls('clubhouse',f['ringXY'],base,lambda p:roof_h(components,p),PALETTE['plaster'],True,True,
                  style='club',posts=True,pipes=True,ornament=True,door_edges=terrace_doors)
    roof_geometry(builder,components,True)
    roof_junction_walls(builder,components,base)
    roof_steps(builder,components+next(b for b in ROOFS['auxiliaryBuildings'] if b['id']=='B02')['roofComponents'],PALETTE['plaster'])
    facade_gable(builder,next(c for c in components if 'central-raised' in c['id']),base)
    trim=PALETTE['trim']
    for dormer in ROOFS.get('terraceDormers',[]):
        center=xy(dormer['centreLocalXZ']);w=2.7/2;depth=2.5;front=add(center,mul(out,.25));back=add(front,mul(out,-depth))
        z=component_h(west,front)+.04;peak=z+1.35
        left,right=add(front,mul(u,-w)),add(front,mul(u,w));backleft,backright=add(back,mul(u,-w)),add(back,mul(u,w))
        builder.polygon('terrace dormer face',PALETTE['plaster'],[(*left,z-.2),(*right,z-.2),(*front,peak)])
        for edge,rear in ((left,backleft),(right,backright)):
            builder.polygon('terrace dormer cheeks',PALETTE['plaster'],[(*edge,z-.12),(*rear,component_h(west,rear)),(*back,peak),(*front,peak)])
            builder.polygon('terrace dormer roof',PALETTE['tile'],[(*edge,z+.04),(*rear,component_h(west,rear)+.06),(*back,peak+.06),(*front,peak+.06)])
            builder.board('terrace dormer bargeboard',trim,[(*edge,z-.2),(*front,peak-.2),(*front,peak+.08),(*edge,z+.06)],out,.05)
            # The dormer roof's side lies a few centimetres over the main roof: close that slit.
            builder.quad('terrace dormer roof',PALETTE['tile'],(*edge,component_h(west,edge)),(*rear,component_h(west,rear)),(*rear,component_h(west,rear)+.07),(*edge,z+.05))
        builder.beam('terrace dormer ridge',PALETTE['tileRidge'],(*front,peak+.1),(*back,peak+.1),.16,.1)
    # Lower attached veranda: own measured gable, not another full-height wing.
    f2=asset['features'][1];aux=next(b for b in ROOFS['auxiliaryBuildings'] if b['id']=='B02');cs=aux['roofComponents']
    builder.foundation(f2['ringXY'],base+.12)
    # Its walls rise to whatever roof is over them: the terrace wing's, where that overhangs the veranda.
    over=lambda p:max([roof_h(cs,p)]+[component_h(c,p) for c in components if inside(p,[xy(v) for v in c['domainRoofRingLocalXZ']])])
    builder.walls('west veranda',f2['ringXY'],base,over,PALETTE['plaster'],True,True,style='club',posts=True,ornament=True)
    roof_geometry(builder,cs,True)
    # The main restaurant frontage is paved; the timber deck/railing is farther
    # west beside the lower veranda, not across the main entry courtyard.
    a,b=ridge;v=out;wa=add(a,mul(v,6.75));wb=add(b,mul(v,6.75));da=add(wa,mul(v,5.0));db=add(wb,mul(v,5.0));deck=[wa,wb,db,da]
    builder.slab('restaurant paved terrace',PALETTE['terrace'],deck,base-.15,base+.04);builder.foundation(deck,base+.04)
    for t in (.25,.5,.75):
        p,q=lerp(wa,da,t),lerp(wb,db,t);builder.beam('terrace paving joints',PALETTE['stone'],(*p,base+.055),(*q,base+.055),.02)
    vu=f2['axisXY'];vo=(-vu[1],vu[0])
    if vo[0]>0:vo=mul(vo,-1)
    vc=f2['centreXY'];a=add(add(vc,mul(vu,-f2['length']/2)),mul(vo,f2['width']/2));b=add(add(vc,mul(vu,f2['length']/2)),mul(vo,f2['width']/2))
    c,d=add(a,mul(vo,4.4)),add(b,mul(vo,4.4));west_deck=[a,b,d,c]
    builder.slab('west timber terrace',PALETTE['wood'],west_deck,base-.25,base+.04);builder.foundation(west_deck,base+.04)
    builder.railing('west timber terrace',c,d,base+.05,cross=True);builder.railing('west deck end',a,c,base+.05,cross=True)
    # The low entrance canopy on the south wing, along its terrace-facing wall.
    south=next(c for c in components if 'south-wing' in c['id']);sr=[xy(p) for p in south['ridgeAxisLocalXZ']];su=unit((sr[1][0]-sr[0][0],sr[1][1]-sr[0][1]));sv=(-su[1],su[0])
    if sv[0]>0:sv=mul(sv,-1)
    outline=ccw(f['ringXY'])
    def at_wall(t):
        o=lerp(*sr,t);return add(o,mul(sv,ray_to_ring(outline,o,sv) or 6.8))
    start,end=at_wall(.2),at_wall(.65);a,b=add(start,mul(sv,1.6)),add(end,mul(sv,1.6))
    builder.polygon('south entrance canopy',PALETTE['tile'],[(*start,base+3.0),(*end,base+3.0),(*b,base+2.6),(*a,base+2.6)])
    builder.board('south entrance canopy fascia',trim,[(*a,base+2.42),(*b,base+2.42),(*b,base+2.64),(*a,base+2.64)],sv,.05)
    for p in (a,b):builder.beam('entrance canopy posts',trim,(*add(p,mul(sv,-.1)),base),(*add(p,mul(sv,-.1)),base+2.6),.11)
    # The porch on the south wing's gable, right of its centre (2021 and 2026 photographs).
    gable_end=sr[1];side=sv if dot(sv,(1,1))>0 else mul(sv,-1)
    probe=add(gable_end,mul(side,2.2));reach=ray_to_ring(outline,add(probe,mul(su,-4)),su)
    if reach:gabled_porch(builder,'south wing porch',add(add(probe,mul(su,-4)),mul(su,reach+.02)),su,2.6,1.6,base,base+2.55,.8)
    # The north wing's roof: the vent housing and a chimney (2026 drone photograph).
    north=components[0];nr=[xy(p) for p in north['ridgeAxisLocalXZ']];nu=unit(sub(nr[1],nr[0]))
    p=lerp(*nr,.25);h=component_h(north,p);builder.box('north roof vent housing',PALETTE['vent'],(*p,h+.3),(1.6,1.0,.8),nu)
    builder.box('north roof vent housing',PALETTE['trim'],(*p,h+.73),(1.7,1.1,.08),nu)
    p=add(lerp(*nr,.7),mul((-nu[1],nu[0]),1.2));h=component_h(north,p);builder.box('north roof chimney',PALETTE['brick'],(*p,h+.5),(.62,.62,1.4),nu)
    builder.box('north roof chimney',PALETTE['trim'],(*p,h+1.24),(.78,.78,.1),nu)
    pavilion(builder)

def plane_through(points,origin):
    """Roof-plane coefficients (plane_h's convention) through three (x, y, h) points."""
    (x0,y0,h0),(x1,y1,h1),(x2,y2,h2)=points;dx1,dy1,dx2,dy2=x1-x0,y1-y0,x2-x0,y2-y0;det=dx1*dy2-dx2*dy1
    a=((h1-h0)*dy2-(h2-h0)*dy1)/det;b=(dx1*(h2-h0)-dx2*(h1-h0))/det
    return dict(originLocalXZ=[origin[0],-origin[1]],a=a,b=b,c=h0+a*(origin[0]-x0)+b*(origin[1]-y0))

def hexagonal_pavilion(builder,f):
    """B03, the pavilion north of the clubhouse. Its municipal outline is a hexagon measured
    by total station; the 2025 orthophoto shows a pyramid roof of salmon-red tile, and the
    2021 laser's 15 roof returns lie at 37.30-37.96 m RH2000 within a metre of the centre
    (inventory B03). So: walls on the measured hexagon, a 0.45 m overhang, the apex at 38.0 m."""
    ring=ccw(f['ringXY']);c=tuple(sum(p[k] for p in ring)/len(ring) for k in (0,1));base=f['baseRH2000'];apex=38.0
    normals=[(unit(sub(ring[(i+1)%len(ring)],p))[1],-unit(sub(ring[(i+1)%len(ring)],p))[0]) for i,p in enumerate(ring)]
    eaves=[]
    for i,p in enumerate(ring):
        n1,n2=normals[i-1],normals[i];k=.45/(1+dot(n1,n2));eaves.append(add(p,mul(add(n1,n2),k)))
    reach=sum(math.dist(c,p) for p in eaves)/len(eaves);edge=apex-.37*reach
    components=[]
    for i,a in enumerate(eaves):
        b=eaves[(i+1)%len(eaves)]
        components.append(dict(id=f'B03-tent-{i}',roofPlanes=[dict(id=f'B03-tent-{i}',**plane_through([(*a,edge),(*b,edge),(*c,apex)],c))],
                               domainRoofRingLocalXZ=[[x,-y] for x,y in (a,b,c)]))
    towards=unit(sub((AX,-AZ),c))
    builder.walls('B03',ring,base,lambda p:roof_h(components,p),PALETTE['plaster'],True,style='light',
                  door_edges=lambda p,q,n:dot(n,towards)>max(dot(m,towards) for m in normals)-1e-6)
    roof_geometry(builder,components,True,PALETTE['white'],'barnTile')
    for p in eaves:builder.beam('B03 hip caps',PALETTE['barnTileRidge'],(*p,edge+.07),(*c,apex+.08),.16,.1)
    builder.box('B03 finial',PALETTE['trim'],(*c,apex+.3),(.12,.12,.5))

def auxiliary(builder,asset):
    measured={a['id']:a for a in ROOFS['auxiliaryBuildings']}
    for f in asset['features']:
        ident=f['id'];base=f['baseRH2000'];ring=f['ringXY'];u=f['axisXY'];v=(-u[1],u[0]);center=f['centreXY']
        if ident=='B07':
            base=next(a['baseRH2000'] for a in asset['features'] if a['id']=='B06')+.08
            builder.slab('practice porch platform',PALETTE['wood'],ring,base-.22,base);builder.foundation(ring,base)
            for i,a in enumerate(ccw(ring)):
                b=ccw(ring)[(i+1)%len(ring)]
                if math.dist(a,b)>8:builder.railing('practice deck',a,b,base,cross=True)
            continue
        light=ident in ('B03','B09','B11','B14','B15','B19')
        color=PALETTE['plaster' if light else 'red'];tiled=ident in ('B04','B05');style='light' if light else 'red'
        trim=STYLE_TRIM[style];tile='barnTile' if ident=='B04' else 'tile'
        eave=base+(3.6 if ident in ('B10','B11','B12','B16') else 2.8)
        rise=min(3.3,f['width']*.28)
        components=measured.get(ident,{}).get('roofComponents') or gable_components(f,eave,rise)
        visible=[c for c in components if not hidden_lower_roof(c,components)]
        builder.foundation(ring,base+.1)
        if ident=='B08':
            # Range is an open hitting shelter, with a rear wall and individual bays.
            eave=base+3.2;components=measured.get(ident,{}).get('roofComponents') or gable_components(f,eave,1.15)
            r=ccw(ring);long_edges=sorted([(math.dist(p,r[(i+1)%len(r)]),p,r[(i+1)%len(r)]) for i,p in enumerate(r)],reverse=True)
            _,a,b=max(long_edges[:2],key=lambda e:(e[1][1]+e[2][1])/2)
            builder.walls('range rear wall',[a,b,add(b,mul(v,.12)),add(a,mul(v,.12))],base,lambda p:roof_h(components,p),PALETTE['red'],cladding=True,style='red')
            fronta,frontb=min(long_edges[:2],key=lambda e:(e[1][1]+e[2][1])/2)[1:]
            count=max(4,round(math.dist(fronta,frontb)/2.45))
            builder.slab('range concrete platform',PALETTE['stone'],ring,base-.2,base+.06)
            for j in range(count+1):
                p=lerp(fronta,frontb,j/count);builder.beam('range structural posts',PALETTE['white'],(*p,base),(*p,roof_h(components,p)),.13)
                # The app already renders30 individually traced range mats.
                # Do not synthesize another regularly spaced row under this roof.
            for c in components:
                if 'rear-extension' in c['id']:
                    rr=[xy(p) for p in c['domainRoofRingLocalXZ']];rc=tuple(sum(p[k] for p in rr)/len(rr) for k in (0,1))
                    rr=[lerp(p,rc,.04) for p in rr]
                    builder.walls('range rear store',rr,base,lambda p:component_h(c,p),PALETTE['red'],cladding=True,style='red')
                    builder.foundation(rr,base+.1)
            roof_geometry(builder,components,False,PALETTE['white']);continue
        if ident=='B03':
            hexagonal_pavilion(builder,f);continue
        # Barn/service doors are distinct from residential glazing; documented style,
        # approximate facade positions when the source photos do not resolve openings.
        openings=[]
        if ident in ('B04','B10','B11','B12','B16'):
            r=ccw(ring);_,a,b=max((math.dist(p,r[(i+1)%len(r)]),p,r[(i+1)%len(r)]) for i,p in enumerate(r));edge=unit((b[0]-a[0],b[1]-a[1]));n=(edge[1],-edge[0])
            count=1 if ident in ('B04','B16') else 3
            doors=[(lerp(a,b,(j+1)/(count+1)),1.25 if ident=='B04' else 2.5) for j in range(count)]
            small=[(lerp(a,b,t),.5) for t in (.12,.32,.68,.88)] if ident=='B04' else []
            vents=[(lerp(a,b,t),.44) for t in (.16,.5,.84)] if ident=='B04' else []
            openings=[(p,w/2+.14,base,base+2.85) for p,w in doors]+[(p,w/2+.14,base+.85,base+1.75) for p,w in small]+[(p,w/2+.14,base+2.8,base+3.45) for p,w in vents]
        builder.walls(ident,ring,base,lambda p:roof_h(visible,p),color,ident not in ('B04','B10','B11','B12','B13','B16','B18','B19'),ident in ('B05','B06','B14'),not light,
                      style=style,pipes=ident=='B05',openings=openings)
        roof_geometry(builder,components,tiled,trim,tile)
        roof_junction_walls(builder,components,base,color,close_upper_walls=len(components)>1,walls_ring=ring)
        roof_steps(builder,components,color)
        if openings:
            for p,w in doors:builder.window(ident+' service doors',p,edge,n,base+.13,w,2.6,PALETTE['white'],door=True)
            for p,w in small:builder.window('barn small openings',p,edge,n,base+1.02,w,.58,PALETTE['white'])
            for p,w in vents:builder.window('barn upper vents',p,edge,n,base+2.95,w,.34,PALETTE['white'])
        if ident=='B05':
            # Entrance porch lies on the southern short gable in the2026 drone view.
            end=add(center,mul(u,(-1 if u[1]>0 else 1)*f['length']/2));out=unit((end[0]-center[0],end[1]-center[1]));side=(-out[1],out[0]);a,b=add(end,mul(side,-2.5)),add(end,mul(side,2.5));c,d=add(a,mul(out,1.8)),add(b,mul(out,1.8))
            builder.slab('red house porch',PALETTE['wood'],[a,b,d,c],base-.18,base+.05)
            builder.polygon('red house porch roof',PALETTE['tile'],[(*a,base+2.8),(*b,base+2.8),(*d,base+2.35),(*c,base+2.35)])
            builder.board('red house porch fascia',PALETTE['white'],[(*c,base+2.17),(*d,base+2.17),(*d,base+2.37),(*c,base+2.37)],out,.04)
            for p in (c,d):builder.beam('red house porch posts',PALETTE['white'],(*p,base),(*p,base+2.35),.10)
            builder.railing('red house porch',c,d,base+.05,cross=True,color=PALETTE['white'])

def main():
    original_scene=bpy.context.window.scene if bpy.context.window else None
    original_file=bpy.data.filepath
    scene=bpy.data.scenes.new('UPSALA | Finished facilities | 2026-12-01')
    scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
    scene['course_frame']=json.dumps(PLAN['frame']);scene['anchor_course_xz']=PLAN['anchorLocalXZ'];scene['anchor_rh2000']=AH
    scene['display_interpretation']='Source-grounded exterior interpretation; facade dimensions and unmeasured service roofs remain estimates.'
    assets=[];counts={}
    for asset in PLAN['assets']:
        b=Builder(asset,scene)
        if asset['id']=='upsala-clubhouse':clubhouse(b,asset)
        else:auxiliary(b,asset)
        record,count=b.finalize();assets.append(record);counts[asset['id']]=count
    output=dict(schemaVersion=1,groundId='upsala',frame=PLAN['frame'],assets=assets)
    assert sum(counts.values())<100000
    runtime=ROOT/'apps/golf/src/engine/scenery/upsala-authored-meshes.json'
    runtime.write_bytes((json.dumps(output,separators=(',',':'))+'\n').encode('utf-8'))
    # Library write is safe in the user's live Blender. A separate background
    # export converts it to a normal editable .blend and exports GLB.
    blend=OUT/'upsala-facilities.blend'
    bpy.data.libraries.write(str(blend),{scene},fake_user=True,compress=True)
    report=dict(sceneName=scene.name,anchorLocalXZ=PLAN['anchorLocalXZ'],anchorHeightRH2000=AH,
                assets=len(assets),municipalParts=sum(len(a['features']) for a in PLAN['assets']),triangles=sum(counts.values()),trianglesByAsset=counts,
                meshJsonBytes=runtime.stat().st_size,meshJsonSha256=hashlib.sha256(runtime.read_bytes()).hexdigest(),
                preservedLiveScene=bpy.context.window.scene==original_scene if bpy.context.window else True,preservedLiveFile=bpy.data.filepath==original_file,
                hiddenLowerRoofs=HIDDEN_ROOFS,
                blendPath=str(blend.relative_to(ROOT)).replace('\\','/'),blenderVersion=bpy.app.version_string)
    (OUT/'model-build-report.json').write_bytes((json.dumps(report,indent=2)+'\n').encode('utf-8'));print(json.dumps(report))

if __name__=='__main__':main()
