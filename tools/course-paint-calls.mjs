/* Execute the map's own painter on CPU. Keep paths, compositing and order of its
   colour and material-mask calls. No browser, GPU, reference image or substitute
   rules for when the map draws a feature. */
import { createMapPainter } from '../apps/golf/src/map/map-paint.mjs';

class RecordedPath {
  rings = [];
  moveTo(x, z) { this.rings.push([[x, z]]); }
  lineTo(x, z) { this.rings.at(-1).push([x, z]); }
  closePath() {}
  addPath(other) { this.rings.push(...other.rings); }
}

class PaintContext {
  calls = [];
  globalCompositeOperation = 'source-over';
  stack = [];
  save() { this.stack.push([this.globalCompositeOperation, this.fillStyle, this.strokeStyle, this.lineWidth, this.clipRings]); }
  restore() { [this.globalCompositeOperation, this.fillStyle, this.strokeStyle, this.lineWidth, this.clipRings] = this.stack.pop(); }
  fill(path, rule) {
    if (path instanceof RecordedPath) this.calls.push({ method: 'fill', rings: path.rings, colour: this.fillStyle, rule, operation: this.globalCompositeOperation });
  }
  stroke(path) {
    if (path instanceof RecordedPath) this.calls.push({ method: 'stroke', rings: path.rings, colour: this.strokeStyle, width: this.lineWidth, clipRings: this.clipRings, operation: this.globalCompositeOperation });
  }
  createPattern() { return { setTransform() {} }; }
  createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; }
  // Raster compositing and decoration are covered by the image evidence. This
  // recorder only reports calls carrying the published vector geometry.
  fillRect() {} clearRect() {} setTransform() {} transform() {} translate() {} rotate() {}
  beginPath() {} closePath() {} moveTo() {} lineTo() {} arc() {} ellipse() {}
  setLineDash() {} putImageData() {}
  clip(path) { this.clipRings = path?.rings; }
  drawImage() { this.calls.push({ method: 'image', operation: this.globalCompositeOperation }); }
}

export function paintTiles(course, points, { land = null, shores = null } = {}) {
  const tiles = new Map(), canvasContexts = [];
  for (const [x, z] of points) {
    const x0 = Math.floor(x / 256) * 256, z0 = Math.floor(z / 256) * 256;
    tiles.set(`${x0}/${z0}`, { x0, z0, size: 256, lod: 0 });
  }
  const descriptors = new Map(['document', 'Path2D'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  try {
    globalThis.Path2D = RecordedPath;
    globalThis.document = { createElement: () => {
      const ctx = new PaintContext();
      canvasContexts.push(ctx);
      return { getContext: () => ctx };
    } };
    const painter = createMapPainter(course, null, land, shores);
    return [...tiles.values()].map(tile => {
      for (const ctx of canvasContexts) ctx.calls = [];
      const { colour, mask } = painter.paint(tile);
      return { tile, colour: colour.getContext('2d').calls, mask: mask.getContext('2d').calls };
    });
  } finally {
    for (const [key, value] of descriptors) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
  }
}
