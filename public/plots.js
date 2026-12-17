// Square rings leave the park at the origin and add land only as it is needed.
export function plotAt(index) {
  const ring = Math.ceil((Math.sqrt(index + 2) - 1) / 2);
  const offset = index - ((2*ring-1)**2 - 1), side=2*ring;
  let x,z;
  if (offset < side) {x=-ring+offset;z=-ring;}
  else if (offset < side*2) {x=ring;z=-ring+offset-side;}
  else if (offset < side*3) {x=ring-(offset-side*2);z=ring;}
  else {x=-ring;z=ring-(offset-side*3);}
  return {x:x*10,z:z*10,ring};
}
