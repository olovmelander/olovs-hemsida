/* Exercise the map's actual contour shader on a small WebGL2 tile.
   node tools/check-map-contour.mjs */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { PLATEAU_CONTOUR_GLSL } from '../apps/golf/src/map/map-gl.mjs';
import { browserArgs, browserExecutable } from './browser-args.mjs';

const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
try {
  const page = await browser.newPage();
  const results = await page.evaluate(source => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext('webgl2');
    if (!gl) throw Error('A WebGL2 context is required for the map terrain shader');
    const program = gl.createProgram();
    function attach(type, text) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    attach(gl.VERTEX_SHADER, `#version 300 es
      void main() {
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
      }`);
    attach(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      uniform highp sampler2D heights;
      uniform vec2 post;
      uniform float target;
      out vec4 colour;
      ${source}
      void main() {
        bool ambiguous = onContourPlateau(heights, post, vec2(0.05), target, 0.005);
        colour = vec4(float(ambiguous), 0.0, 0.0, 1.0);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const observe = (elevations, x, y, level = 0) => {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 4, 4, 0, gl.RED, gl.FLOAT, new Float32Array(elevations));
      gl.uniform2f(gl.getUniformLocation(program, 'post'), x, y);
      gl.uniform1f(gl.getUniformLocation(program, 'target'), level);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const pixel = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (gl.getError() !== gl.NO_ERROR) throw Error('Contour shader draw failed');
      return pixel[0] === 255;
    };
    // Two samples at one level make a regular slope crossing. Four form an area.
    const slope = Array.from({ length: 16 }, (_, i) => (i % 4 - 1) * 0.01);
    const saddle = [-2,-1,0,1, -1,0,1,2, 0,1,0,-1, 1,2,-1,-2].map(n => n * 0.01);
    const shelf = [...slope];
    shelf[6] = shelf[10] = 0;
    return {
      shelfInterior: observe(shelf, 1.5, 1.5), adjacentFringe: observe(shelf, 2.03, 1.5),
      cornerFringe: observe(shelf, 2.03, 2.03), beyondFringe: observe(shelf, 2.12, 1.5),
      otherLevel: observe(shelf, 1.5, 1.5, 0.25), gentleSlope: observe(slope, 1.0, 1.5),
      diagonalCrossing: observe(saddle, 1.5, 1.5), tileBoundary: observe(slope, 0.0, 1.5),
    };
  }, PLATEAU_CONTOUR_GLSL);
  assert.deepEqual(results, { shelfInterior: true, adjacentFringe: true, cornerFringe: true,
    beyondFringe: false, otherLevel: false, gentleSlope: false, diagonalCrossing: false, tileBoundary: false });
  console.log('The real map shader suppresses the quantized shelf and its fringe and keeps the supported crossings.');
} finally {
  await browser.close();
}

