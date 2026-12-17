import * as THREE from './vendor/three.module.min.js';

// Bake each architectural finish once. All plots with that finish share geometry.
const source = await fetch('/architecture/town.json',{signal:AbortSignal.timeout(6000)})
  .then(r=>r.json()).catch(()=>null);
const finishes = [
  ['#e7bd8c','#aa5640'], ['#aed5c6','#32726b'], ['#edc490','#427064'],
  ['#d79573','#884935'], ['#c5cf98','#55764c'], ['#e8ae74','#bb6134'],
  ['#acbfc7','#43677a'], ['#e4d5a8','#718a62']
];
const cache = new Map();
// Architectural identity follows the mint when the town expands or contracts.
const styles=['canal','tower','observatory','garden','loft','mill','studio','pagoda','exchange','beacon','spire'];
function seed(t){
  let h=2166136261;
  for(const c of t.mint)h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}
export function styleOf(t){
  return t.source==='migration'?styles[seed(t)%styles.length]:t.plan;
}
export function architecture(t){
  if(!source)return null;
  const name=styleOf(t),finish=(seed(t)>>>10)%finishes.length;
  const id=name+finish;
  if(!cache.has(id)){
    const {vertices,faces}=source.models[name];
    const [wall,roof]=finishes[finish];
    const accents={wall,roof};
    if(name==='beacon')accents.brick=['#bb4634','#215673','#be7039','#266452'][finish%4];
    if(name==='observatory')accents.metal=['#357f79','#996a43','#435c80','#427b54'][finish%4];
    if(name==='loft')accents.glass=['#315567','#604b42','#44675e','#3b5561'][finish%4];
    const palette=Object.entries(source.palette).map(([key,hex])=>new THREE.Color(accents[key]||'#'+hex));
    const positions=[],colors=[];
    for(const [index,a,b,c] of faces){
      for(const v of [a,b,c]){
        positions.push(vertices[v*3],vertices[v*3+1],vertices[v*3+2]);
        colors.push(...palette[index].toArray());
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    cache.set(id,geometry);
  }
  return cache.get(id);
}
