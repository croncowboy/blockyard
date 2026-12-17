import * as THREE from './vendor/three.module.min.js';

// A resident is a short-lived visual cue for a trade. Keep the ledger separate
// so bursts never require an unbounded number of people or scene objects.
export function streetLife({city,box,reducedMotion,onInspect,world,camera}){
  const walkers=[],targets=[];
  // On the wide map, render the same meshes over the skyline. Zoomed in,
  // depth testing against the street and buildings takes over again.
  const foreground=new THREE.Scene(),crowd=new THREE.Group();
  const light=new THREE.DirectionalLight('#fff6d8',2.7);
  light.position.set(-3,8,4);
  foreground.add(light,new THREE.HemisphereLight(0xfffdf0,0xb4caba,2.35));
  const trails=document.createElement('canvas'),ctx=trails.getContext('2d');
  trails.className='street-trails';trails.setAttribute('aria-hidden','true');
  world.appendChild(trails);
  const point=new THREE.Vector3();
  const colors=['#db4811','#008155'];
  let wide=false,width=0,height=0,unit=0;
  function screen(x,y,z){
    point.set(x,y,z).project(camera);
    return [(point.x+1)*width/2,(1-point.y)*height/2];
  }
  function pavement(p,t){
    // The path runs along the sidewalk and turns in at the door.
    const u=p.side?t:1-t;
    // Two lanes use the same approach in opposite directions.
    const lane=p.side ? .32 : -.32;
    return [p.token.x-4.85*Math.max(0,1-u/.71)+lane,
      p.token.z+4.35-lane-(2.09-lane)*Math.max(0,(u-.71)/.29)];
  }
  function drawPath(p,f){
    const compact=width<600;
    const project=t=>{const [x,z]=pavement(p,t);return screen(x,.21,z);};
    // Draw on the clear side of the feet rather than across the model. The
    // road ahead is dotted, while the segment already walked is solid.
    const w=compact?2:3;
    const turn=p.side ? .71 : .29;
    const routeLength=unit*6.7;
    const gap=Math.min(.32,p.radius*.61/routeLength);
    function line(start,end,dotted){
      if(end<=start)return;
      ctx.beginPath();ctx.moveTo(...project(start));
      if(start<turn&&turn<end)ctx.lineTo(...project(turn));
      ctx.lineTo(...project(end));
      ctx.setLineDash(dotted?[.2,w*2.3]:[]);
      ctx.lineWidth=w+1.8;ctx.strokeStyle='#fffdf1';ctx.stroke();
      ctx.lineWidth=w;ctx.strokeStyle=colors[p.side];ctx.stroke();
    }
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    line(0,f-gap,false);
    line(f+gap,1,true);
    ctx.setLineDash([]);
    const arrow=f<.5?Math.min(.95,f+gap+.15):Math.max(.05,f-gap-.12);
    if(!reducedMotion)ctx.globalAlpha=Math.min(1,Math.abs(f-.5)*12);
    const [x,y]=project(arrow);
    const [a,b]=project(arrow-.04),[c,d]=project(arrow+.04);
    const angle=Math.atan2(d-b,c-a);
    ctx.translate(x,y);ctx.rotate(angle);
    const r=compact?2.6:3.9;
    ctx.beginPath();ctx.moveTo(-r*.6,-r);ctx.lineTo(r*.55,0);ctx.lineTo(-r*.6,r);
    ctx.lineWidth=w+2;ctx.strokeStyle='#fffdf1';ctx.stroke();
    ctx.lineWidth=w;ctx.strokeStyle=colors[p.side];ctx.stroke();
    ctx.restore();
  }
  function pick(x,y,touch){
    if(!wide||!enabled)return null;
    let closest=null,best=Infinity;
    for(const p of walkers){
      if(!p.group.visible||!p.center)continue;
      const distance=Math.hypot(x-p.center[0],y-p.center[1]);
      if(distance<Math.max(touch?17:10,p.radius)&&distance<best){closest=p;best=distance;}
    }
    return closest;
  }
  const circle=new THREE.RingGeometry(.56,.69,24);
  const sides=[0xe44a09,0x008157].map(color=>new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}));
  const coats=['#ff5218','#00ab6e'];
  let enabled=true;
  for(let i=0;i<20;i++){
    const group=new THREE.Group(),side=i%2;
    const skin=['#e1a979','#8f5741','#ce9263','#ffd3a7'][i%4];
    const limb=(x,y,h,c)=>box(group,x,y,0,.13,h,.16,c,false);
    const left=limb(-.112,.25,.44,'#273f47'),right=limb(.112,.25,.44,'#273f47');
    const arm=limb(-.305,.68,.46,skin),other=limb(.305,.68,.46,skin);
    box(group,0,.7,0,.54,.59,.41,coats[side]);
    box(group,0,.87,0,.55,.085,.42,'#fff7db');
    box(group,0,1.18,0,.42,.4,.43,skin);
    box(group,0,1.43,.06,.6,.16,.69,coats[side]);
    box(group,0,1.55,0,.44,.14,.42,coats[side]);
    box(group,0,.72,-.23,.36,.43,.22,'#eab85f');
    const ring=new THREE.Mesh(circle,sides[side]);
    ring.rotation.x=-Math.PI/2;ring.position.y=.035;group.add(ring);
    const p={group,left,right,arm,other,side,until:0};
    group.traverse(o=>o.userData.walker=p);
    group.visible=false;crowd.add(group);walkers.push(p);targets.push(group);
  }
  function send(token,trade,selected){
    if(!enabled || !trade.live || !token)return;
    const now=performance.now(),side=Number(trade.buy);
    // Keep busy doors clear and leave room for the inspected building.
    if(walkers.some(p=>p.token===token && (p.side===side||unit<7) && p.until>now))return;
    const p=walkers.find((p,i)=>p.side===side && p.until<=now && (selected||i>=2));
    if(!selected && wide && walkers.filter(w=>w.until>now).length>=(width<600?6:12))return;
    if(!p)return;
    const size=Math.min(1.6,1+Math.log10(1+Math.max(0,trade.usd||0))*.135);
    p.size=size;
    Object.assign(p,{token,trade,start:now,until:now+4600});
  }
  function frame(now,pixelsPerUnit){
    unit=pixelsPerUnit;
    wide=unit<13;
    const parent=wide?foreground:city;
    if(crowd.parent!==parent)parent.add(crowd);
    const w=world.clientWidth,h=world.clientHeight;
    if(w!==width||h!==height){
      width=w;height=h;
      const dpr=Math.min(devicePixelRatio,2);
      trails.width=w*dpr;trails.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    if(wide||!trails.hidden)ctx.clearRect(0,0,width,height);
    trails.hidden=!wide;
    for(const p of walkers){
      p.group.visible=enabled && p.until>now;
      if(!p.group.visible)continue;
      const f=reducedMotion ? .54 : Math.min(1,Math.max(0,(now-p.start)/4600));
      const [x,z]=pavement(p,f),travel=p.side?f:1-f;
      const swing=reducedMotion?0:Math.sin(f*42)*.6;
      p.left.rotation.x=p.other.rotation.x=swing;
      p.right.rotation.x=p.arm.rotation.x=-swing;
      const floor=width<600?12:17;
      const scale=Math.max(1,floor/Math.max(unit,.01))*Math.min(wide?1.32:1.6,p.size);
      p.group.scale.setScalar(scale);
      const y=z-p.token.z>=3.78 ? .11 : .34;
      p.group.position.set(x,y,z);
      p.group.rotation.y=(travel<.71?Math.PI/2:Math.PI)+(p.side?0:Math.PI);
      if(wide){
        p.radius=unit*scale*.93;
        p.center=screen(x,y+.87*scale,z);
        drawPath(p,f);
      }
    }
  }
  function render(renderer){
    if(!wide||!enabled||!walkers.some(p=>p.group.visible))return;
    renderer.autoClear=false;
    renderer.clearDepth();
    renderer.render(foreground,camera);
    renderer.autoClear=true;
  }
  return {send,frame,targets,pick,render,inspect(hit){
    const p=hit.object.userData.walker;
    if(p?.group.visible)onInspect(p.token,p.trade);
  },remove(token){for(const p of walkers)if(p.token===token)p.until=0;},
  toggle(value){enabled=value;if(!enabled)for(const p of walkers)p.until=0;}};
}
