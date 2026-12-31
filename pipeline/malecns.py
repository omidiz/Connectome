"""Adult male Drosophila central nervous system, v1.0.1 (Berg et al.)."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pyarrow.compute as pc
import pyarrow.feather as pf

from .fetch import RAW, SETTINGS
from .metrics import summarise
from .pack import OUT, SHARD, encode, write_graph, write_json, write_positions

DS = "fly-male"
SIDES = {"L": "left", "R": "right", "M": "midline"}
SUPERCLASS = {
    "ol_intrinsic": "Optic lobe intrinsic", "cb_intrinsic": "Central brain intrinsic",
    "vnc_intrinsic": "Nerve cord intrinsic", "visual_projection": "Visual projection",
    "visual_centrifugal": "Visual centrifugal", "vnc_sensory": "Nerve cord sensory",
    "ol_sensory": "Optic lobe sensory", "cb_sensory": "Central brain sensory",
    "ascending_neuron": "Ascending", "descending_neuron": "Descending",
    "vnc_motor": "Nerve cord motor", "cb_motor": "Central brain motor",
    "sensory_ascending": "Sensory ascending", "sensory_descending": "Sensory descending",
    "vnc_efferent": "Nerve cord efferent", "cb_efferent": "Central brain efferent",
    "efferent_ascending": "Efferent ascending", "efferent_descending": "Efferent descending",
    "vnc_endocrine": "Nerve cord endocrine", "cb_endocrine": "Central brain endocrine",
    "ENS": "Enteric nervous system", "vnc": "Nerve cord neuron",
}


def load_neurons() -> pd.DataFrame:
    """Every body that the release assigns to a neuron superclass."""
    cols = ["bodyId", "instance", "type", "superclass", "class", "somaSide", "rootSide", "somaLocation"]
    a = pd.read_feather(RAW / "malecns/annotations.feather", columns=cols)
    for c in ("type", "superclass", "class", "somaSide", "rootSide", "instance"):
        a[c] = a[c].astype(object).where(a[c].notna(), None)
    a = a[a.superclass.notna()].sort_values("bodyId").reset_index(drop=True)
    # "_tbc" marks assignments the authors call provisional; keep that visible.
    a["group"] = [
        SUPERCLASS.get(s.removesuffix("_tbc"), s) + (" (provisional)" if s.endswith("_tbc") else "")
        for s in a.superclass
    ]
    nt = pd.read_feather(RAW / "malecns/nt.feather", columns=["body", "consensus_nt"])
    a["nt"] = a.bodyId.map(dict(zip(nt.body, nt.consensus_nt.astype(object)))).replace("unclear", None)
    return a


def load_edges(ids: np.ndarray):
    t = pf.read_table(RAW / "malecns/weights.feather", columns=["body_pre", "body_post", "weight"])
    t = t.filter(pc.greater(t["weight"], 0))
    pre, post, w = (t[c].to_numpy() for c in ("body_pre", "body_post", "weight"))
    i, j = np.searchsorted(ids, pre), np.searchsorted(ids, post)
    last = len(ids) - 1
    ok = (ids[np.minimum(i, last)] == pre) & (ids[np.minimum(j, last)] == post)
    return i[ok], j[ok], w[ok]


def build_types(a: pd.DataFrame, s, t, w) -> None:
    """Cell-type graph from all synapses, kept where a type supplies enough input."""
    enc = encode(a.type)
    code = np.array(enc["codes"])
    n = len(enc["names"])
    key = code[s].astype(np.int64) * n + code[t]
    uniq, inv = np.unique(key, return_inverse=True)
    total = np.bincount(inv, weights=w).astype(np.int64)
    ts, tt = uniq // n, uniq % n
    # The denominator includes input from neurons that have no type.
    received = np.bincount(code[t], weights=w, minlength=n)
    keep = (ts > 0) & (tt > 0) & (total >= SETTINGS["malecns_type_min_input_fraction"] * received[tt])
    ts, tt, total = ts[keep], tt[keep], total[keep]
    write_graph(OUT / DS / "types", n, ts, tt, total, shard=n)
    size = np.bincount(code, minlength=n)
    write_json(OUT / DS / "types.json", {
        "count": n, "size": size.tolist(), "received": received.astype(int).tolist(),
        "minFraction": SETTINGS["malecns_type_min_input_fraction"],
    })
    print(DS, n - 1, "types", len(ts), "type connections")


def build() -> None:
    a = load_neurons()
    ids = a.bodyId.to_numpy()
    n = len(a)
    s, t, w = load_edges(ids)
    folder = OUT / DS
    build_types(a, s, t, w)
    cut = SETTINGS["malecns_min_synapses"]
    share = float(w[w >= cut].sum() / w.sum())
    keep = w >= cut
    s, t, w = s[keep], t[keep], w[keep]
    write_graph(folder / "out", n, s, t, w)
    write_graph(folder / "in", n, t, s, w)
    side = a.somaSide.where(a.somaSide.notna(), a.rootSide).map(SIDES)
    write_json(folder / "nodes.json", {
        "count": n, "neurons": n, "id": ids.tolist(),
        "name": [x or "" for x in a.instance],
        "type": encode(a.type), "group": encode(a.group), "sub": encode(a["class"]),
        "side": encode(side), "nt": encode(a.nt),
    })
    pos = np.full((n, 3), np.nan)
    has = a.somaLocation.notna().to_numpy()
    pos[has] = np.stack(a.somaLocation[has].to_list())
    write_positions(folder / "positions.bin", pos)
    print(DS, n, "neurons", len(s), f"connections >= {cut} synapses, {share:.1%} of synapses")
    stats = summarise(n, s, t, nulls=3)
    stats |= {"minSynapses": cut, "synapseShare": share}
    write_json(folder / "meta.json", {"shard": SHARD, "stats": stats})


if __name__ == "__main__":
    build()
