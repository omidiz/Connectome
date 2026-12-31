"""Compact file formats that the browser reads.

Graph shard (gzip): uint32 rows, uint32 offsets[rows + 1], uint32 targets[], uint32 weights[].
Row r of shard s is node s * SHARD + r. Targets are sorted by descending weight.
"""
from __future__ import annotations

import gzip
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "public" / "data"
SHARD = 512


def write_gz(path: Path, raw: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw, 9, mtime=0))


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False))


def write_graph(folder: Path, n: int, src, dst, w, shard: int = SHARD) -> int:
    """Write rows keyed by src. Returns the number of shards."""
    src, dst, w = (np.asarray(a, dtype=np.int64) for a in (src, dst, w))
    order = np.lexsort((dst, -w, src))
    src, dst, w = src[order], dst[order], w[order]
    offsets = np.searchsorted(src, np.arange(n + 1))
    shards = -(-n // shard)
    for s in range(shards):
        lo, hi = s * shard, min((s + 1) * shard, n)
        a, b = offsets[lo], offsets[hi]
        parts = [[hi - lo], offsets[lo : hi + 1] - a, dst[a:b], w[a:b]]
        write_gz(folder / f"{s}.bin", b"".join(np.asarray(p, dtype="<u4").tobytes() for p in parts))
    return shards


def read_graph(folder: Path, node: int, shard: int = SHARD) -> list[tuple[int, int]]:
    """Reference reader, used by the tests."""
    d = np.frombuffer(gzip.decompress((folder / f"{node // shard}.bin").read_bytes()), "<u4")
    rows, r = int(d[0]), node % shard
    off = d[1 : rows + 2]
    m = int(off[-1])
    tgt, w = d[rows + 2 : rows + 2 + m], d[rows + 2 + m :]
    return [(int(t), int(x)) for t, x in zip(tgt[off[r] : off[r + 1]], w[off[r] : off[r + 1]])]


def encode(values) -> dict:
    """Dictionary-encode a text column; code 0 always means 'not annotated'."""
    s = pd.Series(values, dtype="object")
    s = s.where(s.notna(), "").astype(str).str.strip()
    names = sorted(set(s) - {""})
    lookup = {"": 0} | {v: i + 1 for i, v in enumerate(names)}
    return {"names": ["", *names], "codes": s.map(lookup).tolist()}


def write_positions(path: Path, xyz: np.ndarray) -> None:
    """int32 x, y, z in viewer voxels; a missing position is -2^31."""
    a = np.where(np.isnan(xyz), -(2**31), np.round(np.nan_to_num(xyz))).astype("<i4")
    write_gz(path, a.tobytes())
