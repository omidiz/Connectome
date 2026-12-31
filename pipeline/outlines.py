"""Light brain outlines for the fly views.

The published outline meshes add up to about 90 MB, too much for a background
shape on an ordinary connection. They are simplified here and served by the site.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import fast_simplification
import numpy as np

from .fetch import RAW
from .pack import OUT, write_json

FACES = 24_000  # per part
OUTLINES = {  # parts, and the voxel size of the dataset's viewer coordinates
    "fly-male": (["brain", "optic-left", "optic-right", "nerve-cord"], [8, 8, 8]),
    "fly-female": (["brain"], [4, 4, 40]),
}


def simplify(raw: bytes) -> bytes:
    """Legacy precomputed mesh in, same format out: uint32 n, float32 xyz[n], uint32 faces."""
    n = int(np.frombuffer(raw[:4], "<u4")[0])
    v = np.frombuffer(raw[4 : 4 + 12 * n], "<f4").reshape(-1, 3)
    f = np.frombuffer(raw[4 + 12 * n :], "<u4").reshape(-1, 3)
    v, inverse = np.unique(v, axis=0, return_inverse=True)  # blocks repeat vertices at their seams
    f = inverse.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    if len(f) > FACES:
        # The simplifier's error limits assume coordinates near 1, not nanometres.
        center, size = v.mean(0), np.ptp(v)
        v, f = fast_simplification.simplify(((v - center) / size).astype(np.float32), f.astype(np.int32), target_count=FACES)
        v = v * size + center
        if len(f) > 1.1 * FACES:
            raise RuntimeError(f"outline still has {len(f)} faces")
    return np.array([len(v)], "<u4").tobytes() + v.astype("<f4").tobytes() + f.astype("<u4").tobytes()


def build() -> None:
    for ds, (parts, voxel) in OUTLINES.items():
        folder = OUT / ds / "outline"
        # Described as a volume without images: a bare mesh folder would make the viewer
        # count in nanometres and misplace every saved camera position.
        write_json(folder / "info", {
            "@type": "neuroglancer_multiscale_volume", "type": "segmentation", "data_type": "uint32",
            "num_channels": 1, "mesh": "mesh",
            "scales": [{"key": "none", "encoding": "raw", "resolution": voxel, "size": [1, 1, 1], "chunk_sizes": [[1, 1, 1]]}],
        })
        write_json(folder / "mesh" / "info", {"@type": "neuroglancer_legacy_mesh"})
        with ThreadPoolExecutor() as pool:
            meshes = list(pool.map(lambda p: simplify((RAW / ds / f"{p}.ngmesh").read_bytes()), parts))
        for k, (part, mesh) in enumerate(zip(parts, meshes), 1):
            write_json(folder / "mesh" / f"{k}:0", {"fragments": [part]})
            (folder / "mesh" / part).write_bytes(mesh)
        print(ds, "outline", round(sum(map(len, meshes)) / 1e6, 2), "MB")


if __name__ == "__main__":
    build()
