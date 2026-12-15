// Original art direction informed by The Witness's warm/cool colour grouping.
// These are authored sRGB pigments, not sampled game assets or an official palette.
/* THE TURF, RE-HUED (2026-09-18), every colour at the brightness it had.
   Measured in HSV the mown surfaces sat at 96-136 degrees -- the green at 136 is
   TEAL, which is why it went minty the day height of cut lifted it -- where the
   turf in nine Trackman and EA reference renders sits near 71. The fairway was
   the most saturated thing on screen at 0.75. And the uncut grass was MUSTARD:
   fescue and heath at 0.62-0.70, so under the autumn light the course read as
   emerald cuts in an ochre field, two worlds with nothing between them; fescue
   gone to straw is nearer 0.45. Bunker sand was golder (0.41) than Swedish
   sand is.
   Kept on purpose: a green is COOLER than the fairway round it (the test below
   holds its blue-to-green ratio 1.5x the fairway's) -- 24 degrees now, not 30,
   and 118 is the warmest green that still passes. Saturation 0.58-0.68 is still
   above the references' 0.53-0.62, which is what a painted look is for.
   The BRIGHTNESS steps between the cuts are not here: material.js CUT_TONE. */
export const PAINTED_GROUND = {
  rough:0x416821, fescue:0x8e8344, semi:0x3f6921,
  fair:0x3d6e22, green:0x27682c, fringe:0x356224, tee:0x427026,
  sand:0xe2cca0, waste:0xc2aa82, path:0x828078, heath:0x808042, forest:0x2f522d,
  shore:0xb29660, canopy:0x24482e, canopyLight:0x587f24,
  wet:0x3e6547, rock:0x76828e, cropA:0xbd9b3e, cropB:0x6d8931,
  cropC:0xaf8448, slash:0x87683e, hard:0x888780, gravel:0x7c7d78,
  hay:0xba9e45, lawn:0x38701d, aspT:0x42474c, aspL:0x4b5055,
  soil:0x7e6249, ballast:0x7c7b74, riprap:0x959992, mud:0x5c4a3a,
  trackClay:0x957a5e, trackRed:0x9a5644,
};
/* the nine colours as they were, for ?palette=classic: the A/B and the way back */
export const PAINTED_GROUND_CLASSIC = {
  ...PAINTED_GROUND,
  rough:0x527e26, fescue:0xa78f32, semi:0x487d25,
  fair:0x367f20, green:0x28713c, fringe:0x3a7029, tee:0x458328,
  sand:0xe3c887, heath:0x979039,
};
/** Anything but the one known name is the current palette: a shared link must open. */
export function paintedGroundPalette(search = globalThis.location?.search || '') {
  return new URLSearchParams(search).get('palette') === 'classic' ? PAINTED_GROUND_CLASSIC : PAINTED_GROUND;
}
export const PAINTED_SCENERY = {
  wallRed:0xb44830, wallOchre:0xe0bb66, wallCream:0xded4ac,
  wallGrey:0x9ca399, wallWood:0x92795c, roofSlate:0x505e69,
  roofClay:0x995e48, trim:0xf0ead7, industrial:0x9faeb0, clubhouse:0xe7dfc5,
  stone:0x8899a5, wood:0x804b2c, cutWood:0xd0aa65,
  tuft:[0x557331,0xb4a343], bush:[0x3f733d,0x91973c],
};
export const FOLIAGE_PALETTES = {
  // Visby martall: muted blue/grey-green needles and restrained olive tips.
  // Selected by its catalogue so close meshes and distant impostors agree.
  martall:[0x182e27,0x385343,0x738368],
  // Stronger green midtones and less chalky yellow in sunlit crowns.
  tall:[0x193c2b,0x3c7328,0x7ba638], gran:[0x183b2e,0x2e6334,0x60963f],
  bjork:[0x284b20,0x5b9425,0x99bd36], al:[0x1d472b,0x40822d,0x83b33c],
  ek:[0x304a1d,0x689023,0xafb933],
};
// One hue family per crown; narrow crossovers avoid muddy green/orange blends.
// Birch is predominantly gold, oak carries the strongest copper and crimson.
export const AUTUMN_FOLIAGE = {
  bjork:{ breaks:[.63,.90], ramps:[
    [0x80521a,0xdda01e,0xffd54b], [0x87351c,0xdd701b,0xffab34], [0x77252b,0xc14727,0xf27b38],
  ] },
  ek:{ breaks:[.30,.68], ramps:[
    [0x785019,0xcb901f,0xf4be40], [0x822c17,0xdb591c,0xfa912e], [0x691f34,0xb92f2d,0xee6537],
  ] },
  al:{ breaks:[.74,.94], ramps:[
    [0x30462b,0x698532,0xacb548], [0x63511e,0xb49a2c,0xe7bf42], [0x754220,0xbb792b,0xe7a342],
  ] },
};

// The same eight atmosphere identities, with lighting and pigments composed
// together. Kept separate so the natural rendering mode retains its palette.
// cloudShadow: the share of the ground in a cloud's shade and how much of the
// sun that shade takes (cloud-shadow.mjs), in each preset with a sun; lighter
// than a tree's shadow, lightest where a low sun is thin already. valleyMist:
// the mist lying in the low ground (aerial-perspective.mjs), density per metre
// at the course's low ground and the height it thins over, at dawn and in mist.
// bloomThreshold, skyCloudGlow: the glow at a low sun (glow.mjs): the threshold,
// just above the preset's broad sky, cloud and haze paint (0.86 where unset),
// and how far past their paint the clouds' centres shine at the sun, so they
// are what crosses it. glaze: the light's colour laid over the land
// (aerial-perspective.mjs), a share of every colour the haze reaches given to
// the tint at its own brightness. wind: the floor of a light's own wind in the
// visible air (one-wind.mjs lightWind), in the storm alone. skyCloudSun,
// skyCloudBase: the clouds lit by the sun (painted-sky.mjs), in each light with
// a sun and clouds: its share, and the colour of a cloud's shaded base and far
// flank, darker than its lit paint and apart from the sky's blue. The audit of the
// nine lights (docs/visual-lights-2026-09-25.md) set the blue hour, golden
// hour, dawn, midnight sun and storm below; LIGHTS_BEFORE keeps what they were.
export const PAINTED_ATMOSPHERES = {
  noon:{ sun:0xfff0d6, int:2.95, hemiS:0xa8c6e0, hemiG:0x425736, hemiI:.94,
    fog:0x89b4ca, paintedFog:0x8cb8d0, exp:1.00, paintedFill:1.0, groundStrength:.92,
    skyPalette:.10, skyZenith:0x1058ac, skyHorizon:0x88c2dc, skyRadiance:.05, paintedSkyExposure:1, cloud:.28,
    environment:{ground:0x4a5d3e,horizon:0xb4d2e0,zenith:0x3b7cb8}, environmentIntensity:.46,
    foliage:{strength:1.06,direct:.96}, water:[0x20849c,0x113d74], waterLight:1, sparkle:.22,
    shadowSky:.09, cloudShadow:{cover:.30,opacity:.64}, skyCloudSun:1, skyCloudBase:0x909aaf,
  },
  // A cloudless summer day: a deep blue zenith over a crisp luminous horizon,
  // high afternoon sun, clear air, rich greens and deep Nordic water. No clouds,
  // so no cloud shadows and no cloud paint.
  summer:{ sun:0xfff4dd, int:3.15, hemiS:0x95bee5, hemiG:0x405633, hemiI:.90,
    fog:0x8ab8d2, paintedFog:0x90bed9, exp:1.00, paintedFill:1.0, groundStrength:.94,
    skyPalette:.10, skyZenith:0x0b4cb6, skyHorizon:0x82bde2, skyRadiance:.05, paintedSkyExposure:1, cloud:0, cloudDensity:0,
    skySunGlow:0xfff6e0, skySunGlowStrength:.15,
    environment:{ground:0x485b3b,horizon:0xadd2e8,zenith:0x2e72be}, environmentIntensity:.46,
    foliage:{strength:1.08,direct:.97}, water:[0x1c86a2,0x0e3f7e], waterLight:1, sparkle:.38,
    shadowSky:.095,
  },
  // Low honey-coloured sunlight, cool cobalt shade and a sunward amber glow.
  golden:{ sun:0xffbe74, int:4.15, hemiS:0x7c9fd6, hemiG:0x5e5740, hemiI:1.42,
    fog:0xc2a486, paintedFog:0xbda492, exp:1.05, paintedFill:1.0, groundStrength:.95,
    skyPalette:.24, skyZenith:0x2e6eb0, skyHorizon:0xa4bad0, skyRadiance:.46, paintedSkyExposure:.95, cloud:.24,
    skyCloudLit:0xffd49b, skyCloudShade:0x7f8fae,
    skySunGlow:0xffb65e, skySunGlowStrength:.92, hazeGlow:.5,
    environment:{ground:0x665942,horizon:0xdca972,zenith:0x4b74a6}, environmentIntensity:.49,
    foliage:{strength:1.10,direct:.96,sunWhite:.16,shadowWhite:.34,back:.48},
    water:[0x24444a,0x102235], waterLight:.94, sparkle:.38,
    shadowSky:.11, cloudShadow:{cover:.22,opacity:.58}, bloomThreshold:.70, skyCloudGlow:.5,
    skyCloudSun:1, skyCloudBase:0x847e9e,
  },
  // Pearl and rose: crisp cool morning shadows under rose-gold low sunlight and valley mist.
  dawn:{ sun:0xffcca8, int:2.15, hemiS:0xa2b6d6, hemiG:0x49534c, hemiI:1.18,
    fog:0xb8b8c9, paintedFog:0xbcc6d9, exp:1.04, paintedFill:1.02, groundStrength:.94,
    skyZenith:0x7494be, skyHorizon:0xf0a6b2, skyRadiance:.65, paintedSkyExposure:.62,
    skyCloudLit:0xedd0d7, skyCloudShade:0x7280a0,
    skySunGlow:0xffc79a, skySunGlowStrength:.72, hazeGlow:.5,
    environment:{ground:0x53564c,horizon:0xcab0be,zenith:0x6280ae}, environmentIntensity:.48,
    foliage:{strength:.92,direct:.76,back:.36,sunWhite:.18,shadowWhite:.40}, water:[0x324854,0x18293d], waterLight:.85, sparkle:.34,
    glaze:{tint:0xe8b8a8,amount:.12},
    shadowSky:.09, cloudShadow:{cover:.30,opacity:.48}, valleyMist:{density:.0016,height:6},
    bloomThreshold:.60, skyCloudGlow:1.31, skyCloudSun:1, skyCloudBase:0x8781a0,
  },
  midnight:{ sun:0xffa656, int:2.55, hemiS:0x8ea0c8, hemiG:0x50473e, hemiI:1.36,
    fog:0xa89eae, paintedFog:0xa2a6c0, exp:1.06, paintedFill:1.02, groundStrength:.95,
    skyPalette:.35, skyZenith:0x3e5294, skyHorizon:0xe9a66c, skyRadiance:.40, paintedSkyExposure:.64,
    skyCloudLit:0xecc6a4, skyCloudShade:0x6c7390,
    skySunGlow:0xffc27c, skySunGlowStrength:.70, hazeGlow:.5,
    environment:{ground:0x554c40,horizon:0xc89d7f,zenith:0x546894}, environmentIntensity:.52,
    // crowns take the low sun's gold, and the land a subtle amber warmth
    foliage:{strength:.90,direct:.84,back:.44,sunWhite:.22,shadowWhite:.44}, water:[0x2f434e,0x162438], waterLight:.86, sparkle:.46,
    glaze:{tint:0xf0c286,amount:.11},
    shadowSky:.09, cloudShadow:{cover:.18,opacity:.48}, bloomThreshold:.50, skyCloudGlow:2.16,
    skyCloudSun:1, skyCloudBase:0x807692,
  },
  // The sky is the light: luminous cobalt over a periwinkle horizon, brighter
  // than the deep twilight terrain beneath it, while keeping foreground contours readable.
  bluehour:{ hemiS:0x7d9cd8, hemiG:0x3f4c5e, hemiI:1.14,
    fog:0x667ea3, paintedFog:0x6a82a8, exp:1.04, paintedFill:1.02, groundStrength:.95,
    skyZenith:0x153a96, skyHorizon:0x828ec4, paintedSkyExposure:.58,
    skyCloudLit:0x8890b4, skyCloudShade:0x3b4968,
    environment:{ground:0x485668,horizon:0x8096be,zenith:0x3d5c9a}, environmentIntensity:.54,
    foliage:{strength:.47,direct:.03,shadowWhite:.26}, water:[0x1f3144,0x0f1c30], waterLight:.64, sparkle:.015,
    glaze:{tint:0x708cb8,amount:.24},
  },
  // A heavy front: low brooding storm deck over rich dark rain-soaked turf.
  storm:{ hemiS:0xa4bac8, hemiG:0x4b5b54, hemiI:1.38,
    fog:0x6f8594, paintedFog:0x728896, exp:1.04, paintedFill:1.02, groundStrength:.94,
    skyZenith:0x324a60, skyHorizon:0x7e97a6, paintedSkyExposure:.42, cloudScale:.0001,
    skyCloudLit:0x788a98, skyCloudShade:0x607384,
    environment:{ground:0x505e5b,horizon:0x849aa6,zenith:0x4d667b}, environmentIntensity:.50,
    foliage:{strength:.72,direct:.12}, water:[0x27393f,0x14222b], waterLight:.72, sparkle:.06,
    grassSheen:.68, glaze:{tint:0xa4b0b6,amount:.16}, wind:{ms:12,gust:18},
  },
  mist:{ hemiS:0xc2d4d8, hemiG:0x4c5a4c, hemiI:1.28,
    fog:0xa2b8ba, paintedFog:0xb2c6c6, exp:.98, paintedFill:1.0, groundStrength:.90,
    skyZenith:0x92acb6, skyHorizon:0xccd8d6, paintedSkyExposure:.86,
    skyCloudLit:0xcad6d4, skyCloudShade:0x899fa6,
    environment:{ground:0x5c685a,horizon:0xbdcecd,zenith:0x8ea9b4}, environmentIntensity:.48,
    foliage:{strength:.78,direct:.08}, water:[0x3d5558,0x223640], waterLight:.82, sparkle:.025,
    valleyMist:{density:.0022,height:9},
  },
  host:{ sun:0xffce8a, int:2.90, hemiS:0xa0b8d4, hemiG:0x4e4635, hemiI:1.08,
    fog:0x9ab6c8, paintedFog:0x9ebcd0, dens:.00035, exp:1.03, paintedFill:1.02, groundStrength:.94,
    skyPalette:.30, skyZenith:0x1b5ca4, skyHorizon:0xa2c8d8, skyRadiance:.46, paintedSkyExposure:.97, cloud:.34,
    skyCloudLit:0xffedcf, skyCloudShade:0x8498b4,
    skySunGlow:0xfff0d0, skySunGlowStrength:.40, hazeGlow:.4,
    environment:{ground:0x584d3a,horizon:0xd0c0a6,zenith:0x5c89b4}, environmentIntensity:.46,
    foliage:{strength:1.12,direct:.94,back:.38}, water:[0x267486,0x143e6e], waterLight:.95, sparkle:.46,
    leaf:0xd6a442, reed:0xbe9855,
    shadowSky:.09, cloudShadow:{cover:.32,opacity:.62}, skyCloudGlow:.27, skyCloudSun:1, skyCloudBase:0x9095aa,
  },
  // A clear January day over snow: deep cold Nordic blue overhead, pale icy horizon,
  // crisp golden low sun, and rich blue snow shadows.
  winter:{ sun:0xffe5c0, int:3.00, hemiS:0x94b6e6, hemiG:0x8696ab, hemiI:1.04,
    fog:0xa0b9d0, paintedFog:0xa8c0d8, exp:.96, paintedFill:1.0,
    skyPalette:.20, skyZenith:0x1e59b0, skyHorizon:0xbad2e8, skyRadiance:.12, paintedSkyExposure:.95, cloud:.20,
    /* the clouds' lit paint under the glow's 0.86 with its margin: snow-white clouds glowed */
    skyCloudLit:0xeee9e2, skyCloudShade:0x8da0bc,
    skySunGlow:0xffdfae, skySunGlowStrength:.45, hazeGlow:.3,
    environment:{ground:0x98a8bc,horizon:0xc0d2e4,zenith:0x4b80be}, environmentIntensity:.48,
    foliage:{strength:.98,direct:.92,back:.34}, water:[0x327288,0x1a4474], waterLight:.92, sparkle:.32,
    shadowSky:.15, cloudShadow:{cover:.20,opacity:.52}, skyCloudSun:1, skyCloudBase:0x9098ad,
    snow:1, bare:1,
  },
};

/* THE NINE LIGHTS BEFORE THE AUDIT (?lights=before): each changed value as it
   was, the sun's height in atmosphere-presets.mjs included, and none of what the
   audit added (a glaze, the storm's wind). */
export const LIGHTS_BEFORE = {
  golden:{ dir:[-0.56,0.15,0.71], hemiS:0x95aed0, hemiI:1.40, environmentIntensity:.48, shadowSky:.10 },
  noon:{ dir:[-0.22,0.88,0.42] },
  dawn:{ skyZenith:0x527dbd, foliage:{strength:.91,direct:.57,back:.30}, glaze:undefined },
  midnight:{ foliage:{strength:.90,direct:.70,back:.38}, glaze:undefined },
  bluehour:{ hemiS:0xa7bddf, hemiI:1.85, exp:1.14, skyZenith:0x284b95, skyHorizon:0xa894c7, paintedSkyExposure:.20,
    foliage:{strength:.64,direct:.03}, glaze:undefined },
  storm:{ paintedSkyExposure:.46, cloudScale:.00026, skyCloudLit:0x9aaeba, skyCloudShade:0x5d7186,
    grassSheen:.36, glaze:undefined, wind:undefined },
};

/** A light as the player paints it: the painted atmosphere over the authored
    preset; `before` gives the light as it was before the audit. */
export function paintedAtmosphere(name, base, { before = false } = {}) {
  return {...base,grassSheen:.36,...PAINTED_ATMOSPHERES[name],...(before ? LIGHTS_BEFORE[name] : null)};
}
