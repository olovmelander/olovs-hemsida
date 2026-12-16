// The previous shared forms (b520be56) for comparisons and the phone path.
// Only the selected geometry and leaf maps are fetched.
const asset = (sha256, bytes, kind) => {
  const mesh = typeof kind === 'number';
  const file = 'realistic-v2/' + sha256 + (mesh ? '.glb' : '.png');
  return mesh ? { file, sha256, bytes, tris: kind } : { file, sha256, bytes };
};

export const pine = [
  {
    hero: asset('31a7bcfe9b69b0f9fc570f92a2ab43071c47f1502f614adfdfc0f374d827b2b5', 331784, 11400),
    full: asset('e8c8832efce7230464c696d8d2a797cced3c9a5b6bc3becec2ad5436fbdfa7fd', 97972, 2880),
  },
  {
    hero: asset('1c8291009bf40078b0cf0ba61dcfc571a41278174241029685225aabdc951953', 329908, 11400),
    full: asset('f40b83d9576d410682cb49855bc8bdf491ccc38738a2978227a25feb1f7fb6a3', 97768, 2880),
  },
  {
    hero: asset('858f86c407ffa66a22818a54b4af64a06f3397f57b9330809bc6b43a301a5edd', 323452, 11400),
    full: asset('8a7f2350e07c6e589bfbea8a5c0dc162660807703a709fca60ba9c5960074c94', 96432, 2880),
  },
];

export const birch = [
  {
    hero: asset('e3e1d2152cf713aea3330d7480c8dd8db3583feb0e459b234cc7215be75d2451', 348148, 11960),
    full: asset('c6c5928675e7c13a6203b3297ee69c2c455d62eada00e93038040d86a58d3245', 96092, 2940),
  },
  {
    hero: asset('e954c63de339e58182c88536849773d316fb0f6ad16c396ef216126dfbd3430a', 347556, 11960),
    full: asset('aef36a20d882ca0bb6697e4c409afa041fc8d219501220db4621680df4ff5fe8', 96036, 2940),
  },
  {
    hero: asset('bd4b098dd54b238ac2575ea249b705c012441ff5bd5fba2f9eacd1f5c9c2e533', 350796, 11960),
    full: asset('559353255f9ae77898e8e7e63a884d72a6aff46e7eb02b6edeb4825e7bb4dd93', 96804, 2940),
  },
];

export const leaves = {
  atlas: asset('ea6fbd9a8b163fed0ccb59fd40fec08a1ddba8d4ba602fe6b9333bef4f4f656c', 921433, 'png'),
  normals: asset('66883c5685ed049eed70082717679415c6211ea250cc923381f9533f322afc2b', 215989, 'png'),
  mean: [0.8166, 0.8372, 0.7994],
  lowAtlas: asset('615cee14bc48da42b3cf7310cd768291b04aeb4d7dc52a1d1244906ab12c306b', 254754, 'png'),
};
