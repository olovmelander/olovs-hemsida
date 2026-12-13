import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file
from torchvision.models import resnet50
from torchvision.models.detection.backbone_utils import _resnet_fpn_extractor
from torchvision.models.detection.retinanet import RetinaNet
from torchvision.ops.feature_pyramid_network import LastLevelP6P7
from torchvision.ops.misc import FrozenBatchNorm2d

parser = argparse.ArgumentParser(
    description="Screen dated Tjusta calibration images using the pinned CPU crown model"
)
parser.add_argument("--weights", type=Path, required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parents[3]
cache = root / "tjustabuild/cache/trees-2026-12-06/low-tree-study"
mod = importlib.util.spec_from_file_location(
    "offline_crowns", root / "tools/tree-pipeline/photo/crowns.py"
)
det = importlib.util.module_from_spec(mod)
mod.loader.exec_module(det)

torch.set_num_threads(2)
torch.set_num_interop_threads(1)
if torch.version.cuda is not None:
    raise RuntimeError(
        "Install the CPU-only torch and torchvision wheels for this replay."
    )
# DeepForest 2.1 RetinaNetHub instantiates torchvision's first-generation
# COCO-style backbone, followed by its one-label RetinaNet head. Construct
# the identical architecture without the unused ImageNet bootstrap download.
weights = args.weights
if (
    hashlib.sha256(weights.read_bytes()).hexdigest()
    != "d37a7af0b5ba2754282a80d41b4c7b66e8c7149234df5bf3f41bdaf57d329fc8"
):
    raise ValueError("The weights do not match the pinned DeepForest release.")
back = _resnet_fpn_extractor(
    resnet50(weights=None, norm_layer=FrozenBatchNorm2d),
    3,
    returned_layers=[2, 3, 4],
    extra_blocks=LastLevelP6P7(256, 256),
)
net = RetinaNet(
    back, num_classes=1, score_thresh=0.05, nms_thresh=0.2, detections_per_img=300
)
net.load_state_dict(
    {k.removeprefix("model."): v for k, v in load_file(weights).items()}, strict=True
)
net.eval()
rows = {}
for meta in json.loads((cache / "native-windows.json").read_text()):
    b = (cache / (meta["id"] + ".rgb")).read_bytes()
    if hashlib.sha256(b).hexdigest() != meta["sha256"]:
        raise ValueError("Native pixels changed for " + meta["id"])
    a = np.frombuffer(b, dtype=np.uint8).reshape(meta["height"], meta["width"], 3)
    rows[meta["id"]] = det.detect_region(
        net, meta, a, meta["bbox"], 40, 0.25, "cpu", batch=2
    )
    print(meta["id"], len(rows[meta["id"]]), flush=True)
(cache / "cpu-pretrained-crowns.json").write_text(json.dumps(rows))
