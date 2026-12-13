"""Recreate the reviewed compiler input for Tjusta's hole 12 development trial."""

import csv
import hashlib
import json
import math
import sys
from pathlib import Path


def main(candidates, output, include_interior=False):
    review = Path(__file__).with_name("woods-rule-development.json")
    trial = json.loads(review.read_text(encoding="utf-8"))["golferViewDevelopment"]["plantingCrownSpread"]
    outline = review.with_name(trial["source"]).read_text(encoding="utf-8")
    if hashlib.sha256(outline.encode("utf-8")).hexdigest() != trial["sourceSha256"]:
        raise ValueError("The photographed outline differs from the one used for this trial")
    trees = [trial["southernCrown"]]
    if include_interior:
        trees.append(trial["interiorCrown"])
    with candidates.open(encoding="utf-8", newline="") as src:
        reader = csv.DictReader(src)
        rows = list(reader)
        columns = reader.fieldnames

    for tree in trees:
        matches = [row for row in rows if row["id"] == tree["id"]]
        if len(matches) != 1:
            raise ValueError(f"Expected one candidate for {tree['id']}, found {len(matches)}")
        row = matches[0]
        measured = [float(row[key]) for key in ("easting", "northing", "objectHeightMetres", "radiusMetres")]
        expected = [*tree["centreEN"], tree["heightMetres"], tree["laserRadiusMetres"]]
        if row["decision"] != "add" or measured != expected:
            raise ValueError(f"Laser candidate differs from reviewed tree {tree['id']}: {measured}")
        radius = round(math.sqrt(tree["allocatedOutlineM2"] / math.pi), 2)
        if radius != tree["drawRadiusMetres"]:
            raise ValueError("The allocated area and reviewed draw radius disagree")
        row["radiusMetres"] = str(radius)
    with output.open("x", encoding="utf-8", newline="") as dst:
        writer = csv.DictWriter(dst, fieldnames=columns, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4) or (len(sys.argv) == 4 and sys.argv[3] != "--include-interior"):
        sys.exit("Usage: python replay-planting-spread.py candidates.csv new-planting-draw.csv [--include-interior]")
    main(Path(sys.argv[1]), Path(sys.argv[2]), len(sys.argv) == 4)
