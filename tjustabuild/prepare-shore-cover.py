"""Prepare scoped, broad shore-cover classes from pinned Naturvårdsverket NMD2023 v2.1 maps."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import urllib.parse
import urllib.request
import zlib

import numpy as np
from PIL import Image
from scipy.ndimage import convolve
from shapely import contains_xy
from shapely.geometry import Polygon

BUILD = Path(__file__).resolve().parent
SERVER = "https://geodata.naturvardsverket.se/inspire/lc-nmd/wms"
LAYER = "LC.LandCoverRaster.Bas.2023.v2.x"
DOCUMENT = "https://geodata.naturvardsverket.se/nedladdning/marktacke/NMD2023/Basskikt_v2_x/NMD2023_Produktbeskrivning_Basskikt_NMD2023_v2_x.pdf"
SHEETS = {
    "Fysingen": ([664130, 6603390, 666420, 6608860], "774b63df64b53db3634cddd3b19e1e88f285722f23f37780ecceab2a7f0c7d09"),
    "Halmsjön": ([666540, 6615980, 667770, 6617350], "632ce863b922c7630b3b1def6e0b544254c377bb5fd70f90ec5a0b95bd8c3809")
}
# Appendix 5. Only broad cover is used. Even the forest classes require just 10% canopy.
# A forest stand here is never an observation of an individual stem, species or density.
PALETTE = {
    2: [(255,255,190), (255,235,174), (255,210,126), (255,190,126)],
    3: [(109,139,5),(44,95,0),(78,111,0),(56,168,0),(75,230,0),(170,255,0),(150,230,0),
        (88,139,84),(47,94,80),(34,115,90),(67,135,111),(136,205,155),(164,245,120),(171,205,120)],
    4: [(224,224,224)],
    6: [(88,19,19), (226,69,73), (22,22,22)]
}


def prepare(body, frame, cache, fetch):
    bbox, expected = SHEETS[body["name"]]
    west, south, east, north = bbox
    width, height = (east-west)//10, (north-south)//10
    q = dict(SERVICE="WMS", VERSION="1.1.1", REQUEST="GetMap", LAYERS=LAYER, STYLES="",
             SRS="EPSG:3006", BBOX=",".join(map(str, bbox)), WIDTH=width, HEIGHT=height, FORMAT="image/png")
    url = SERVER + "?" + urllib.parse.urlencode(q)
    file = cache / f"shoreNmd-{body['name']}.png"
    if fetch and not file.exists():
        cache.mkdir(parents=True, exist_ok=True)
        file.write_bytes(urllib.request.urlopen(url, timeout=60).read())
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"{body['name']}: NMD map SHA-256 differs; review the new source first")
    rgb = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.int16)
    if rgb.shape[:2] != (height, width):
        raise ValueError(f"{body['name']}: dimensions differ from requested extent")
    classes = np.zeros(rgb.shape[:2], dtype=np.uint8)
    for group, colours in PALETTE.items():
        for colour in colours:
            # WMS colour mapping differs by up to three channel values from the printed legend.
            classes[np.max(np.abs(rgb-colour), axis=2) <= 3] = group
    x0 = west-frame["easting"]
    z0 = frame["northing"]-north
    x, z = np.meshgrid(x0+10*(np.arange(width)+.5), z0+10*(np.arange(height)+.5))
    poly = Polygon(body["ring"])
    band = contains_xy(poly.buffer(250), x, z) & ~contains_xy(poly.buffer(20), x, z)
    confirmed = np.zeros_like(classes)
    for group in PALETTE:
        mask = classes == group
        agreement = convolve(mask.astype(np.uint8), np.ones((3, 3), dtype=np.uint8), mode="constant")
        confirmed[band & mask & (agreement >= 7)] = group
    return dict(name=body["name"], url=url, sha256=expected, bbox=bbox, crs="EPSG:3006",
                x0=x0, z0=z0, nx=width, nz=height, cell=10, enc="zlib+b64",
                b64=base64.b64encode(zlib.compress(confirmed.tobytes(), 9)).decode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=BUILD/"cache/hydro-20261206")
    parser.add_argument("--fetch-missing", action="store_true")
    parser.add_argument("--out", type=Path, default=BUILD/"mapping/vista-landcover.json")
    args = parser.parse_args()
    frame = json.loads((BUILD/"mapping/course-input.json").read_bytes())["frame"]
    lakes = json.loads((BUILD/"surroundings.json").read_bytes())["water"]
    record = dict(version=1, halfMetres=8320, provider="Naturvårdsverket NMD2023 v2.1",
                  descriptionUrl=DOCUMENT, surveyBandMetres=[20,250], minimumAgreeingNeighbours=7,
                  sheets=[prepare(water, frame, args.cache, args.fetch_missing) for water in lakes])
    args.out.write_bytes((json.dumps(record, ensure_ascii=False, separators=(",", ":"))+"\n").encode())
    print(f"{args.out}: {len(record['sheets'])} source sheets")


if __name__ == "__main__":
    main()
