/* An estate's own flags, flown as cloth in the wind (19 December 2026, owner: "the flags around the bro hof castle
   are like static rectangles, i want them to be like the flags on the tees with fabric reacting to the wind").

   A campus model marks each pole it flies a flag from: the pole's node carries `flagHoist` (the top of the hoist, in
   the model's own frame: east, up, south), `flagFly` (metres the flag flies) and `flagDesign`, and its still cloth
   carries `flagStandIn`. The phone map draws that still cloth. Here it is hidden, and the pins' own Blender-baked
   cloth flies in its place, `scale` times as large: the same fabric in the same wind hangs at the same angle, and a
   cloth `scale` times as long flutters `scale` times as slowly (the waves run along it at the wind's pace), so its
   clock runs `slow` times slower. Its motion, wind, gusts and fallback are the pins' (main.js poseFlagCloths). */
import * as THREE from 'three/webgpu';
import { FLAG_GRID, createFlagGeometry, createFlagMaterial } from './flag-appearance.mjs';
import { createFlagMotion } from './flag-motion.mjs';
import { createFlagDynamics } from './flag-dynamics.mjs';

export const STANDING_FLAG_DESIGNS = Object.freeze(['white', 'sweden']);

/* the flagged poles under `root`, each with its still cloth */
export function findStandingFlags(root) {
  const flags = [];
  root?.traverse(node => {
    const d = node.userData ?? {};
    if (d.flagHoist === undefined) return;
    if (!Array.isArray(d.flagHoist) || d.flagHoist.length !== 3 || !d.flagHoist.every(Number.isFinite)
      || !(d.flagFly > 0) || !STANDING_FLAG_DESIGNS.includes(d.flagDesign)) {
      throw new Error(`Standing flag ${d.facilityId ?? node.name} is malformed`);
    }
    const standIns = [];
    node.traverse(child => { if (child !== node && child.userData?.flagStandIn) standIns.push(child); });
    flags.push({ id: d.facilityId ?? node.name, node, hoist: d.flagHoist, fly: d.flagFly, design: d.flagDesign, standIns });
  });
  return flags;
}

/* how many times the pin's cloth a flag `fly` metres long is, and how much slower its clock runs */
export function standingFlagScale(fly, grid = FLAG_GRID) {
  const scale = fly / (grid.width ?? FLAG_GRID.width);
  return { scale, slow: scale };
}

/* One cell of the atlas, in the cloth's own metres (0.78 by 0.5, the hoist at x = 0). A white estate flag with its
   turned hems; the Swedish flag at 5:2:9 along and 4:2:4 across. Whatever a club prints on its flags is not drawn. */
export function drawStandingFlagCell(ctx, design, width = FLAG_GRID.width, height = FLAG_GRID.height) {
  if (design === 'sweden') {
    ctx.fillStyle = '#006aa7'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fecc02';
    ctx.fillRect(width * 5 / 16, 0, width * 2 / 16, height);
    ctx.fillRect(0, height * 4 / 10, width, height * 2 / 10);
  } else {
    ctx.fillStyle = '#f2f2ee'; ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = design === 'sweden' ? 'rgba(0,40,80,0.25)' : 'rgba(120,120,110,0.12)';
  ctx.fillRect(0, 0, 0.022, height);                      // the reinforced hoist
  ctx.strokeStyle = design === 'sweden' ? 'rgba(0,30,60,0.22)' : 'rgba(110,110,100,0.16)';
  ctx.lineWidth = 0.004; ctx.setLineDash([0.006, 0.005]);
  ctx.strokeRect(0.012, 0.012, width - 0.024, height - 0.024);
  ctx.setLineDash([]);
}

export function createStandingFlagAtlas() {
  const cols = STANDING_FLAG_DESIGNS.length, rows = 1, cellW = 512, cellH = 320, pad = 16;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW; canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d');
  STANDING_FLAG_DESIGNS.forEach((design, index) => {
    // the pad round each cell takes the cell's own edge colour, so no neighbour bleeds into its mipmaps
    ctx.save(); ctx.translate(index * cellW, 0); ctx.scale(cellW / FLAG_GRID.width, cellH / FLAG_GRID.height);
    drawStandingFlagCell(ctx, design); ctx.restore();
    ctx.save(); ctx.translate(index * cellW + pad, pad);
    ctx.scale((cellW - 2 * pad) / FLAG_GRID.width, (cellH - 2 * pad) / FLAG_GRID.height);
    drawStandingFlagCell(ctx, design); ctx.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, cols, rows, cellW, cellH, pad };
}

/* Fly every flag the campus marks: the cloth's groups join `parent`, the still cloths hide, and each flag's state
   joins the pins' loop. `seed` keeps every flag on its own clock and gusts. */
export function createStandingFlags(root, { parent, grid = FLAG_GRID, sunDirection, throughSun, loopSeconds = 4, seed = 1000 }) {
  const found = findStandingFlags(root);
  if (!found.length) return [];
  const atlas = createStandingFlagAtlas();
  const material = createFlagMaterial(atlas, sunDirection, throughSun);
  const top = grid.top ?? FLAG_GRID.top;
  root.updateMatrixWorld(true);
  return found.map((flag, index) => {
    const { scale, slow } = standingFlagScale(flag.fly, grid);
    const hoist = flag.node.localToWorld(new THREE.Vector3(...flag.hoist));
    const g = new THREE.Group();
    g.name = `standing-flag-${flag.id}`;
    g.position.set(hoist.x, hoist.y - top * scale, hoist.z);
    g.scale.setScalar(scale);
    const cloth = new THREE.Mesh(createFlagGeometry(grid, atlas, STANDING_FLAG_DESIGNS.indexOf(flag.design)), material);
    cloth.receiveShadow = true;
    g.add(cloth);
    parent.add(g);
    for (const standIn of flag.standIns) standIn.visible = false;
    return { id: flag.id, design: flag.design, fly: flag.fly, scale, slow, cloth, g, standIns: flag.standIns,
      cs: createFlagMotion(seed + index, loopSeconds), dynamics: createFlagDynamics(grid) };
  });
}
