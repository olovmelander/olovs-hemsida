/* Release photographs retain the selected facade, lens and aim. Move the eye
   back along that same sightline only when a measured corner needs room. */
export const siteFrameMargin = 0.05;

export function fitDetailedSite({pos, look, points, fov, viewport}) {
  const [width,height] = viewport;
  const delta = look.map((v,i) => v-pos[i]);
  const distance = Math.hypot(...delta);
  const ahead = delta.map(v => v / distance);
  const horizontal = Math.hypot(ahead[0],ahead[2]);
  const right = [-ahead[2]/horizontal,0,ahead[0]/horizontal];
  const up = [-right[2]*ahead[1],horizontal,right[0]*ahead[1]];
  const dot = (a,b) => a.reduce((sum,v,i) => sum + v*b[i],0);
  const verticalLimit = Math.tan(fov*Math.PI/360) * (1-2*siteFrameMargin);
  if (!(distance>0 && horizontal>0 && width>0 && height>0 && verticalLimit>0 && points.length))
    throw Error('Invalid detailed site camera geometry');
  let shift = 0;
  for (const point of points) {
    const relative = point.map((v,i) => v-pos[i]);
    const depth = dot(relative,ahead);
    shift = Math.max(shift, 2-depth, Math.abs(dot(relative,up))/verticalLimit-depth,
      Math.abs(dot(relative,right))/(verticalLimit*width/height)-depth);
  }
  return {pos:pos.map((v,i) => v-ahead[i]*shift),look};
}

// Executed in the Detailed player. Facility geometry includes its actual world
// translation and below-anchor plinth. Ground-only views use the visible ground.
export function detailedSitePoints(view) {
  if (!view.facilityId) return view.corners.map(([x,z]) => [x,V3D.probeH(x,z),z]);
  const feature = V3D.facilityGeometry()?.facilities.find(f => f.id===view.facilityId);
  if (!feature) throw Error(view.id + ': measured facility mesh is absent');
  const {min,max} = feature;
  return [min[0],max[0]].flatMap(x => [min[2],max[2]].flatMap(z => [min[1],max[1]].map(y => [x,y,z])));
}

// Executed in the Detailed player after the camera settles. Record from its
// actual projection, independently of the perspective fit above.
export function measureDetailedSite(points) {
  const {pos,look} = V3D.camExact();
  const sight = look.map((v,i) => v-pos[i]);
  const length = Math.hypot(...sight);
  return {pos,look,viewport:[innerWidth,innerHeight],corners:points.map(world => {
    const {x,y,depth} = V3D.project(...world);
    const forwardMetres = sight.reduce((sum,v,i) => sum + v*(world[i]-pos[i]),0)/length;
    return {world,screen:[x,y],depth,forwardMetres};
  })};
}

export function detailedSiteFits(view,camera) {
  const [width,height] = camera?.viewport ?? [];
  if (!(width===1280 && height===720) || camera.corners?.length!==view.corners.length*(view.facilityId?2:1)) return false;
  const inside = (value,extent) => Number.isFinite(value) && value>=extent*siteFrameMargin-1 && value<=extent*(1-siteFrameMargin)+1;
  let minX=Infinity, maxX=-Infinity, minY=Infinity, maxY=-Infinity;
  for (const [i,corner] of camera.corners.entries()) {
    const [x,z] = view.corners[view.facilityId?Math.floor(i/2):i];
    if (!Array.isArray(corner?.world) || corner.world.length!==3 || !corner.world.every(Number.isFinite) ||
        Math.abs(corner.world[0]-x)>.15 || Math.abs(corner.world[2]-z)>.15 ||
        !(Number.isFinite(corner.forwardMetres) && corner.forwardMetres>0 && Number.isFinite(corner.depth) && corner.depth>0 && corner.depth<1) ||
        !inside(corner.screen?.[0],width) || !inside(corner.screen?.[1],height)) return false;
    const [sx,sy]=corner.screen;
    minX=Math.min(minX,sx); maxX=Math.max(maxX,sx);
    minY=Math.min(minY,sy); maxY=Math.max(maxY,sy);
    if (view.facilityId && i%2 && Math.abs(corner.world[1]-camera.corners[i-1].world[1]-view.modelHeight)>.3) return false;
  }
  return maxX-minX>=1 && maxY-minY>=1;
}
