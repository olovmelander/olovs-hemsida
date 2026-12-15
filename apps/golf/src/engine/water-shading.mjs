/* Water, shaded by hand rather than lit (main.js makeWater keeps the sheet's
   render passes, depth and mask; this is its colour and opacity, moved here
   unchanged so an isolated page can draw the player's own water).

   Running it through the standard BRDF makes the reflection colours behave as if they
   were paint: they get multiplied by the sun and the sky a second time and the fjord
   comes out as a flat pale sheet you would read as haze. What water actually looks
   like is almost entirely reflection and almost not at all diffuse, so this computes
   the four terms that matter -- what colour the depth is, what the sky looks like in
   the direction you are reflecting toward, where the sun's glare falls, and where the
   surface runs out into foam -- and writes the answer.

   `nordic` and `wind` are the water batch's (nordic-water.mjs): the lakes' light,
   and the ripples on the one wind; without them, the before. `road`, `mirror`,
   `relief` and `sea` are the water road pass's (water-road.mjs): the sun's road
   sparkling to the horizon, the water mirroring more of a low sun's glowing sky,
   the waves' relief from above, and the open sea, which has no far shore to
   mirror. `cloudShade` and `lanes` are the water from above's (water-above.mjs):
   the body in a cloud's shade as level ground is, and the calm and gusty patches
   seen from above. `reflection` is the water that mirrors its shores
   (water-reflection.mjs): the opaque world's own pixels along the reflected ray,
   laid over the sky reflection where the march finds them; `lightScale` is the
   factor the caller multiplies the colour by (the found pixels are already lit). */
import { attribute, cameraPosition, color, float, max, mix, normalize, oneMinus, positionWorld, pow, reflect, saturate, select, smoothstep, texture, time, vec2, vec3, vec4 } from 'three/tsl';
import { paintedWaterShallow, paintedWaterDeep, paintedWaterSparkle } from './painted-world-lighting.mjs';
import { NORDIC_WATER, SLOPE_SCALE, expectedGlitter, reflectedSunGlow, waterSun, waterSkyGlow,
  waterFlow, waterChop, waterPatchChop } from './nordic-water.mjs';
import { WATER_ROAD, sunRoad, mirrorShare, bodyRelief, glintAbove } from './water-road.mjs';
import { reflectedBank } from './measured-bank-reflection.mjs';
import { WATER_REFLECTION } from './water-reflection.mjs';
import { shoreDistanceNode } from './coastal-terrain-mask.mjs';
import { SEA_SHORE } from './coastal-water.mjs';
import { bodySunlit, bodyCloudShade, waterRoughness, waterLanes } from './water-above.mjs';

/* the bank's reflection and shade inside the waterline (waterShading's `bank`) */
export const WATER_BANK = Object.freeze({ reach: Object.freeze([0.3, 3.2]), share: 0.62, tint: Object.freeze([0.46, 0.68, 0.48]) });

/* THE WATERLINE, SOFT (7 November, owner request: no sharp lines where the water meets
   the ground). The sheet stood at 62-97% opacity right up to its edge, so wherever it
   ended -- its ring, or the bank cutting it -- it ended in a line. It now comes in from
   nothing over the first metres from the shore (aShore: the bank the ground draws,
   water-reach.mjs, or the ring's own shore), so the shallows show their bed, the bank
   meets clear water, and the terrain cuts the sheet where it is already transparent.
   ?shorefade=0 is the before. */
export const WATER_SHORE_FADE = Object.freeze({ metres: 2.5 });

export function waterShading({ WATERN, DETAIL, sun, waterLighting, glint, chop, cloud = null, ocean = false, showBed = true, nordic = false, wind = false,
  road = false, mirror = false, relief = false, sea = false, cloudShade = false, lanes = false, longShadows = false, bank = false,
  reflection = null, measuredBank = null, lightScale = null, shoreFade = false, seaShore = null, sparklesAbove = false }) {
  const uSun = sun, uWaterChop = chop;
  const aFoam = attribute('aFoam', 'float');
  const wp = positionWorld.xz;
  /* metres to the shore: the sheet's own per vertex, or inside a measured sea's window the
     shore field's per pixel (coastal-water.mjs SEA_SHORE), so the shallows, foam and fade
     follow the coast and not the sheet's long triangles */
  let aSh = attribute('aShore', 'float');
  let seaFade = null;
  if (seaShore) {
    const sea = shoreDistanceNode(seaShore.shore, seaShore.map, wp);
    aSh = select(sea.inside, sea.metres.max(0), aSh);
    /* THE SEA'S WATERLINE, SOFT: a measured sea is opaque, and its edge was wherever the
       sheet cut the laser's 1 m step from sea plate to land, a sawtooth. Inside the window
       it comes in from nothing over its first metres from the mapped shore, a curve, over
       the strip of plate the terrain mask keeps for it. Beyond the window it stays opaque. */
    seaFade = select(sea.inside, smoothstep(0, SEA_SHORE.fadeMetres, sea.metres), float(1));
  }
  const t = time;

  /* Four wave scales crossing at four angles. One scrolling layer repeats visibly;
     four at incommensurate speeds do not, and the two fine ones fade out with
     distance where they would otherwise be finer than a pixel and just shimmer. */
  const cd = cameraPosition.sub(positionWorld).length();
  const near = oneMinus(smoothstep(90, 900, cd));
  /* on the one wind each layer drifts downwind by the offset the air has carried it
     (nordic-water.mjs); ?waterwind=0 keeps each on its own clock and heading */
  const drift = (i, scale, own) => wind ? wp.mul(scale).sub(waterFlow[i]) : wp.mul(scale).add(own);
  const n1 = texture(WATERN, drift(0, 0.115, vec2(t.mul(0.028), t.mul(0.017)))).xy.sub(0.5);
  const n2 = texture(WATERN, drift(1, 0.052, vec2(t.mul(-0.021), t.mul(0.033)))).xy.sub(0.5);
  const n3 = texture(WATERN, drift(2, 0.245, vec2(t.mul(0.047), t.mul(-0.038)))).xy.sub(0.5);
  const n4 = texture(WATERN, drift(3, 0.014, vec2(t.mul(0.008), t.mul(0.011)))).xy.sub(0.5);
  /* The fine chop is kept at three tenths out to the horizon rather than faded to
     nothing. Water seen far off is almost all reflection, and if the reflection is
     unbroken it is a mirror of a pale sky -- which is to say, indistinguishable from
     haze. The glitter is the thing that says water. */
  /* a pond has no fetch: the fjord's chop on a 20 m pond tilted enough normals that
     the fresnel term fired everywhere and fifteen ponds rendered as ice sheets */
  /* the chop follows the wind, and the air carries calm and gusty patches across a lake */
  const patchChop = wind ? waterPatchChop({ p: wp, distance: cd }) : null;
  const rippleAmp = wind ? mix(float(0.38), float(1), aFoam).mul(waterChop).mul(patchChop)
    : mix(float(0.38), float(1), aFoam);
  const fineWeight = near.mul(0.38).add(0.24).mul(uWaterChop), finestWeight = near.mul(0.20).add(0.10).mul(uWaterChop);
  const ripple = n1.mul(near.mul(0.38).add(0.24)).add(n3.mul(near.mul(0.20).add(0.10))).mul(uWaterChop)
                   .add(n2.mul(0.7)).add(n4.mul(0.9)).mul(rippleAmp);
  // The four packed slope layers add together. Keep inland ponds calm enough
  // for reflected clouds, trees and banks to read cleanly without speckle noise.
  const waveSlope = ocean || sea ? .25 : .145;
  // Sheltered pond margins reflect a calmer sky and bank than open water.
  const bankChop = bank && !sea && !ocean
    ? mix(float(.48), float(1), max(smoothstep(.12, 2.7, aSh), aFoam)) : float(1);
  const surfaceSlope = ripple.mul(bankChop);
  const N = normalize(vec3(surfaceSlope.x.mul(waveSlope), float(1), surfaceSlope.y.mul(waveSlope)));

  const V = normalize(cameraPosition.sub(positionWorld));
  // Air to freshwater at normal incidence reflects about 2.04 percent.
  const viewCosine = saturate(N.dot(V));
  const fres = pow(oneMinus(viewCosine), 5).mul(.9796).add(.0204);

  /* The preview uses the indirect-light palette for the analytic reflection.
     Angle, Fresnel, waves and the water body's own depth colours stay the same. */
  const R = reflect(V.negate(), N);
  const up = saturate(R.y);
  const sunUp = uSun.y.max(0.02);
  let skyC = waterLighting.reflectedSkyColour(up, sunUp, R);
  let glowShare = null;
  if (nordic) {
    glowShare = reflectedSunGlow({ R, up, sun: uSun });
    skyC = mix(skyC, waterSkyGlow, glowShare);
  }

  /* THE WORLD IN THE WATER (water-reflection.mjs): the shores, trees, banks and hills the reflected ray
     finds on screen, read off a calmer surface than the chop's (its own share of the wave slope, less far
     off), blended with the sky using the confidence of the depth hit. The water
     reflects either source through the same Fresnel term. */
  if (reflection || (bank && measuredBank)) {
    const params = reflection?.params ?? WATER_REFLECTION;
    const { tilt, tiltMetres } = params;
    const k = mix(float(tilt[0]), float(tilt[1]), smoothstep(tiltMetres[0], tiltMetres[1], cd)).mul(waveSlope);
    const Rm = reflect(V.negate(), normalize(vec3(surfaceSlope.x.mul(k), float(1), surfaceSlope.y.mul(k))));
    const ray = normalize(vec3(Rm.x, Rm.y.max(0.02), Rm.z));
    const hit = reflection ? reflection.trace(positionWorld, ray) : vec4(0);
    if (bank && measuredBank) {
      const bankHit = reflectedBank(measuredBank, { point: positionWorld, direction: ray, screenWeight: hit.a,
        shore: aSh, sun: uSun, lighting: waterLighting, cloud });
      const bankColour = lightScale ? bankHit.rgb.div(lightScale.max(.05)) : bankHit.rgb;
      skyC = mix(skyC, bankColour, bankHit.a);
    }
    const found = hit.a.mul(params.strength);
    /* what the calm ray finds stands in front of the sky's sun glow, as the far shore's band did; the
       ripples' steeper facets still mirror some of the bright sky round a low sun past it, so a share of
       the glow (`glowOver`) lies over what is found and the road's glitter path keeps its light */
    const world = lightScale ? hit.rgb.div(lightScale.max(0.05)) : hit.rgb;
    skyC = mix(skyC, glowShare ? mix(world, waterSkyGlow, glowShare.mul(params.glowOver)) : world, found);
  }

  /* depth: the bed falls away from the bank, so the shallows keep their own colour.
     The ramp is the water's own scale -- 30 m of shallows suits a fjord, but on a
     pond whose whole radius is ten metres it kept every pixel pale */
  /* the deep body is the blue the club's aerials show, not steel grey */
  const depth = smoothstep(0.0, 1.0, saturate(aSh.div(ocean ? float(14) : mix(float(7), float(30), aFoam))));
  /* the regulated fjÃƒÂ¤rd's bottom reading up through thin water: pale silt in the
     shallowest film, then the dark olive weed the close aerial shows */
  const aDp = attribute('aDepth', 'float');
  // A surface-only DTM supplies no bed observation. Keep its water shader
  // independent of the coplanar terrain instead of displaying invented silt.
  const bed = showBed ? oneMinus(smoothstep(0.12, 1.1, aDp)).mul(aFoam) : float(0);
  const siltGrain = texture(DETAIL, wp.mul(0.24)).g.sub(0.5).mul(0.26).add(1);
  const bedCol = mix(color(0x6e5f44), color(0x233827), smoothstep(0.18, 0.6, aDp)).mul(siltGrain);

  /* the share of the sun past the clouds, read per pixel here, where a pond's few large triangles would blur
     the cloud's edge per vertex: the sparkle's, and with `cloudShade` the body's (water-above.mjs) */
  const sunlit = cloud ? cloud.sunlightAt(positionWorld) : null;
  const bodySun = cloudShade && sunlit ? bodySunlit({ sunlit, V, sunUp: uSun.y, long: longShadows }) : null;
  const shade = bodySun ? bodyCloudShade(bodySun) : null;
  /* from above, the calm and gusty patches: glassy and ruffled (water-above.mjs) */
  const rough = lanes && patchChop ? waterRoughness({ chop: patchChop, V }) : null;

  // Teal shallows, blue depths and the active atmosphere's reflected sky.
  let body = mix(paintedWaterShallow, paintedWaterDeep, depth);
  if (showBed) {
    // A refracted ray travels farther through the water on an oblique view.
    // Absorb red first so the shallow bed's warm colour gives way to the
    // water's deep tint. Only surfaces with bed data sample aDepth here.
    const underCosine = float(1).sub(oneMinus(viewCosine.mul(viewCosine)).mul(1 / (1.333 * 1.333))).sqrt();
    const path = aDp.max(0).div(underCosine);
    const transmission = vec3(-.90, -.53, -.43).mul(path).exp();
    const transmitted = mix(paintedWaterDeep, paintedWaterShallow, transmission);
    body = mix(body, transmitted, .7);
  }
  body = mix(body, bedCol, bed.mul(0.6));
  /* Subtle sunlit shallow-water caustics using existing wave taps (zero extra texture reads) */
  const causticWave = pow(saturate(float(1).sub(n1.x.sub(n2.y).abs().mul(2.6))), 3.0)
    .mul(pow(saturate(float(1).sub(n2.x.add(n1.y).abs().mul(2.4))), 2.0));
  const shallowMask = oneMinus(smoothstep(0.15, 2.8, aSh)).max(bed).mul(oneMinus(smoothstep(55, 160, cd)));
  const causticLight = smoothstep(0.14, 0.45, sunUp).mul(sunlit ?? float(1)).mul(paintedWaterSparkle.mul(2.2).clamp(0, 1));
  body = body.add(waterSun.mul(causticWave).mul(shallowMask).mul(causticLight).mul(0.22));
  /* THE BANK IN THE WATER (2 November). A pond's body ran in one flat colour up
     to its waterline, and from the course's high views every pond read as a
     sticker. The water a stride or two inside the bank holds the bank's own
     reflection and shade: darker and greener, in each light's own water colour
     (WATER_BANK), fading out by `reach` metres from the shore. Not on the open
     sea. The sky's reflection, laid over the body below by the fresnel term,
     still takes the grazing views. ?waterbank=0 is the before. */
  if (bank && !ocean && !sea && !measuredBank) {
    const rim = oneMinus(smoothstep(WATER_BANK.reach[0], WATER_BANK.reach[1], aSh)).mul(WATER_BANK.share);
    body = mix(body, body.mul(vec3(...WATER_BANK.tint)), rim);
  }
  /* the waves from above: a facet toward the sun lighter, away darker (water-road.mjs), as rough as the patch, giving
     way in a cloud's shade */
  if (relief) body = body.mul(bodyRelief({ N, sun: uSun, sunlit: bodySun, rough }));
  /* from above: the body in a cloud's shade as level ground is, and ruffled water a little lighter (water-above.mjs) */
  if (shade) body = body.mul(shade);
  if (rough) body = body.mul(waterLanes({ chop: patchChop, V }));
  /* Keep grazing inland reflections crisp sky-blue rather than flat pale beige haze,
     without darkening narrow sunlit ditches or streams into bank mud. */
  if (!ocean && !sea) {
    const lowHorizonDamp = oneMinus(smoothstep(0.02, 0.28, up)).mul(oneMinus(aFoam.mul(0.5)));
    skyC = mix(skyC, skyC.mul(vec3(0.66, 0.84, 1.0)), lowHorizonDamp.mul(0.34));
  }
  const grazingDamp = !ocean && !sea
    ? float(1).sub(smoothstep(0.45, 0.92, fres).mul(oneMinus(aFoam.mul(0.5))).mul(0.26))
    : float(1);
  /* toward a low sun the water mirrors more of its glowing sky (water-road.mjs) */
  const skyShare = (mirror && glowShare
    ? fres.add(oneMinus(fres).mul(mirrorShare({ fres, glow: glowShare })).mul(glowShare).mul(.22)) : fres).mul(grazingDamp);
  let c = mix(body, skyC, skyShare);
  /* the sun's own reflection -- the single thing that says a surface is moving */
  const H = normalize(V.add(uSun));
  // Short-fetch water has a tight sun reflection. Filter the edge of that
  // lobe over the actual pixel footprint as the view or wind moves.
  const nh = saturate(N.dot(H));
  const pixelLobe = nh.fwidth().min(.0035);
  const pondGlint = smoothstep(float(.996).sub(pixelLobe), float(.9995).add(pixelLobe), nh);
  const uWaterGlint = ocean || sea ? glint : glint.mul(mix(pondGlint, float(1), aFoam));
  /* painted sparkle: dabs of white where the ripple faces the sun, not a pinpoint glint */
  /* a cloud's shade puts the sparkle out (`sunlit`, above) */
  const dabs = smoothstep(0.985, 0.996, saturate(N.dot(H)));
  /* the water batch's road: past a few hundred metres the dabs gave way to their expectation over the
     ripples' own spread of slopes (these very weights, chop and slope), in the sun's colour (nordic-water.mjs) */
  const sigma = nordic && !road ? fineWeight.mul(fineWeight).add(finestWeight.mul(finestWeight)).add(0.7 * 0.7 + 0.9 * 0.9).sqrt()
    .mul(rippleAmp).mul(waveSlope * SLOPE_SCALE) : null;
  /* THE SUN'S ROAD, SPARKLING TO THE HORIZON: the dabs at every distance, brighter toward grazing, in the sun's
     colour, put out by a cloud's shade only under a high sun (water-road.mjs) */
  const sparkle = road
    ? waterSun.mul(sunRoad({ nh: N.dot(H), vh: V.dot(H), sunUp: uSun.y, sunlight: sunlit }))
      .mul(paintedWaterSparkle).mul(uWaterGlint)
    : nordic
    ? waterSun.mul(mix(expectedGlitter({ V, L: uSun, sigma }), dabs, oneMinus(smoothstep(NORDIC_WATER.sharpMetres[0], NORDIC_WATER.sharpMetres[1], cd))))
      .mul(paintedWaterSparkle).mul(uWaterGlint)
    : color(0xfff4d9).mul(dabs).mul(paintedWaterSparkle).mul(uWaterGlint);
  /* from above the glint is a field of sparkles, not a milky sheet (water-road.mjs glintAbove); along the water,
     where the road is, it is as it was */
  const speckle = sparklesAbove
    ? texture(DETAIL, wp.mul(WATER_ROAD.above.scale).add(vec2(t.mul(-0.0012), t.mul(0.0009)))).a : null;
  const glinting = speckle ? sparkle.mul(glintAbove({ V, speckle })) : sparkle;
  c = c.add(sunlit && !road ? glinting.mul(sunlit) : glinting);
  /* foam, broken up by noise so a shoreline is a shoreline and not a stripe */
  /* Foam only where there is enough water behind it to make a wave. A metre-deep
     pond in a field has none at all, and drawing a three-metre white band round every
     one of them made fifteen ponds look like fifteen holes cut in an ice sheet. The
     lake gets a thin, broken line -- thresholded against noise so it is a scatter of
     wash rather than a rim. */
  const fw = texture(DETAIL, drift(4, 0.55, vec2(t.mul(0.035), t.mul(0.02)))).g;
  const foam = saturate(oneMinus(smoothstep(0.15, ocean ? 0.7 : 1.5, aSh)).mul(smoothstep(0.44, 0.72, fw)))
                 .mul(aFoam).mul(oneMinus(bed.mul(0.85)));
  /* the wash is lit as the ground is, and takes the body's cloud shade */
  c = mix(c, shade ? color(0xdfeeee).mul(shade) : color(0xdfeeee), foam.mul(ocean ? 0.4 : 0.24));

  /* a pond bed a metre down should be a hint, not the picture: ponds start denser */
  let opacity = mix(mix(float(0.86), float(0.97), depth),
                      mix(float(0.62), float(0.97), depth), aFoam)
                    .add(foam.mul(0.2)).sub(bed.mul(0.28)).clamp(0.4, 1);
  /* in from nothing at the shore (WATER_SHORE_FADE) */
  if (shoreFade) {
    // A creek can be narrower than the lake's entire shoreline fade.
    const shoreWidth = mix(float(.38), float(WATER_SHORE_FADE.metres), aFoam);
    opacity = opacity.mul(smoothstep(0, shoreWidth, aSh));
  }
  return { colour: c, opacity, wp, seaFade };
}
