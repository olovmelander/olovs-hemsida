"""BARKS FROM CC0 PBR SETS (owner request, 30 November / 1 December 2026: real PBR bark across the species).

Each set is CC0 1.0 Public Domain, recorded with its URLs and SHA-256 checksums in
docs/graphics/visby-martall-2026-11-30/sources.json:
- björk:      TextureCan "Birch Tree Bark Texture (Wood 0027)" + ambientCG "Bark 004" (dark foot)
- tall:       Poly Haven "Pine Bark" (pine_bark) -- shared by inland Scots pine and Visby martall
- gran:       ambientCG "Bark 014" (European fir / Norway spruce scaly bark)
- ek:         Poly Haven "Bark Willow 02" (bark_willow_02) -- deeply furrowed rugged oak ridges
- al:         ambientCG "Bark 002" (dark, tightly fissured deciduous alder bark)

Each set's colour, OpenGL normal and height maps are resampled to the engine's bark format, one 0.6 m tile
(realistic_trees.py BARK_TILE): <out>/bark-<key>-colour.png (sRGB, as bark_atlas.py's Standard render) and
bark-<key>-normal.png (the normal's x and y in R and G, its height in B, as its Raw render). pack_bark.mjs --keys
then halves the relief and records the means, and publish_bark.mjs puts them in the catalogues. The sources are
seamless, so each tile wraps round a trunk and repeats up it.

    blender -b --factory-startup -P tools/blender-tree-study/realistic/bark_pbr.py -- <out> <sources root or key=dir...> [--keys tall,gran,ek,al]"""
import sys
from pathlib import Path

import bpy
import numpy as np

SIZE = 1024      # 0.59 mm a pixel on the 0.6 m tile (512 px normal+height after pack_bark.mjs): crisp up close across all 5 species
SETS = {
    # key: (default folder name / positional index, colour, normal (OpenGL), height, desaturation, levels (black, white, gamma) or None, normal_gain)
    # (the white bark's green-grey weathering and grey cast made the trunks read grey, not "striking": its colour is
    # half desaturated and its levels lifted so the bark is chalky white and its lenticels and scars stay black)
    'björk': ('wood_0027', 'wood_0027_color_2k.jpg', 'wood_0027_normal_opengl_2k.png', 'wood_0027_height_2k.png', 0.55, (.16, .74, .8), 1.0),
    'björk-foot': ('Bark004', 'Bark004_2K-JPG_Color.jpg', 'Bark004_2K-JPG_NormalGL.jpg', 'Bark004_2K-JPG_Displacement.jpg', 0.92, None, 1.0),
    # Scots pine & Visby martall: keep rich plate-to-crevice luminance & subtle natural warmth so the grey-to-flame-orange
    # trunk vertex colour gradient drives the species tone without fighting the scan
    'tall': ('ph_pine_bark', 'pine_bark_diff_2k.png', 'pine_bark_nor_gl_2k.png', 'pine_bark_disp_2k.png', 0.48, (.04, .74, .95), 1.15),
    # Norway spruce: flaking scaly European fir/spruce bark, slightly boosted normal relief so scales catch sunlight cleanly
    'gran': ('acg_Bark014', 'Bark014_2K-JPG_Color.jpg', 'Bark014_2K-JPG_NormalGL.jpg', 'Bark014_2K-JPG_Displacement.jpg', 0.28, (.05, .74, .96), 1.50),
    # Pasture oak: deeply furrowed interlaced ridges; high plate/crevice contrast so furrows read across a fairway
    'ek': ('ph_bark_willow_02', 'bark_willow_02_diff_2k.png', 'bark_willow_02_nor_gl_2k.png', 'bark_willow_02_disp_2k.png', 0.45, (.08, .76, .95), 1.0),
    # Alder: tightly fissured deciduous bark, gently toned normal so REALISTIC_BARK.reliefBy.al stays natural without crunch
    'al': ('acg_Bark002', 'Bark002_2K-JPG_Color.jpg', 'Bark002_2K-JPG_NormalGL.jpg', 'Bark002_2K-JPG_Displacement.jpg', 0.55, (.08, .80, .95), 0.72),
}


def load(path, size):
    """The image's stored values (no colour conversion) as an array of rows from the bottom, resampled to size."""
    im = bpy.data.images.load(str(path), check_existing=False)
    im.colorspace_settings.name = 'Non-Color'
    im.scale(size, size)
    px = np.empty(size * size * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(size, size, 4)


def save(path, rgb):
    N = rgb.shape[0]
    im = bpy.data.images.new(Path(path).stem, N, N, alpha=True)
    im.colorspace_settings.name = 'Non-Color'
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((N, N, 1), dtype=np.float32)], axis=-1)
    im.pixels.foreach_set(rgba.astype(np.float32).reshape(-1))
    im.filepath_raw = str(path); im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


def convert(out, source_dirs, keys=None):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    report = {}
    selected = list(SETS.keys()) if keys is None else list(keys)
    for key in selected:
        folder, colour, normal, height, desaturate, levels, normal_gain = SETS[key]
        if isinstance(source_dirs, dict):
            root = Path(source_dirs[key]) if key in source_dirs else Path(source_dirs['root']) / folder
        else:
            root = Path(source_dirs) / folder
        c = load(root / colour, SIZE)[..., :3]
        if desaturate:
            grey = c.mean(axis=-1, keepdims=True)
            c = c * (1 - desaturate) + grey * desaturate
        if levels:
            lo, hi, gamma = levels
            c = np.clip((c - lo) / (hi - lo), 0, 1) ** gamma
        n = load(root / normal, SIZE)
        nx = np.clip((n[..., 0] - 0.5) * normal_gain + 0.5, 0, 1)
        ny = np.clip((n[..., 1] - 0.5) * normal_gain + 0.5, 0, 1)
        h = load(root / height, SIZE)[..., 0]
        h = (h - h.min()) / max(1e-6, h.max() - h.min())
        save(out / f'bark-{key}-colour.png', c)
        save(out / f'bark-{key}-normal.png', np.stack([nx, ny, h], axis=-1))
        report[key] = dict(source=str(root / colour), mean=[round(float(c[..., k].mean()), 4) for k in range(3)])
    return report


if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--') + 1:]
    keys = None
    if '--keys' in args:
        ki = args.index('--keys')
        keys = args[ki + 1].split(',')
        args = args[:ki] + args[ki + 2:]
    out = args[0]
    rest = args[1:]
    if len(rest) == 2 and keys is None and '=' not in rest[0]:
        # Backwards-compatible birch invocation: <out> <wood_0027 dir> <Bark004 dir>
        print(convert(out, {'björk': rest[0], 'björk-foot': rest[1]}, ['björk', 'björk-foot']))
    else:
        src = {}
        for item in rest:
            if '=' in item:
                k, v = item.split('=', 1); src[k] = v
            else:
                src['root'] = item
        print(convert(out, src, keys))
