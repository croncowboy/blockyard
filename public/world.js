import {streetLife} from './residents.js';
import {architecture,styleOf} from './architecture.js';
import * as THREE from './vendor/three.module.min.js';
import {plotAt} from './plots.js';
const $=selector=>document.querySelector(selector);
export function createTown({onSelect,onBuild,onNotice,onInspect}) {
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
let activityEnabled=true,evening=false;
const selectToken=onSelect,openBuild=onBuild,notify=onNotice;
const world=$('#world'), scene=new THREE.Scene();
const camera=new THREE.OrthographicCamera(-25,25,20,-20,.1,200);
let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}catch{ $('#loader').innerHTML='<p>This browser could not start the 3D view.</p><p>You can still explore the token inspector and blueprints.</p>'; }
if(renderer){renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;world.appendChild(renderer.domElement);}
const hemisphere=new THREE.HemisphereLight('#fff9e9','#98a087',2.12);scene.add(hemisphere);
const sunlight=new THREE.DirectionalLight('#fff0cf',3.7);sunlight.position.set(-18,32,18);sunlight.castShadow=true;sunlight.shadow.mapSize.set(2048,2048);Object.assign(sunlight.shadow.camera,{left:-57,right:57,top:57,bottom:-57,far:180});sunlight.position.multiplyScalar(2.2);sunlight.shadow.camera.updateProjectionMatrix();sunlight.shadow.normalBias=.035;sunlight.shadow.bias=-.0002;sunlight.shadow.radius=4;scene.add(sunlight);
const city=new THREE.Group();scene.add(city);
const materials=new Map();const cubeGeo=new THREE.BoxGeometry(1,1,1);
function material(color){if(!materials.has(color))materials.set(color,new THREE.MeshStandardMaterial({color,roughness:.85}));return materials.get(color);}
function box(parent,x,y,z,w,h,d,color,shadow=true){const mesh=new THREE.Mesh(cubeGeo,material(color));mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.castShadow=shadow;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function cylinder(parent,x,y,z,r1,r2,h,color,segments=8){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,segments),material(color));mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
let seed=18;function rand(){seed=(seed*16807)%2147483647;return(seed-1)/2147483646;}
function tree(parent,x,z,scale=1){const group=new THREE.Group();group.position.set(x,.28,z);group.scale.setScalar(scale);parent.add(group);cylinder(group,0,.62,0,.1,.14,1.25,'#96836a',6);const shades=['#9caf78','#aaba84','#889e6e'];for(let i=0;i<3;i++){const leaf=new THREE.Mesh(new THREE.IcosahedronGeometry(.67-i*.08,0),material(shades[i]));leaf.position.set(i===1?.25:i===2?-.22:0,1.32+i*.36,i===1?.08:0);leaf.scale.y=1.25;leaf.rotation.y=i;leaf.castShadow=true;group.add(leaf);} }
function planter(parent,x,z){box(parent,x,.32,z,1.1,.3,1.1,'#dcd7c4');box(parent,x,.48,z,.94,.03,.94,'#809667');tree(parent,x,z,.95);}
function lamp(parent,x,z){cylinder(parent,x,1.45,z,.045,.065,2.6,'#748075');box(parent,x,2.82,z,.36,.09,.36,'#717e70');const light=box(parent,x,2.69,z,.24,.23,.24,'#fff5ce',false);light.material=new THREE.MeshStandardMaterial({color:'#fff4ce',emissive:'#ffe4a0',emissiveIntensity:.35});lamps.push(light.material);}
const lamps=[];
const ground=box(city,0,-.75,0,36,1,36,'#cfdbb7');
box(city,0,-.19,0,36,.13,36,'#c6d3ac');
box(city,0,-.1,0,32.6,.12,32.6,'#d4d9c6');
const roads=new THREE.Group();city.add(roads);
[-5,5].forEach(p=>{box(roads,p,.01,0,2.3,.05,33,'#b7bcb0',false);box(roads,0,.02,p,33,.05,2.3,'#b7bcb0',false);for(let n=-15;n<16;n+=2){if(Math.abs(n+5)>1.8&&Math.abs(n-5)>1.8){box(roads,p,.05,n,.065,.012,.72,'#e9eddd',false);box(roads,n,.06,p,.72,.012,.065,'#e9eddd',false);}}});
[-5,5].forEach(x=>[-5,5].forEach(z=>{for(let i=0;i<5;i++){for(const dir of [-1,1]){box(roads,x-.8+i*.4,.07,z+dir*1.65,.2,.012,.65,'#eef0e3',false);box(roads,x+dir*1.65,.08,z-.8+i*.4,.65,.012,.2,'#eef0e3',false);}}}));
for(const x of [-10,0,10])for(const z of [-10,0,10]){box(city,x,.13,z,7.55,.3,7.55,'#e3e4d6');box(city,x,.295,z,7.1,.03,7.1,'#efeee2');}
for(let i=-15;i<=15;i+=5){tree(city,-16.5,i,.8+rand()*.5);tree(city,16.5,i,.8+rand()*.5);if(i!==0){tree(city,i,-16.5,.8+rand()*.4);tree(city,i,16.5,.8+rand()*.4);}}
// Buildings share geometry and materials; individual pieces keep the miniature legible up close.
const buildings=new Map(), targets=[], labels=[], windowMaterials=[];
function sign(parent,text,x,y,z,w,h,color){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,512,128);ctx.fillStyle='#fffce9';ctx.font='600 64px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,70);const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:texture}));mesh.position.set(x,y,z);parent.add(mesh);}
function addLabel(token,height){const label=document.createElement('button');label.className='building-label';label.dataset.token=token.key;label.setAttribute('aria-label',`Inspect ${token.name}, ${token.symbol}, plot ${token.plot}, built by ${token.builder}`);label.innerHTML='<i class="label-dot"></i><b></b><span class="label-change"></span>';label.querySelector('b').textContent='$'+token.symbol;label.onclick=()=>label.trade&&streetEnabled?onInspect(token,label.trade):selectToken(token,true);$('#labels').appendChild(label);labels.push({element:label,token,point:new THREE.Vector3(token.x,height,token.z)});}
const masonry=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88});
function makeBuilding(token,animate=false){
  const group=new THREE.Group();group.position.set(token.x,.31,token.z);group.userData.token=token;city.add(group);const floors=token.floors,h=floors*1.22,w=token.plot===6?5.2:4.3,d=4.1;
  const geometry=architecture(token);
  if(geometry){
    const mesh=new THREE.Mesh(geometry,masonry);
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
    const variation=(token.mint.charCodeAt(4)%7-3)*.048;
    if(token.source==='migration')mesh.scale.y=1+variation;
    if(['tower','studio','garden','spire'].includes(styleOf(token)))sign(group,token.symbol.slice(0,11),0,2.12*mesh.scale.y,2.52,2.9,.43,token.trim);
    tree(group,-3.04,-2.45,1.12);
    tree(group,3.12,1.3,.86);
    lamp(group,-3.07,3.19);
    group.traverse(o=>{if(o.isMesh)o.userData.token=token;});
    targets.push(group);
    buildings.set(token.key,group);
    addLabel(token,geometry.boundingBox.max.y*mesh.scale.y+.8);
    if(animate){group.scale.y=.02;group.userData.growing=true;}
    return group;
  }
  box(group,0,.13,0,w+.55,.26,d+.55,'#d0cebb');box(group,0,h/2+.28,0,w,h,d,token.color);
  const glass=new THREE.MeshStandardMaterial({color:'#6d8c7c',roughness:.45,metalness:.12,emissive:'#ffd68e',emissiveIntensity:0});windowMaterials.push(glass);
  for(let f=0;f<floors;f++){
    box(group,0,.37+f*1.22,0,w+.18,.12,d+.17,'#edecdb');
    for(let j=0;j<3;j++){const x=-w/2+.77+j*(w-1.54)/2,y=1+f*1.22;
      box(group,x,y,d/2+.06,.76,.83,.1,token.trim,false);const pane=box(group,x,y+.025,d/2+.125,.6,.66,.025,'#759381',false);pane.material=glass;
      box(group,x,y,d/2+.15,.035,.76,.028,token.color,false);
      for(const side of [-1,1]){const z=-1.23+j*1.23;box(group,side*(w/2+.055),y,z,.09,.82,.7,token.trim,false);const p=box(group,side*(w/2+.11),y+.025,z,.025,.65,.54,'#759381',false);p.material=glass;}
    }
  }
  box(group,0,h+.37,0,w+.4,.24,d+.4,'#e8e6d5');box(group,0,h+.51,0,w-.3,.09,d-.3,token.trim);
  for(const x of [-1,1])box(group,x*(w/2-.06),h+.75,0,.12,.48,d,token.color);for(const z of [-1,1])box(group,0,h+.75,z*(d/2-.07),w,.48,.12,token.color);
  box(group,-.65,h+.89,-.55,1.3,.68,1.2,'#cbcdbd');for(let a=0;a<5;a++)box(group,-.65,h+1.25,-.95+a*.18,.98,.025,.05,'#8f9b8a',false);
  if(floors>=4){box(group,.8,h+.83,.6,1.05,.42,1.1,token.color);cylinder(group,.8,h+1.4,.6,.02,.04,.8,'#76836d',6);}
  // Recessed shopfront, canopy, and street-level sign.
  box(group,0,.89,d/2+.16,1.1,1.12,.15,token.trim);box(group,0,.91,d/2+.25,.78,.95,.025,'#a6b7a0',false);
  const canopy=box(group,0,1.66,d/2+.58,w+.25,.14,1.12,token.trim);canopy.rotation.x=.1;
  for(let i=0;i<8;i++)box(group,-w/2+.28+i*(w/8),1.59,d/2+1.06,w/16,.22,.08,i%2?'#f1efdb':token.color,false);
  sign(group,token.symbol,0,2.06,d/2+.14,w-.45,.52,token.trim);
  box(group,0,.15,d/2+.62,2.8,.14,.7,'#d4d1bd');box(group,0,.06,d/2+1,3,.09,.4,'#d4d1bd');
  planter(group,-3,2.8);if(token.plot%2)planter(group,3,-2.65);else tree(group,2.95,-2.6,.82);
  lamp(group,3.12,3.06);
  if(token.plot===5){for(let i=0;i<3;i++){box(group,-1.5+i*1.4,h+.7,1,1,.3,.6,'#aaad87');tree(group,-1.5+i*1.4,1,.5);group.children.at(-1).position.y=h+.65;}}
  if(token.plot===2){cylinder(group,.4,h+1.8,.1,.12,.25,2.3,'#9aa79a');const dome=new THREE.Mesh(new THREE.SphereGeometry(1,12,8,0,Math.PI*2,0,Math.PI/2),material('#dce3ce'));dome.position.set(.4,h+1.05,.1);group.add(dome);}
  if(token.plot===4){const roof=new THREE.Mesh(new THREE.ConeGeometry(3.3,1.5,4),material('#8f9b7d'));roof.rotation.y=Math.PI/4;roof.position.y=h+1.5;roof.scale.z=.85;group.add(roof);}
  group.traverse(obj=>{if(obj.isMesh)obj.userData.token=token;});targets.push(group);buildings.set(token.key,group);addLabel(token,h+(token.plot===2?3.1:1.5));if(animate){group.scale.y=.02;group.userData.growing=true;}return group;
}


const park=new THREE.Group();city.add(park);box(park,0,.33,0,6.65,.1,6.65,'#bacb9c');box(park,0,.4,0,1.1,.05,6.7,'#e9e5cf');box(park,0,.41,0,6.7,.05,1.1,'#e9e5cf');cylinder(park,0,.47,0,1.43,1.43,.2,'#dedccb',32);cylinder(park,0,.59,0,1.21,1.21,.12,'#9bbec0',32);cylinder(park,0,.8,0,.4,.52,.5,'#dddfce',16);cylinder(park,0,1.04,0,.77,.77,.11,'#e4e5d4',20);cylinder(park,0,1.09,0,.65,.65,.06,'#99bdba',20);cylinder(park,0,1.28,0,.08,.13,.4,'#dfe1d3',8);
for(const x of [-2.5,2.5])for(const z of [-2.5,2.5])tree(park,x,z,1.1);
for(const z of [-2,2]){box(park,1.7,.68,z,1.05,.12,.45,'#ab9779');box(park,1.7,.91,z-.21,1.05,.4,.08,'#ab9779');box(park,1.34,.48,z,.08,.32,.3,'#7b8977');box(park,2.07,.48,z,.08,.32,.3,'#7b8977');}
lamp(park,-3,3);lamp(park,3,-3);

const construction=new THREE.Group();construction.position.set(10,.3,10);city.add(construction);box(construction,0,.05,0,6.6,.1,6.6,'#d9cfad');
for(const x of [-2.5,2.5])for(const z of [-2.5,2.5]){box(construction,x,.8,z,.14,1.6,.14,'#ddbc6f');}
for(let i=0;i<6;i++){box(construction,-2.5+i,.7,2.6,.65,.45,.08,i%2?'#697b65':'#e8c678');box(construction,2.6,.7,-2.5+i,.08,.45,.65,i%2?'#697b65':'#e8c678');}
box(construction,-1,.32,1,1.6,.5,.8,'#ad9a73');for(let i=0;i<3;i++)box(construction,.5,.21+i*.2,-1.2,1.8,.13,.8,'#b9b09a');
const crane=new THREE.Group();construction.add(crane);crane.position.set(-1.8,0,-1.7);
for(const x of [-.3,.3])for(const z of [-.3,.3])box(crane,x,3.8,z,.085,7.6,.085,'#c7a356');
for(let i=0;i<8;i++){box(crane,0,.45+i*.9,0,.68,.07,.68,'#d8b56a');const beam=box(crane,0,.85+i*.85,.3,.07,1,.07,'#b79550');beam.rotation.z=i%2?.62:-.62;}
box(crane,1.45,7.7,0,6.2,.21,.57,'#d8b56a');for(let i=0;i<9;i++)box(crane,-1.3+i*.65,8,0,.045,.65,.55,'#d8b56a');box(crane,1.4,8.3,0,6.1,.06,.54,'#c6a45c');box(crane,-1.4,7.4,0,1,.65,.8,'#a7a78b');box(crane,.6,7.27,0,.9,.65,.76,'#e1c98a');box(crane,.65,7.34,.39,.55,.32,.025,'#809886');const cable=box(crane,3.3,5.8,0,.025,3.5,.025,'#687e65');box(crane,3.3,4,0,.25,.18,.24,'#d4b163');
const plotLabel=document.createElement('button');plotLabel.className='building-label plot';plotLabel.textContent='+ BUILD HERE';plotLabel.setAttribute('aria-label','Construct a building on the available plot');plotLabel.onclick=openBuild;$('#labels').appendChild(plotLabel);const nextPlotLabel={element:plotLabel,point:new THREE.Vector3(10,1.2,10)};labels.push(nextPlotLabel);

const selection=new THREE.Group();city.add(selection);
for(const x of [-3.7,3.7])for(const z of [-3.7,3.7]){box(selection,x,.4,z-Math.sign(z)*.4,.06,.035,.85,'#729957',false);box(selection,x-Math.sign(x)*.4,.4,z,.85,.035,.06,'#729957',false);}
function updateSelection(token){selection.position.set(token.x,0,token.z);}
const people=[],vehicles=[];
function person(x,z,color,index){const group=new THREE.Group();const skin=['#dab799','#c29a74','#a58063'][index%3];box(group,0,.48,0,.22,.34,.18,color);box(group,0,.79,0,.23,.23,.23,skin);box(group,0,.925,-.01,.25,.08,.25,index%3===0?'#e6c974':'#6d6857');const left=box(group,-.065,.19,0,.085,.27,.1,'#718173');const right=box(group,.065,.19,0,.085,.27,.1,'#718173');box(group,-.16,.47,0,.07,.3,.1,skin);box(group,.16,.47,0,.07,.3,.1,skin);group.position.set(x,.3,z);city.add(group);people.push({group,left,right,t:rand()*Math.PI*2,axis:index%2?'x':'z',base:index%2?z:x,speed:.4+rand()*.4,start:index%2?x:z});}
const clothes=['#809771','#c69b80','#a9b9bf','#d5c692','#b6aac3','#799c97'];
for(let j=0;j<16;j++){
  const n=(j%4-1.5)*6.7, lane=j%8<4?-3.49:3.49;
  person(j%2?n:lane,j%2?lane:n,clothes[j%6],j);
}
function car(index){const group=new THREE.Group();const color=['#d3af79','#a7bca5','#c9ad9b','#a4b4bc'][index%4];box(group,0,.3,0,.64,.35,1.27,color);box(group,0,.6,-.04,.53,.3,.67,color);box(group,0,.6,.3,.47,.24,.03,'#647e73');box(group,0,.6,-.38,.47,.23,.03,'#647e73');for(const x of [-.35,.35])for(const z of [-.39,.39]){const wheel=cylinder(group,x,.17,z,.13,.13,.09,'#677265',8);wheel.rotation.z=Math.PI/2;}for(const x of [-.21,.21])box(group,x,.36,.65,.12,.1,.025,'#f5edc2',false);city.add(group);vehicles.push({group,t:index/6,speed:.013+index*.001});}
for(let i=0;i<6;i++)car(i);
const life=streetLife({city,box,reducedMotion,onInspect,world,camera});
const retiring=[];
let streetEnabled=true;
$('#street-toggle').onclick=()=>{
  streetEnabled=!streetEnabled;
  if(!streetEnabled)for(const {element:el} of labels){
    clearTimeout(el.tradeTimer);el.trade=null;el.classList.remove('in-trade','street-buy','street-sell');el.querySelector('.flow-value')?.remove();
  }
  lastProjection='';
  life.toggle(streetEnabled);
  $('#street-toggle').setAttribute('aria-pressed',String(streetEnabled));
  notify(streetEnabled?'Green enters on buys. Orange leaves on sells. Select a resident to inspect a trade.':'Trade residents hidden. Activity stays live.');
};
let extent=10,visible=true,nextPlotIndex=0;
let yaw=.78,pitch=.66,zoom=1,dragStart=null,lastPointer=null,dragDistance=0;
const target=new THREE.Vector3(0,1.2,0);
let glide=null,overview=true;
const townView=$('.town-view');
function exploring(value){
  overview=!value;
  townView.classList.toggle('exploring',value);
  lastProjection='';
}
const fingers=new Map();
let pinch=null;
function moveTo(point,scale){
  glide={from:target.clone(),to:point,start:performance.now(),zoom,scale};
  if(reducedMotion){target.copy(point);setZoom(scale);glide=null;}
}
function overviewZoom(){
  const aspect=world.clientWidth/Math.max(1,world.clientHeight);
  const size=Math.max(35,47/aspect);
  return Math.min(1, size*aspect/((innerWidth<761?2.86:2.98)*(extent+5)+5), size/(1.75*(extent+5)+10));
}
function resize(){if(!renderer)return;const width=world.clientWidth,height=world.clientHeight;if(!width||!height)return;renderer.setSize(width,height);const aspect=width/height;const size=Math.max(35,47/aspect);camera.left=-size*aspect/2;camera.right=size*aspect/2;camera.top=size/2;camera.bottom=-size/2;camera.zoom=zoom;camera.updateProjectionMatrix();if(overview){glide=null;target.set(0,innerWidth<761?8:3.3,0);setZoom(overviewZoom());}}
function positionCamera(){camera.position.set(Math.sin(yaw)*Math.cos(pitch)*58,Math.sin(pitch)*58,Math.cos(yaw)*Math.cos(pitch)*58).add(target);camera.lookAt(target);}
function setZoom(value){zoom=Math.max(Math.min(.38,overviewZoom()*.74),Math.min(3.5,value));camera.zoom=zoom;camera.updateProjectionMatrix();$('#zoom-level').textContent=Math.round(zoom*100)+'%';}
const raycaster=new THREE.Raycaster();const pointer=new THREE.Vector2();
let hovered=null,hoverJob=0;
function hover(token){
  if(hovered===token)return;
  hovered=token;lastProjection='';
  world.style.cursor=hovered?'pointer':'';
}
world.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||e.buttons||hoverJob)return;
  hoverJob=requestAnimationFrame(()=>{
    hoverJob=0;
    if(dragStart||glide)return;
    const rect=world.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const person=life.pick(x,y,false);
    if(person){hover(person.token);return;}
    pointer.set(2*x/rect.width-1,1-2*y/rect.height);
    raycaster.setFromCamera(pointer,camera);
    hover(raycaster.intersectObjects(targets.filter(t=>t.visible),true)[0]?.object.userData.token||null);
  });
});
world.addEventListener('pointerleave',e=>{
  cancelAnimationFrame(hoverJob);hoverJob=0;
  if(!e.relatedTarget?.closest?.('.building-label'))hover(null);
});
$('#labels').addEventListener('pointerout',e=>{
  if(!e.relatedTarget?.closest?.('.building-label'))hover(null);
});
world.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==2)return;
  hover(null);glide=null;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);
  if(fingers.size>1){
    world.setPointerCapture(e.pointerId);
    const [[x,y],[u,v]]=[...fingers.values()];
    pinch={gap:Math.max(1,Math.hypot(x-u,y-v)),zoom,x:(x+u)/2,y:(y+v)/2};
    lastPointer=dragStart=null;return;
  }
  dragStart={x:e.clientX,y:e.clientY};lastPointer=dragStart;dragDistance=0;world.setPointerCapture(e.pointerId);world.classList.add('dragging');});
world.addEventListener('pointermove',e=>{if(!fingers.has(e.pointerId))return;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pinch&&fingers.size>=2){
    exploring(true);
    const [[x,y],[u,v]]=[...fingers.values()];
    setZoom(pinch.zoom*Math.hypot(x-u,y-v)/pinch.gap);
    const dx=(x+u)/2-pinch.x,dy=(y+v)/2-pinch.y;
    const scale=(camera.right-camera.left)/world.clientWidth/zoom;
    target.x-=(Math.cos(yaw)*dx+Math.sin(yaw)*dy/Math.sin(pitch))*scale;
    target.z+=(Math.sin(yaw)*dx-Math.cos(yaw)*dy/Math.sin(pitch))*scale;
    pinch.x=(x+u)/2;pinch.y=(y+v)/2;return;
  }
  if(!lastPointer)return;const dx=e.clientX-lastPointer.x,dy=e.clientY-lastPointer.y;dragDistance+=Math.abs(dx)+Math.abs(dy);if(dragDistance>5)exploring(true);if(e.shiftKey||e.buttons===2){const scale=(camera.right-camera.left)/world.clientWidth/zoom;target.x-=Math.cos(yaw)*dx*scale+Math.sin(yaw)*dy*scale;target.z+=Math.sin(yaw)*dx*scale-Math.cos(yaw)*dy*scale;}else{yaw-=dx*.005;pitch=Math.max(.3,Math.min(1.2,pitch+dy*.003));}lastPointer={x:e.clientX,y:e.clientY};});
world.addEventListener('pointerup',e=>{fingers.delete(e.pointerId);pinch=null;world.classList.remove('dragging');lastPointer=null;if(dragStart&&dragDistance<6){const rect=world.getBoundingClientRect();
const picked=life.pick(e.clientX-rect.left,e.clientY-rect.top,e.pointerType==='touch');
if(picked){dragStart=null;onInspect(picked.token,picked.trade);return;}
pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(targets.filter(t=>t.visible),true)[0];
const resident=raycaster.intersectObjects(life.targets.filter(t=>t.visible),true)[0];
if(resident&&(!hit||resident.distance<hit.distance)){life.inspect(resident);dragStart=null;return;}
const craneHit=raycaster.intersectObject(construction,true)[0];if(craneHit&&(!hit||craneHit.distance<hit.distance))openBuild();else if(hit)selectToken(hit.object.userData.token,true);}dragStart=null;});
world.addEventListener('pointercancel',e=>{fingers.delete(e.pointerId);pinch=null;lastPointer=null;dragStart=null;world.classList.remove('dragging');});
world.addEventListener('wheel',e=>{e.preventDefault();glide=null;exploring(true);setZoom(zoom*Math.exp(-e.deltaY*.0012));},{passive:false});
world.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Home'].includes(e.key)){e.preventDefault();glide=null;exploring(true);if(e.key==='ArrowLeft')yaw+=.1;if(e.key==='ArrowRight')yaw-=.1;if(e.key==='ArrowUp')pitch=Math.min(1.2,pitch+.08);if(e.key==='ArrowDown')pitch=Math.max(.3,pitch-.08);if(e.key==='+')setZoom(zoom+.1);if(e.key==='-')setZoom(zoom-.1);if(e.key==='Home')resetView();}});
function resetView(){yaw=.78;pitch=.63;exploring(false);moveTo(new THREE.Vector3(0,innerWidth<761?8:3.3,0),overviewZoom());}
$('#overview').onclick=resetView;
$('#zoom-in').onclick=()=>{exploring(true);glide=null;setZoom(zoom*1.23);};$('#zoom-out').onclick=()=>{exploring(true);glide=null;setZoom(zoom/1.23);};$('#reset-view').onclick=resetView;
$('#layer-toggle').onclick=()=>{lastProjection='';activityEnabled=!activityEnabled;$('#layer-toggle .toggle').classList.toggle('on',activityEnabled);$('#layer-toggle').setAttribute('aria-pressed',String(activityEnabled));document.querySelectorAll('.label-change').forEach(el=>el.hidden=!activityEnabled);notify(activityEnabled?'Market changes shown':'Market changes hidden');};
$('#day-toggle').onclick=()=>{evening=!evening;masonry.emissive.set(evening?'#3b240e':'#000000');hemisphere.intensity=evening?1.1:2.12;hemisphere.color.set(evening?'#b2bfd5':'#fff9e9');sunlight.intensity=evening?1.3:3.7;sunlight.color.set(evening?'#ffbb83':'#fff0cf');windowMaterials.forEach(m=>m.emissiveIntensity=evening?1.25:0);lamps.forEach(m=>m.emissiveIntensity=evening?2:.35);$('.town-view').style.background=evening?'radial-gradient(ellipse at 55% 48%,#d2d9d0 0%,#e8ebe2 70%,#f2f2e9 100%)':'';$('#day-toggle').setAttribute('aria-pressed',String(evening));$('#day-toggle').setAttribute('aria-label',evening?'Switch to daylight':'Switch to evening');};
let lastFrame=0,elapsed=0;
const projected=new THREE.Vector3();
const pixelsPerUnit=()=>world.clientHeight*zoom/(camera.top-camera.bottom);
let lastProjection='';
function placeLabels(){
  const width=world.clientWidth,height=world.clientHeight;
  const signature=[width,height,overview,zoom,yaw,pitch,target.x,target.y,target.z,labels.length].join('/');
  if(signature===lastProjection)return;
  lastProjection=signature;
  const frame=world.getBoundingClientRect();
  const used=['#street-toggle','.intro','.world-top','.world-controls','.town-stats','.district-marker','#overview'].map(s=>{
    const b=$(s).getBoundingClientRect();
    return [b.left-frame.left,b.top-frame.top,b.right-frame.left,b.bottom-frame.top];
  });
  // Budget labels by actual screen space, including small screens and manual zoom.
  const scale=pixelsPerUnit(),sparse=scale<12,mid=scale<18;
  townView.classList.toggle('wide-map',sparse);
  const priority=el=>el===document.activeElement?7:el!==plotLabel&&hovered?.key===el.dataset.token?6:
    el.classList.contains('selected')?5:el===plotLabel?4:el.classList.contains('watched')?3:el.classList.contains('in-trade')?2:1;
  let optional=sparse?(width<600?1:2):mid?(width<600?3:7):Infinity;
  const sorted=labels.map(({element,point})=>({element,point,rank:priority(element),w:element.offsetWidth,h:element.offsetHeight})).sort((a,b)=>b.rank-a.rank);
  for(const {element,point,w,h,rank} of sorted){
    if(rank<4&&(!optional||(sparse&&rank<3))){
      element.style.visibility='hidden';
      continue;
    }
    projected.copy(point).project(camera);
    const x=(projected.x+1)*width/2,y=(1-projected.y)*height/2;
    const l=x-w/2,r=x+w/2,top=y-h;
    const hide=Math.abs(projected.z)>1||l<3||r>width-3||top<3||y>height-3||used.some(([a,b,c,d])=>l<c+5&&r>a-5&&top<d+6&&y>b-6);
    element.style.visibility=hide?'hidden':'visible';
    if(!hide){
      if(rank<4)optional--;
      used.push([l,top,r,y]);
      element.style.transform='translate3d('+Math.round(l)+'px,'+Math.round(top)+'px,0)';
    }
  }
}
function frame(time){requestAnimationFrame(frame);const dt=Math.min((time-lastFrame)/1000,.06);lastFrame=time;if(document.hidden||!visible||!renderer)return;elapsed+=dt;
  if(glide){
    const t=Math.min(1,Math.max(0,(time-glide.start)/460)),k=1-(1-t)**4;
    target.lerpVectors(glide.from,glide.to,k);
    setZoom(glide.zoom+(glide.scale-glide.zoom)*k);
    if(t===1)glide=null;
  }
  positionCamera();
  if(!reducedMotion){people.forEach((p,i)=>{p.t+=dt*p.speed;p.group.position[p.axis]=p.start+Math.sin(p.t)*3.05;p.group.rotation.y=p.axis==='x'?Math.cos(p.t)>0?Math.PI/2:-Math.PI/2:Math.cos(p.t)>0?0:Math.PI;p.left.rotation.x=Math.sin(elapsed*6+i)*.28;p.right.rotation.x=-p.left.rotation.x;});vehicles.forEach(v=>{v.t=(v.t+dt*v.speed)%1;const t=v.t*4;let x,z,angle;if(t<1){x=-5.5+t*11;z=-5.5;angle=Math.PI/2;}else if(t<2){x=5.5;z=-5.5+(t-1)*11;angle=0;}else if(t<3){x=5.5-(t-2)*11;z=5.5;angle=-Math.PI/2;}else{x=-5.5;z=5.5-(t-3)*11;angle=Math.PI;}v.group.position.set(x,.14,z);v.group.rotation.y=angle;});cable.rotation.z=Math.sin(elapsed*.6)*.015;}
  camera.updateMatrixWorld();
  const unit=pixelsPerUnit();
  for(const p of people)p.group.scale.setScalar(Math.min(2.1,Math.max(1,10/unit)));
  life.frame(performance.now(),unit);
  for(let i=retiring.length-1;i>=0;i--){
    const group=retiring[i];group.scale.y=Math.max(0,group.scale.y-dt*2.5);
    if(!group.scale.y){retiring.splice(i,1);disposePlot(group);}
  }
  for(const group of buildings.values())if(group.userData.growing){group.scale.y=Math.min(1,group.scale.y+dt*.55);if(group.scale.y===1)group.userData.growing=false;}
  for(const group of buildings.values())group.visible=Math.hypot(group.position.x-target.x,group.position.z-target.z)<120/zoom;renderer.render(scene,camera);life.render(renderer);placeLabels();
}
new ResizeObserver(resize).observe(world);resize();positionCamera();if(renderer){$('#loader').remove();requestAnimationFrame(frame);}
world.addEventListener('contextmenu',e=>e.preventDefault());
// Only the street tiles are batched. Buildings keep independent pick targets.
const roadBatches=new Map();
function batchStreets(){
  for(const piece of [...roads.children]){
    if(piece.isInstancedMesh)continue;
    if(!roadBatches.has(piece.material))roadBatches.set(piece.material,{matrices:[]});
    const batch=roadBatches.get(piece.material);
    piece.updateMatrix();
    batch.matrices.push(piece.matrix);
    roads.remove(piece);
  }
  for(const [paint,batch] of roadBatches){
    if(batch.mesh?.count===batch.matrices.length)continue;
    if(!batch.mesh||batch.mesh.instanceMatrix.count<batch.matrices.length){
      if(batch.mesh){roads.remove(batch.mesh);batch.mesh.dispose();}
      batch.mesh=new THREE.InstancedMesh(cubeGeo,paint,Math.max(128,batch.matrices.length*2));
      batch.mesh.receiveShadow=true;
      batch.mesh.count=0;
      roads.add(batch.mesh);
    }
    for(let i=batch.mesh.count;i<batch.matrices.length;i++)batch.mesh.setMatrixAt(i,batch.matrices[i]);
    batch.mesh.count=batch.matrices.length;
    batch.mesh.instanceMatrix.needsUpdate=true;
    batch.mesh.boundingSphere=null;
  }
}
const terrain=new Set();
function ensurePlot(point){
  const key=point.x+','+point.z;
  if(terrain.has(key)||Math.max(Math.abs(point.x),Math.abs(point.z))<=10)return;
  terrain.add(key);
  box(city,point.x,-.75,point.z,10,1,10,'#cfdbb7');
  box(city,point.x,-.19,point.z,10,.13,10,'#c6d3ac');
  box(city,point.x,.13,point.z,7.55,.3,7.55,'#e3e4d6');
  box(city,point.x,.295,point.z,7.1,.03,7.1,'#efeee2');
  for(const sign of [-1,1]){
    for(const n of [-3,-1,1,3]){
      box(roads,point.x+sign*5,.06,point.z+n,.075,.02,.92,'#fdfbe3',false);
      box(roads,point.x+n,.06,point.z+sign*5,.92,.02,.075,'#fdfbe3',false);
    }
    box(roads,point.x+sign*5,.01,point.z,2.3,.05,10,'#b7bcb0',false);
    box(roads,point.x,.02,point.z+sign*5,10,.05,2.3,'#b7bcb0',false);
  }
}
function disposePlot(group){
  city.remove(group);
  group.traverse(o=>{
    if(!o.isMesh)return;
    if(o.material.map){o.material.map.dispose();o.material.dispose();}
    const i=lamps.indexOf(o.material);
    if(i>=0){lamps.splice(i,1);o.material.dispose();}
    if(o.geometry!==cubeGeo && o.material!==masonry)o.geometry.dispose();
  });
}
function positionCrane(index){
  nextPlotIndex=index;
  const next=plotAt(index);ensurePlot(next);construction.position.set(next.x,.3,next.z);
  nextPlotLabel.point.set(next.x,2.4,next.z);batchStreets();
}
return {
  add(token,index,animate=false){
    Object.assign(token,plotAt(index));token.plot=token.plotIndex+1;
    extent=Math.max(extent,Math.abs(token.x),Math.abs(token.z));
    camera.far=Math.max(200,extent*6);camera.updateProjectionMatrix();
    ensurePlot(token);makeBuilding(token,animate&&!reducedMotion);
    positionCrane(Math.max(nextPlotIndex,index+1));
  },
  remove(token){
    const group=buildings.get(token.key);
    if(!group)return;
    if(hovered===token)hover(null);
    life.remove(token);
    targets.splice(targets.indexOf(group),1);buildings.delete(token.key);
    const [label]=labels.splice(labels.findIndex(l=>l.token===token),1);
    clearTimeout(label.element.tradeTimer);label.element.remove();
    if(reducedMotion||!renderer)disposePlot(group);else retiring.push(group);
    lastProjection='';
  },
  layout(tokens,selected){
    const oldX=selected?.x,oldZ=selected?.z;
    extent=10;
    tokens.forEach((t,i)=>{
      Object.assign(t,plotAt(i));
      extent=Math.max(extent,Math.abs(t.x),Math.abs(t.z));
      const g=buildings.get(t.key);
      g.position.set(t.x,.31,t.z);
      const l=labels.find(l=>l.token===t);
      l.point.x=t.x;l.point.z=t.z;
      ensurePlot(t);
    });
    selection.visible=!!selected;
    if(selected){
      updateSelection(selected);
      if(!overview&&oldX!=null&&(oldX!==selected.x||oldZ!==selected.z)){
        glide=null;target.x+=selected.x-oldX;target.z+=selected.z-oldZ;
      }
    }
    positionCrane(tokens.length);lastProjection='';
    if(overview)resize();
  },
  focus(token,move=true){selection.visible=true;updateSelection(token);if(move){exploring(true);moveTo(new THREE.Vector3(token.x,3.1,token.z),innerWidth<761?1.85:1.08);}this.refresh();},
  pulse(trade){
    if(!streetEnabled||!visible)return;
    const label=labels.find(l=>l.token?.mint===trade.mint && l.element.classList.contains('selected'))||labels.find(l=>l.token?.mint===trade.mint);
    if(!label)return;
    life.send(label.token,trade,label.element.classList.contains('selected'));
    const el=label.element;el.trade=trade;
    clearTimeout(el.tradeTimer);
    el.classList.add('in-trade');
    el.classList.toggle('street-buy',trade.buy);
    el.classList.toggle('street-sell',!trade.buy);
    let amount=el.querySelector('.flow-value');
    if(!amount){amount=document.createElement('span');amount.className='flow-value';el.append(amount);}
    const value=trade.usd==null?'':trade.usd<.01?' <$0.01':' ≈$'+trade.usd.toLocaleString('en-US',{notation:'compact',maximumFractionDigits:trade.usd<1?2:1});
    amount.textContent=(trade.buy?'↘ BUY':'↗ SELL')+value;
    lastProjection='';
    el.tradeTimer=setTimeout(()=>{el.trade=null;el.classList.remove('in-trade','street-buy','street-sell');amount.remove();lastProjection='';},trade.usd>=100?2500:1200);
  },
  refresh(){lastProjection="";for(const {element,token} of labels){if(!token)continue;const span=element.querySelector('.label-change');const change=token.market?.change;span.textContent=change==null?'':(change>0?'+':'')+change.toFixed(1)+'%';span.hidden=!activityEnabled||!!token.marketError||change==null;span.classList.toggle('negative',change<0);}},
  setVisible(value){visible=value;if(value){lastProjection='';requestAnimationFrame(resize);}}, reset:resetView
};
}
