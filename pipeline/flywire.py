"""FlyWire female adult fly brain, v783: neuron annotations only (no graph yet)."""
from __future__ import annotations

import pandas as pd

from .fetch import RAW
from .pack import OUT, encode, write_json, write_positions

DS = "fly-female"
ID_PREFIX = "720575940"


def build() -> None:
    cols = ["root_id", "pos_x", "pos_y", "pos_z", "super_class", "cell_class", "cell_type",
            "hemibrain_type", "top_nt", "side"]
    # root_id is larger than 2^53, so it must stay text all the way to the browser.
    a = pd.read_csv(RAW / "flywire/annotations.tsv", sep="\t", usecols=cols,
                    dtype={c: str for c in cols if not c.startswith("pos")})
    a = a.sort_values("root_id").reset_index(drop=True)
    if not a.root_id.str.startswith(ID_PREFIX).all():
        raise ValueError("unexpected FlyWire id")
    kind = a.super_class.str.replace("_", " ").str.capitalize()
    write_json(OUT / DS / "nodes.json", {
        "count": len(a), "neurons": len(a), "idPrefix": ID_PREFIX,
        "id": a.root_id.str[len(ID_PREFIX):].tolist(), "name": None,
        "type": encode(a.cell_type.fillna(a.hemibrain_type)), "group": encode(kind),
        "sub": encode(a.cell_class), "side": encode(a.side), "nt": encode(a.top_nt),
    })
    write_positions(OUT / DS / "positions.bin", a[["pos_x", "pos_y", "pos_z"]].to_numpy(float))
    write_json(OUT / DS / "meta.json", {"shard": 0, "stats": None})
    print(DS, len(a), "neurons")


if __name__ == "__main__":
    build()
