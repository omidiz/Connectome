"""Refresh the example cells for the mouse and human samples (run by hand, output is committed).

Mouse: scenes that the MICrONS team published for its gallery.
Human: for each label in the H01 table, the cells with the most detected input synapses.
"""
from __future__ import annotations

import gzip
import json
import urllib.request
from pathlib import Path

LIB = Path(__file__).resolve().parent.parent / "web/src/lib"
MOUSE = {
    "basket_cells": "Basket cells", "martinotti_cells": "Martinotti cells",
    "chandelier_cells": "Chandelier cell", "bipolar_cells": "Bipolar cells",
    "layer4_cells": "Layer 4 cells", "layer5_np": "Layer 5 near-projecting cell",
    "astrocytes": "Astrocytes",
}
HUMAN = [
    ("Pyramidal cells of layer 3", {"L3", "pyramidal"}),
    ("Pyramidal cells of layer 2", {"L2", "pyramidal"}),
    ("Pyramidal cells of layer 5", {"L5", "pyramidal"}),
    ("Interneurons", {"interneuron"}),
    ("Spiny stellate cells", {"spiny-stellate"}),
]
PER_VIEW = 12


def get(url: str):
    with urllib.request.urlopen(url, timeout=60) as r:
        raw = r.read()
    return json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)


def frame_cells(base: str, voxel: list[float], ids: list[str]) -> dict:
    """Camera that fits the cells, from their skeletons (vertices are in nanometres)."""
    import numpy as np
    import tensorstore as ts  # only needed here: pip install tensorstore

    info = get(f"https://storage.googleapis.com/{base}/info")
    kv = ts.KvStore.open({
        "driver": "neuroglancer_uint64_sharded", "metadata": info["sharding"], "base": f"gs://{base}/",
    }).result()
    pts = []
    for i in ids:
        raw = kv.read(int(i).to_bytes(8, "big")).result().value
        if raw:
            n = int.from_bytes(raw[:4], "little")
            pts.append(np.frombuffer(raw[8 : 8 + 12 * n], "<f4").reshape(-1, 3))
    lo, hi = np.percentile(np.concatenate(pts), [1, 99], axis=0)
    span = max(hi[1] - lo[1], (hi[0] - lo[0]) * 0.8)
    return {"position": [round(float(c)) for c in (lo + hi) / 2 / voxel], "scale": round(float(1.25 * span / voxel[0]))}


def mouse() -> list[dict]:
    out = []
    for key, title in MOUSE.items():
        d = get(f"https://storage.googleapis.com/microns-static-links/mm3/{key}.json")
        segs = [
            s for layer in d["layers"]
            if layer["type"] == "segmentation" and "seg_m1300" in str(layer["source"])
            for s in layer.get("segments", []) if not s.startswith("!")
        ]
        out.append({
            "title": title, "segments": segs[:PER_VIEW], "total": len(segs),
            "position": [round(x) for x in d["position"]], "scale": round(d.get("projectionScale", 250000)),
            "orientation": [round(x, 4) for x in d.get("projectionOrientation", [0, 0, 0, 1])],
        })
    return out


def human() -> list[dict]:
    d = get("https://storage.googleapis.com/h01-release/data/20210601/c3/segment_properties/info")["inline"]
    props = {p["id"]: p for p in d["properties"]}
    names = props["tags"]["tags"]
    tags = [{names[t] for t in row} for row in props["tags"]["values"]]
    inputs = props["NSI"]["values"]
    out = []
    for title, want in HUMAN:
        hits = sorted((i for i, t in enumerate(tags) if want <= t), key=lambda i: -inputs[i])
        ids = [d["ids"][i] for i in hits[:PER_VIEW]]
        camera = frame_cells("h01-release/data/20210601/c3/skeletons", [8, 8, 33], ids)
        out.append({"title": title, "segments": ids, "total": len(hits), **camera})
    return out


if __name__ == "__main__":
    for name, rows in (("mouse", mouse()), ("human", human())):
        (LIB / f"{name}-presets.json").write_text(json.dumps(rows, indent=1) + "\n")
        print(name, [(r["title"], len(r["segments"]), r["total"]) for r in rows])
