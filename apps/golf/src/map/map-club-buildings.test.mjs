/* The clubs' own buildings on the map (map-club-buildings.mjs, baked by
   tools/bake-map-buildings.mjs). */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cutCorner, raiseClubBuilding, replacedBy } from './map-club-buildings.mjs';
import { HOUSE_FLOATS } from './map-houses.mjs';
import { decodeTileHeights, sampleTile } from './map-height.mjs';
import { verifyChunkAssetWeb } from '../../../../packages/course-v2/runtime/decode-web.mjs';

const PUBLIC = path.resolve(__dirname, '../../public');
const read = file => fs.readFileSync(path.join(PUBLIC, file));
const base64 = (Type, values) => Buffer.from(new Type(values).buffer).toString('base64');

/* A 4 x 2 m block of 1 m cells, 5 m high, with a 9 m tower in its first cell. */
function block({ heights = [900, 500, 500, 500, 500, 500, 500, 500], angle = 0 } = {}) {
  return {
    id: 'test', origin: [10, 20], angle, cell: 1, cols: 4, rows: 2,
    wall: [200, 50, 40], palette: [[60, 60, 70]],
    heights: base64(Uint16Array, heights), colours: base64(Uint8Array, heights.map(() => 0)),
    feet: [[10, 20], [14, 20], [14, 22], [10, 22], [12, 21]],
  };
}
const vertices = mesh => Array.from({ length: mesh.length / HOUSE_FLOATS }, (_, i) => mesh.subarray(i * HOUSE_FLOATS, (i + 1) * HOUSE_FLOATS));

describe('raiseClubBuilding', () => {
  it('stands the block on its lowest corner, with its roof and tower at their heights', () => {
    const mesh = raiseClubBuilding(block(), (x, z) => (x > 12 ? 3 : 2));
    const points = vertices(mesh);
    expect(points.length % 3).toBe(0);
    expect(points.every(p => p.every(Number.isFinite))).toBe(true);
    expect(new Set(points.map(p => p[3]))).toEqual(new Set([2]));
    expect(Math.max(...points.map(p => p[1]))).toBeCloseTo(9, 5);
    /* the roof away from the tower stays at 5 m: the tower is a step, not a slope */
    const roof = points.filter(p => p[5] > 0.99 && p[0] > 12.5);
    expect(roof.length).toBeGreaterThan(0);
    expect(roof.every(p => Math.abs(p[1] - 5) < 1e-5)).toBe(true);
    /* walls stand straight and wear the wall colour */
    const walls = points.filter(p => Math.abs(p[5]) < 1e-6);
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every(p => Math.abs(p[7] - 200 / 255) < 1e-6)).toBe(true);
  });

  it('turns with its own axes', () => {
    const points = vertices(raiseClubBuilding(block({ angle: Math.PI / 2 }), () => 0));
    const xs = points.map(p => p[0]), zs = points.map(p => p[2]);
    expect(Math.min(...xs)).toBeCloseTo(8, 5);
    expect(Math.max(...zs)).toBeCloseTo(24, 5);
  });

  it('stands nowhere without ground', () => {
    expect(raiseClubBuilding(block(), () => NaN)).toHaveLength(0);
  });
});

describe('cutCorner', () => {
  const grid = rows => (col, row) => rows[row]?.[col] === '#';
  it('cuts the stair of a diagonal outline, never a square corner', () => {
    const stair = grid(['..#', '.##', '###']);
    expect(cutCorner(stair, 1, 1)).toBe(0);
    expect(cutCorner(stair, 0, 2)).toBe(-1);
    const square = grid(['##', '##']);
    for (const [col, row] of [[0, 0], [1, 0], [1, 1], [0, 1]]) expect(cutCorner(square, col, row)).toBe(-1);
  });
});

describe('replacedBy', () => {
  it('finds the footprints a club building stands for, by id or by place', () => {
    const replaced = replacedBy({ ids: ['w1'], rings: [[5, 5]] });
    expect(replaced({ id: 'w1', ring: [[100, 100], [101, 100], [101, 101]] })).toBe(true);
    expect(replaced({ id: 'w2', ring: [[4, 4], [6, 4], [6, 6], [4, 6]] })).toBe(true);
    expect(replaced({ id: 'w2', ring: [[40, 40], [42, 40], [42, 42]] })).toBe(false);
    expect(replacedBy(null)({ id: 'w1', ring: [[0, 0], [1, 0], [1, 1]] })).toBe(false);
  });
});

describe('the baked records', () => {
  const index = JSON.parse(read('models/map-buildings.json'));
  const v2 = JSON.parse(read('courses/v2-index.json')).courses;

  it('are read from the buildings the detailed course draws, as they are now', () => {
    for (const [ground, entry] of Object.entries(index.grounds)) {
      const bytes = read(entry.file);
      expect(createHash('sha256').update(bytes).digest('hex'), `${ground}: rerun tools/bake-map-buildings.mjs`).toBe(entry.sha256);
      for (const source of entry.sources) {
        const now = createHash('sha256').update(fs.readFileSync(path.resolve(PUBLIC, '../../..', source.path))).digest('hex');
        expect(now, `${ground}: ${source.path} changed; rerun tools/bake-map-buildings.mjs`).toBe(source.sha256);
      }
      const record = JSON.parse(bytes);
      const layout = v2.find(course => course.groundId === ground);
      const groundFile = JSON.parse(read(JSON.parse(read(layout.manifest.url)).groundManifest.url));
      expect(record.frame, `${ground}: baked against another frame`).toBe(groundFile.frame.fingerprint);
      expect(record.buildings.length).toBe(entry.buildings);
    }
  });

  it('keeps the photographed hall faces, open canopy and measured gable planes at their original levels', () => {
    const { buildings }=JSON.parse(read(index.grounds.tjusta.file));
    const at = id=>vertices(raiseClubBuilding(buildings.find(b=>b.id===id),()=>0));
    const elevation=p=>p[1]+p[3];
    const colour=(p,r,g,b)=>[r,g,b].every((v,i)=>Math.round(p[7+i]*255)===v);
    const local=(p,e,n,degrees)=>{
      const rad=degrees*Math.PI/180, dx=p[0]-(e-669130.5), dn=-p[2]-(n-6611250.5);
      return [dx*Math.sin(rad)+dn*Math.cos(rad),-dx*Math.cos(rad)+dn*Math.sin(rad)];
    };
    const close=(a,b)=>Math.abs(a-b)<.035;
    const hall=at('grey-hall'), frame=[669181.4,6611329.07,106.45];
    const northGable=hall.filter(p=>colour(p,133,60,49) && close(local(p,...frame)[1],10));
    const northSide=hall.filter(p=>colour(p,133,60,49) && close(local(p,...frame)[1],9.63));
    expect(northGable.some(p=>elevation(p)>30)).toBe(true);
    expect(northSide.some(p=>elevation(p)>25)).toBe(true);
    expect(hall.some(p=>colour(p,133,141,144) && local(p,...frame)[1]>10)).toBe(true);
    expect(hall.some(p=>colour(p,141,148,152) && close(local(p,...frame)[1],-16.9))).toBe(true);

    const machine=at('machine-hall'), terrace=at('clubhouse-terrace');
    for (const [mesh,ridge,eave,normalY] of [[machine,31.54,26.09,.905],[terrace,26.58,23.86,.850]]) {
      const roof=mesh.filter(p=>colour(p,35,37,40) && p[5]>.7);
      expect(Math.max(...roof.map(elevation))).toBeCloseTo(ridge,1);
      expect(Math.min(...roof.map(elevation))).toBeCloseTo(eave,1);
      expect(roof.every(p=>Math.abs(p[5]-normalY)<.025)).toBe(true);
      const n=roof[0];
      expect(roof.some(p=>n[4]*p[4]+n[6]*p[6]<-.1)).toBe(true);
    }
    const southCladding=machine.filter(p=>colour(p,138,58,46) && close(local(p,669109.23,6611285.33,106.91)[1],-11.2));
    expect(Math.max(...southCladding.map(elevation))).toBeGreaterThan(26);
    expect(Math.min(...southCladding.map(elevation))).toBeCloseTo(21.01,1);
    const barn=at('clubhouse'), canopy=barn.filter(p=>{
      const [u,v]=local(p,669118.12,6611343.57,17.29);
      return u>=-27.32 && u<=-17.68 && v>10.9 && v<11.23;
    });
    expect(canopy.some(p=>colour(p,35,37,40) && close(elevation(p),24.15))).toBe(true);
    for (const u of [-27.1,-24,-21,-17.9])
      expect(canopy.some(p=>colour(p,74,79,85) && Math.abs(local(p,669118.12,6611343.57,17.29)[0]-u)<.1 && close(elevation(p),24))).toBe(true);
  });

  it('retains the range board below the measured roof and its colour marks proud of the backing', () => {
    const { buildings }=JSON.parse(read(index.grounds.tjusta.file));
    const shelter=buildings.find(b=>b.id==='range-shelter');
    const points = vertices(raiseClubBuilding(shelter, () => 0));
    const rad = 23.1 * Math.PI / 180;
    // The source board stands on the northern end face of the shelter.
    const u = p => (p[0] + 49.03) * Math.sin(rad) + (-p[2] - 282.25) * Math.cos(rad);
    const sameTint = (p,rgb) => rgb.every((byte,j) => Math.round(p[7+j]*255) === byte);
    const board = points.filter(p => sameTint(p,[220,222,220]));
    const backing = Math.max(...board.map(u));
    // Both upper corners of the shared board must remain below the roof. The
    // centimetre-encoded map mesh retains its measured height and all colour marks.
    const boardHeights = board.map(p => p[1]+p[3]);
    expect(Math.max(...boardHeights)).toBeCloseTo(20.32, 1);
    expect(Math.min(...boardHeights)).toBeCloseTo(18.31, 1);
    for (const colour of [[184,138,24],[175,87,46],[153,60,54],[40,86,123],[231,231,219]]) {
      const marks = points.filter(p => sameTint(p,colour));
      expect(marks.length).toBeGreaterThan(0);
      expect(Math.min(...marks.map(u))).toBeGreaterThan(backing);
    }
  });

  it('keeps both bay floors level and above the rendered two-metre terrain triangles at every map relief', async () => {
    const shelter = JSON.parse(read(index.grounds.tjusta.file)).buildings.find(b => b.id === 'range-shelter');
    const layout = v2.find(c => c.groundId === 'tjusta');
    const ground = JSON.parse(read(JSON.parse(read(layout.manifest.url)).groundManifest.url));
    const {easting, northing, heightRH2000:datum} = ground.frame.origin;
    const [x,z] = shelter.feet[4];
    const tile = ground.tiles.find(({lod,bounds:b}) => lod === 0 && easting+x >= b.minEasting &&
      easting+x <= b.maxEasting && northing-z >= b.minNorthing && northing-z <= b.maxNorthing);
    const reference = tile.layers.terrain;
    const {header,payload} = await verifyChunkAssetWeb(reference, read(reference.url));
    const {heights} = decodeTileHeights(payload, header.grid, datum);
    const x0 = tile.bounds.minEasting-easting, z0 = northing-tile.bounds.maxNorthing;
    const size = tile.bounds.maxEasting-tile.bounds.minEasting;
    const heightAt = (x,z) => sampleTile(heights,(x-x0)/size,(z-z0)/size);
    const points = vertices(raiseClubBuilding(shelter,heightAt,datum));
    const renderedTerrain = (x,z) => {
      const step = size/128, ox = x0+step*Math.floor((x-x0)/step), oz = z0+step*Math.floor((z-z0)/step);
      const fx=(x-ox)/step, fz=(z-oz)/step;
      const a=heightAt(ox,oz), b=heightAt(ox+step,oz), c=heightAt(ox,oz+step), d=heightAt(ox+step,oz+step);
      return fx+fz<=1 ? a+(b-a)*fx+(c-a)*fz : d+(c-d)*(1-fx)+(b-d)*(1-fz);
    };
    for (const physical of [17.79,18.23]) {
      const floors = [];
      for (let i=0; i<points.length; i+=3) {
        const face=points.slice(i,i+3);
        if (face.every(p => p[5]>.999 && Math.abs(p[1]+p[3]+datum-physical)<.006)) floors.push(face);
      }
      expect(floors).toHaveLength(2);
      for (const relief of [1,1.5,2,3]) {
        const tops=floors.flat().map(p=>p[1]+p[3]*relief+(relief-1)*p[11]);
        expect(Math.max(...tops)-Math.min(...tops)).toBeLessThan(.001);
        let clearance=Infinity;
        for (const [a,b,c] of floors) for(let u=0;u<=32;u++) for(let v=0;v<=32-u;v++) {
          const coord=k=>a[k]+(b[k]-a[k])*u/32+(c[k]-a[k])*v/32;
          clearance=Math.min(clearance,tops[0]-relief*renderedTerrain(coord(0),coord(2)));
        }
        expect(clearance, `${physical} RH2000 at ${relief}× terrain`).toBeGreaterThan(.04);
      }
    }
  });

  it('keeps both Tjusta bays open and puts the higher southern slab on its measured side', () => {
    const shelter = JSON.parse(read(index.grounds.tjusta.file)).buildings.find(b => b.id === 'range-shelter');
    const datum = 12.5;
    const points = vertices(raiseClubBuilding(shelter, () => 5, datum));
    const rad = 23.1 * Math.PI / 180, sin = Math.sin(rad), cos = Math.cos(rad);
    const local = p => [(p[0]+49.03)*sin+(-p[2]-282.25)*cos,
      -(p[0]+49.03)*cos+(-p[2]-282.25)*sin, p[1]+p[3]+datum];
    const hits = (axes, sample) => {
      const [a,b,depth] = axes, levels = [];
      for (let i=0; i<points.length; i+=3) {
        const [p,q,r] = points.slice(i,i+3).map(local);
        const ux=q[a]-p[a], uy=q[b]-p[b], vx=r[a]-p[a], vy=r[b]-p[b];
        const det=ux*vy-uy*vx;
        if (Math.abs(det)<1e-8) continue;
        const x=sample[0]-p[a], y=sample[1]-p[b];
        const u=(x*vy-y*vx)/det, v=(ux*y-uy*x)/det;
        if (u>=0 && v>=0 && u+v<=1) levels.push(p[depth]+u*(q[depth]-p[depth])+v*(r[depth]-p[depth]));
      }
      return levels;
    };
    for (const [u,level] of [[-5.7,18.23],[-0.7,17.79]]) {
      const beneathRoof = hits([0,1,2], [u,4.0]).filter(h => h < 19);
      expect(Math.max(...beneathRoof)).toBeCloseTo(level, 2);
      const bay = hits([0,2,1], [u,19.5]);
      expect(Math.max(...bay)).toBeLessThan(-1.0); // first sightline hit is on the rear wall
      expect(bay.length).toBeGreaterThan(0);
    }
    expect(hits([0,2,1], [-4.3,19.5])).toHaveLength(0); // through the southern rear doorway
  });

  it('retains the photographed terrace floor, open space, rail and stairs in the map mesh', () => {
    const buildings = JSON.parse(read(index.grounds.tjusta.file)).buildings;
    const terrace = buildings.find(b => b.id === 'clubhouse-terrace');
    const rad = 17.29 * Math.PI / 180, sin = Math.sin(rad), cos = Math.cos(rad);
    const timber = vertices(raiseClubBuilding(terrace, () => 0)).filter(p =>
      Math.round(p[7]*255) === 154 && Math.round(p[8]*255) === 145);
    const pts = timber.map(p => {
      const e=p[0]+12.38, n=-p[2]-93.07;
      return [e*sin+n*cos,-e*cos+n*sin,p[1]+p[3]];
    });
    const close = (x,y) => Math.abs(x-y) < 0.035;
    expect(pts.some(([u,v,z])=>close(u,30.5) && close(v,31) && close(z,22.26))).toBe(true);
    expect(pts.some(([u,,z])=>u>30 && close(z,23.31))).toBe(true);
    expect(pts.filter(([u,v,z])=>u>30 && v>16 && v<31 && z<20).length).toBeGreaterThan(0);
    const stairHeights = new Set(pts.filter(([u,v,z])=>u>27 && u<29.4 && v>31.1 && z<22.26).map(p=>p[2].toFixed(2)));
    expect(stairHeights.size).toBeGreaterThan(6);
  });

  it('cover every ground whose club buildings are modelled', () => {
    const modelled = fs.readdirSync(path.join(PUBLIC, 'models'))
      .filter(name => fs.existsSync(path.join(PUBLIC, 'models', name, 'facilities-v1.json')));
    for (const ground of [...modelled, 'tortuna', 'upsala', 'norrfallsviken']) expect(index.grounds[ground], ground).toBeTruthy();
  });

  it('raise every building into finite walls and roofs', () => {
    for (const entry of Object.values(index.grounds)) {
      for (const building of JSON.parse(read(entry.file)).buildings) {
        const mesh = raiseClubBuilding(building, () => 0);
        expect(mesh.length, building.id).toBeGreaterThan(0);
        expect(mesh.every(Number.isFinite), building.id).toBe(true);
      }
    }
  });

  it('are lit on the side the eye sees, so a model wound downward keeps an even roof', () => {
    const gl = fs.readFileSync(path.join(__dirname, 'map-gl.mjs'), 'utf8');
    const shader = gl.slice(gl.indexOf('const HOUSE_VERTEX'), gl.indexOf('const HOUSE_FRAGMENT'));
    expect(shader).toContain('vec3 normal = dot(aNormal, uEye - world) < 0.0 ? -aNormal : aNormal;');
    expect(shader).toContain('float sun = max(dot(normal, uSun), 0.0);');
    expect(shader).not.toContain('dot(aNormal, uSun)');
    /* Johannesberg's manor carries most of its roof wound downward (the blind look of 14 December read its pale
       up-wound triangles as broken facets). From overhead, the shader's reading lights every roof face facing up. */
    const manor = JSON.parse(read(index.grounds.johannesberg.file)).buildings.find(b => b.id === 'johannesberg-manor');
    const [cx, cz] = manor.feet[4];
    const eye = [cx, 300, cz];             /* overhead, where every roof face is in view */
    let wornDown = 0, roofs = 0;
    for (const v of vertices(raiseClubBuilding(manor, () => 0))) {
      const normal = [v[4], v[5], v[6]], place = [v[0], v[3] + v[1], v[2]];
      if (Math.abs(normal[1]) < 0.3 || place[1] < 6) continue;
      roofs++;
      if (normal[1] < 0) wornDown++;
      const toEye = eye.map((e, k) => e - place[k]);
      const seen = normal.reduce((sum, n, k) => sum + n * toEye[k], 0) < 0 ? normal.map(n => -n) : normal;
      expect(seen[1]).toBeGreaterThan(0);
    }
    expect(wornDown / roofs).toBeGreaterThan(0.25);       /* 49% of its roof vertices; 598 of its 745 sloped roof square metres */
  });
});
