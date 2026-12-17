"""Run Blender in background with --factory-startup --python scripts/architecture.py."""
import bpy, math, json
from pathlib import Path
from mathutils import Vector
root = Path(__file__).resolve().parents[1]
out = root/'public'/'architecture'
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
palette = dict(stone='efe4c9',wall='e4b28a',roof='aa5540',beam='523f32',glass='34616a',light='a5d6cc',metal='427e75',plant='66943e',brass='e8a74a',soil='997351',chalk='fffcdf',brick='bc4632')
materials = {}
def rgb(h):
    return tuple(((int(h[k:k+2],16)/255+.055)/1.055)**2.4 for k in (0,2,4))+(1,)
for key,h in palette.items():
    m=bpy.data.materials.new(key)
    m.diffuse_color=rgb(h)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=rgb(h)
    shader.inputs['Roughness'].default_value=.67
    materials[key]=m
def part(x,y,z,w,d,h,key,angle=0,top=1,n=4):
    # Tapered horizontal courses, clock faces, finials and planters
    start=len(verts)
    for level,radius in [(-.5,1),(.5,top)]:
        for i in range(n):
            a=(i+.5)*math.tau/n
            scale=math.sqrt(2) if n==4 else 1
            u,v=math.cos(a)*w*radius*scale/2,math.sin(a)*d*radius*scale/2
            verts.append((x+u*math.cos(angle)-v*math.sin(angle),y+u*math.sin(angle)+v*math.cos(angle),z+level*h))
    faces.extend([tuple(start+i for i in reversed(range(n))),tuple(start+n+i for i in range(n))])
    for i in range(n):
        j=(i+1)%n
        faces.append((start+i,start+j,start+n+j,start+n+i))
    keys.extend([key]*(n+2))
def shrub(x,y,z,s):
    part(x,y,z+.11*s,.55*s,.55*s,.28*s,'soil',top=1.25,n=8)
    part(x,y,z+.43*s,.55*s,.55*s,.44*s,'plant',top=.84,n=7)
    part(x,y,z+.77*s,.45*s,.45*s,.28*s,'plant',top=.1,n=7)
def house(tower,alt):
    part(0,0,.1,5.9,5.65,.2,'stone')
    part(0,0,.25,5.35,5,.15,'beam')
    part(0,0,1.19,4.94,4.52,1.84,'wall')
    for side in range(4):
        a=side*math.pi/2
        def face(x,y,z,w,d,h,k):
            part(x*math.cos(a)-y*math.sin(a),x*math.sin(a)+y*math.cos(a),z,w,d,h,k,a)
        depth=2.26 if side%2==0 else 2.47
        for j in range(-2,3):
            face(j*.87,-depth,1.09,.77,.11,1.36,'beam')
            face(j*.87,-depth-.065,1.12,.65,.045,1.18,'glass')
            face(j*.87,-depth-.1,1.45,.65,.04,.045,'stone')
        for j in [-1,1]:face(j*2.15,-depth,1.2,.21,.32,1.85,'stone')
        if side==0:
            for j in range(13):
                face((j-6)*.38,-2.64,1.84,.38,.86,.12,'roof' if j%2==0 else 'chalk')
                face((j-6)*.38,-3.04,1.74,.38,.1,.18,'roof' if j%2==0 else 'chalk')
    part(0,0,2.12,5.34,4.98,.24,'stone')
    for level in range(4 if tower else 1):
        h=2.23+level*1.24
        w=4.55-(.55 if alt and level>=2 else 0)
        part(0,0,h+.55,w,w,1.12,'wall')
        for side in range(4):
            a=side*math.pi/2
            for j in [-1,0,1]:
                x=j*w*.294
                face(x,-w/2,h+.57,w*.222,.13,.9,'beam')
                face(x,-w/2-.071,h+.59,w*.186,.06,.72,'glass')
                face(x,-w/2-.106,h+.6,.052,.035,.74,'stone')
                face(x,-w/2-.12,h+.14,w*.243,.27,.1,'stone')
                if not tower:face(x,-w/2-.16,h+.28,w*.21,.25,.19,'plant')
        part(0,0,h+1.17,w+.35,w+.35,.18,'stone')
    z=h+1.27
    if tower:
        part(0,0,z+.16,w+.32,w+.32,.32,'roof')
        part(0,0,z+.31,w-.04,w-.04,.09,'stone')
        if alt:
            part(0,0,z+.78,2.4,2.4,.92,'wall')
            for i in range(4):
                a=i*math.pi/2
                face(0,-1.2,z+.8,1.6,.08,.44,'glass')
            part(0,0,z+1.61,2.87,2.87,.84,'roof',top=.52)
            part(0,0,z+2.43,1.5,1.5,.85,'metal',top=.09)
            part(0,0,z+2.95,.18,.18,.28,'brass',n=8)
        else:
            part(-.54,.46,z+.92,2.5,2.25,1.2,'wall')
            part(-.54,.46,z+1.56,2.87,2.65,.18,'roof')
            for i in range(3):part(-1.3+.75*i,-.69,z+.92,.53,.14,.76,'glass')
            for x in [-1.55,1.55]:
                for y in [-1.53,1.53]:shrub(x,y,z+.36,1)
            part(.95,.7,z+1.55,.09,.09,2.45,'beam')
            part(1.4,.7,z+2.44,.93,.09,.57,'brass')
    elif alt:
        part(0,0,z+.2,5.2,5.1,.4,'roof')
        part(0,0,z+.41,4.85,4.75,.13,'stone')
        for i in [-1,1]:
            for j in [-1,1]:shrub(1.74*i,1.74*j,z+.5,1.25)
        for j in [-1,1]:part(0,j*.72,z+1,2.88,.16,1,'metal')
        part(0,0,z+1.75,3.4,2.34,.68,'light',top=.54)
        for j in [-1,0,1]:part(j*.77,0,z+1.62,.07,2.36,.12,'stone')
    else:
        part(0,0,z+.73,5.32,5.22,1.61,'roof',top=.46)
        for j in range(4):part(0,0,z+.17+j*.36,5.22-j*.63,5.12-j*.63,.09,'roof')
        part(0,0,z+1.58,2.6,2.52,.16,'beam')
        part(-1.29,.61,z+1.68,.62,.67,1.51,'wall')
        part(-1.29,.61,z+2.41,.77,.8,.17,'stone')
    for s in [-1,1]:shrub(2.53*s,-2.68,.07,.95)
def tilt(x,y,z,w,d,h,key,a,axis=0,n=4):
    start=len(verts)
    part(x,y,z,w,d,h,key,n=n)
    for i in range(start,len(verts)):
        p=list(verts[i]); u=p[axis]-(x if axis==0 else y); v=p[2]-z
        p[axis]+=(math.cos(a)-1)*u-math.sin(a)*v
        p[2]+=math.sin(a)*u+(math.cos(a)-1)*v
        verts[i]=tuple(p)

def landmark(name):
    part(0,0,.1,6,5.95,.2,'stone')
    def disk(z,w,h,k,t=1):part(0,0,z,w,w,h,k,top=t,n=16)
    def ring(z,r,h,num,key='glass'):
        for i in range(num):
            a=math.tau*i/num
            part(math.sin(a)*r,-math.cos(a)*r,z,r*3.4/num,.13,h,key,a)
    def windows(x,y,z,num,w):
        for i in range(num):
            a=x+(i-(num-1)/2)*w
            part(a,y,z,w*.64,.12,.85,'glass')
            part(a,y-.06,z-.43,w*.75,.18,.09,'chalk')
            part(a,y-.07,z+.17,w*.65,.05,.045,'stone')
    if name=='beacon':
        disk(.54,4.4,.68,'beam',.95)
        for i in range(5):
            d=3.84-i*.32
            disk(1.49+i*1.22,d,1.22,'chalk' if i%2==0 else 'brick',(d-.32)/d)
            if i%2==0:ring(1.49+i*1.22,(d-.18)/2,.58,8)
        disk(7,3.44,.31,'beam')
        disk(7.76,2.16,1.25,'brass')
        ring(7.76,1.08,1.28,10,'beam')
        disk(8.69,3,.79,'brick',.16)
        disk(9.24,.29,.53,'brass')
        part(0,-1.78,1.11,1.15,.52,1.84,'metal')
        for i in range(3):part(0,-2.7+i*.3,.29+i*.14,1.6,.32,.24,'stone')
    if name=='observatory':
        disk(.42,5.88,.46,'beam')
        disk(1.94,5.34,2.6,'wall')
        ring(1.95,2.62,1.6,16)
        disk(3.22,5.94,.32,'stone')
        for i in range(7):
            r=math.cos(i*math.pi/14); t=math.cos((i+1)*math.pi/14)
            z0=math.sin(i*math.pi/14); z1=math.sin((i+1)*math.pi/14)
            disk(3.37+(z0+z1)*1.36,5.36*r,2.72*(z1-z0),'metal',max(.015,t/r))
        tilt(1.37,-.36,5.47,1.18,1.18,3.86,'beam',-.93,n=12)
        tilt(2.87,-.36,6.58,1.55,1.55,.55,'brass',-.93,n=12)
        tilt(3.1,-.36,6.75,1.27,1.27,.12,'glass',-.93,n=12)
    if name=='canal':
        for j,x in enumerate([-1.38,1.38]):
            h=5.1+j*1.28
            key='brick' if not j else 'wall'
            part(x,0,h/2+.16,2.7,4.73,h,key)
            for side in [-1,1]:
                for level in range(4+j):windows(x,side*2.4,1+level*1.24,2,1.14)
                for k in range(4):part(x,side*2.36,h+.34+k*.37,2.68-k*.6,.32,.42,key)
                part(x,side*2.36,h+1.83,.96,.45,.12,'stone')
                part(x,side*2.55,h+.7,.51,.1,.54,'glass')
            for i in [-1,1]:tilt(x+i*.68,0,h+.87,1.99,4.46,.18,'roof',-i*.8)
            for k in range(4+j):
                for y in [-1.32,0,1.32]:part(x+(1 if j else -1)*1.36,y,1+k*1.24,.14,.72,.84,'glass')
            part(x,-2.55,1.75,2.57,.73,.15,'chalk')
            part(x,-2.53,.87,.71,.19,1.42,'metal')
    if name=='exchange':
        for k in range(3):part(0,0,.27+k*.2,5.98-k*.38,5.97-k*.28,.21,'stone')
        part(0,0,2.23,4.7,3.21,3,'wall')
        windows(0,-1.63,2.26,5,.9)
        for i in [-1,1]:
            for j in range(6):
                x=(j-2.5)*.92
                part(x,2.23*i,2.23,.39,.39,3,'chalk',top=.83,n=10)
                for z in [.91,3.59]:part(x,2.23*i,z,.59,.6,.2,'stone')
            for j in range(3):part(i*2.36,1.06*(j-1),2.15,.1,.74,1.79,'glass')
            tilt(1.41*i,0,4.65,3.22,5.63,.29,'roof',-i*.42)
        part(0,0,3.94,5.68,5.34,.52,'stone')
        for i in range(10):part(0,0,4.19+i*.12,5.64-i*.56,5.37,.13,'chalk')
        part(0,-2.7,4.52,.77,.1,.59,'brass')
    if name=='pagoda':
        for i in range(4):
            z=.22+i*1.83; w=5.2-.71*i
            part(0,0,z+.57,w-.82,w-.82,1.25,'brick')
            for j in range(4):
                a=math.pi*j/2
                part(math.sin(a)*(w-.82)/2,-math.cos(a)*(w-.82)/2,z+.63,w-.95,.1,.66,'glass',a)
                for k in [-1,0,1]:
                    d=(w-.92)*.42*k
                    part(math.sin(a)*(w-.7)/2+math.cos(a)*d,-math.cos(a)*(w-.7)/2+math.sin(a)*d,z+.62,.13,.15,1.26,'brass',a)
            part(0,0,z+1.32,w+.65,w+.65,.21,'beam')
            part(0,0,z+1.69,w+.69,w+.69,.62,'roof',top=.56)
            for x in [-1,1]:
                for y in [-1,1]:part(x*w/2,y*w/2,z+1.56,.49,.49,.57,'roof',top=.1)
        disk(7.88,.76,1.2,'brass',.08)
    if name=='mill':
        disk(2.58,5.18,4.85,'wall',.57)
        disk(5,4.06,.26,'beam')
        disk(5.91,4.07,1.62,'roof',.12)
        ring(1.28,2.28,1.28,8)
        ring(3.77,1.76,.84,8)
        tilt(0,-2.1,4,.59,.59,1.9,'beam',1.57,1,n=8)
        for i in range(4):
            a=math.pi*i/2+.6
            tilt(math.cos(a)*1.66,-2.81,4+math.sin(a)*1.66,3.5,.15,.2,'beam',a)
            tilt(math.cos(a)*2.12,-2.83,4+math.sin(a)*2.12,2.4,.1,.62,'chalk',a)
            for j in range(5):
                t=1.04+.52*j
                tilt(math.cos(a)*t,-2.91,4+math.sin(a)*t,.07,.08,.7,'beam',a)
    if name=='loft':
        for i in range(6):
            z=.87+i*1.23
            x=math.sin(i*1.6)*.6
            part(x,0,z,4.06,4.14,1.21,'glass')
            part(x,0,z+.58,4.69,4.82,.2,'chalk')
            for k in range(4):
                for j in [-1,1]:
                    part(x+j*2.04,-1.68+k*1.09,z,.14,.12,1.13,'stone')
                    part(x-1.68+k*1.09,j*2.06,z,.13,.14,1.13,'stone')
            part(x,2.26*(-1)**i,z-.44,3.9,.45,.42,'plant')
        part(0,0,7.94,2,2,.9,'wall')
        part(0,0,8.49,2.3,2.3,.26,'roof')
        for a in [-1,1]:shrub(a*1.6,-1.54,7.7,.9)
    for x in [-2.55,2.55]:shrub(x,-2.63,.2,1.3)


models={}
objs=[]
for i,name in enumerate(['studio','tower','garden','spire','beacon','observatory','mill','loft','pagoda','exchange','canal']):
    verts,faces,keys=[],[],[]
    if i<4:house(i%2,i>=2)
    else:landmark(name)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    for m in materials.values():mesh.materials.append(m)
    for p,k in zip(mesh.polygons,keys):p.material_index=list(materials).index(k)
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    objs.append(obj)
    bevel=obj.modifiers.new('Soft masonry edges','BEVEL')
    bevel.width=.028
    bevel.segments=2
    mesh.calc_loop_triangles()
    models[name]=dict(vertices=[round(v,4) for p in mesh.vertices for v in (p.co.x,p.co.z,-p.co.y)],faces=[[t.material_index,*t.vertices] for t in mesh.loop_triangles])
(out/'town.json').write_text(json.dumps(dict(palette=palette,models=models),separators=(',',':')))
scene.render.engine='CYCLES'
scene.cycles.samples=10
scene.cycles.use_denoising=True
scene.render.resolution_x=scene.render.resolution_y=640
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.world=bpy.data.worlds.new('Daylight')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.87,.94,1,1)
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
bpy.ops.object.light_add(type='AREA',location=(-5,-8,14))
light=bpy.context.object
light.data.energy=2300
light.data.shape='DISK'
light.data.size=7
light.rotation_euler=(Vector((0,0,2))-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
for i,obj in enumerate(objs):
    for other in objs:other.hide_render=other!=obj
    if i<4 and (out/(obj.name+'.png')).exists():continue
    cam.data.ortho_scale=12.6 if i%2 or i>=4 else 10.3
    center=Vector((0,0,obj.dimensions.z*.49))
    cam.location=center+Vector((8,-13,8))
    cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    scene.render.filepath=str(out/(obj.name+'.png'))
    bpy.ops.render.render(write_still=True)
for i,obj in enumerate(objs):
    obj.hide_render=False
    obj.location.x=(i%4-1.5)*8
    obj.location.y=(i//4-1)*8
cam.data.ortho_scale=43
(root/'.work').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'.work'/'Blockyard-Landmarks.blend'))
