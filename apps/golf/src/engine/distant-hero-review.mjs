// 48 px by default (owner decision, 4 November; 24 px, approved on 23 September, is
// the before). Explicit 0 retains geographic tree detail. Keep the hardware-measured
// thresholds and reject unsupported overrides.
export function distantHeroReviewPixels(search = '') {
  const value = new URLSearchParams(search).get('distanthero');
  if (value === null) return 48;
  return value === '16' ? 16 : value === '32' ? 32 : value === '48' ? 48 : value === '24' || value === '1' ? 24 : 0;
}

/* WHAT STANDS NEAR THE EYE IS A MODEL (2 December; owner request: be smart with the LOD). A tree's detail goes by
   where it stands, and that rule is kept: the course's corridor is Hero, the band round it Full, the land beyond
   impostors. But the camera now walks and flies anywhere (ui/camera-navigation.mjs), and a tree beyond the corridor
   seen from twenty metres was a billboard of 128 px a side magnified into blocks. So place sets the least a tree
   is drawn with, and nearness may raise it: a tree taller than 13% of the view (`full`: 140 px at 1080p, where its
   impostor's 128 px picture runs out) is drawn as the Full model, and one that fills two fifths of the view
   (`hero`) as Hero, with the 48 px rule's hysteresis, dwell and crossfade. From a tee, a green or a flight along a
   hole no tree off the corridor is that near, so those views switch nothing, as before.
   They are SHARES OF THE VIEW'S HEIGHT, not pixels: nearness is an angle. In pixels a 4K screen would have raised
   trees at twice the distance, and a tee view would have begun to switch again.
   ?neartree=0 is the before; the geographic opt-out (?distanthero=0) turns it off too. */
export function nearTreeShares(search = '') {
  const off = distantHeroReviewPixels(search) === 0 || new URLSearchParams(search).get('neartree') === '0';
  return off ? { full: 0, hero: 0 } : { full: 0.13, hero: 0.39 };
}
