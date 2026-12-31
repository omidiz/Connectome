"""Checks on the built files against the publications and the raw downloads."""
import json

import numpy as np
import pyarrow.compute as pc
import pyarrow.feather as pf
import pytest

from pipeline.fetch import RAW, SETTINGS
from pipeline.pack import OUT, read_graph

pytestmark = pytest.mark.skipif(not (OUT / "fly-male/meta.json").exists(), reason="run pipeline.build first")


def load(ds, name="nodes"):
    return json.loads((OUT / ds / f"{name}.json").read_text())


# Cook et al. 2019 counts. The matrices used here are the July 2020 correction,
# which shifted each total by a few connections.
@pytest.mark.parametrize("ds,neurons,chemical,gap", [
    ("worm-hermaphrodite", 302, 4887, 1447),
    ("worm-male", 385, 5315, 1755),
])
def test_worm_totals_match_the_paper(ds, neurons, chemical, gap):
    stats = load(ds, "meta")["stats"]
    assert load(ds)["neurons"] == neurons
    assert abs(stats["allChemical"] - chemical) <= 10
    assert abs(stats["allGap"] - gap) <= 5


def test_worm_backward_circuit():
    """AVA drives the A-type motor neurons, chemically and through gap junctions."""
    nodes = load("worm-hermaphrodite")
    name, types = nodes["name"], [nodes["type"]["names"][c] for c in nodes["type"]["codes"]]
    for ava in ("AVAL", "AVAR"):
        i = name.index(ava)
        assert types[i] == "AVA"
        for channel in ("out", "gap"):
            hit = {types[t] for t, _ in read_graph(OUT / "worm-hermaphrodite" / channel, i)}
            assert {"VA", "DA"} <= hit, channel


def test_worm_classes_and_kinds():
    n = load("worm-hermaphrodite")
    get = lambda k, x: n[k]["names"][n[k]["codes"][n["name"].index(x)]]
    assert [get("type", x) for x in ("AVL", "RMDDL", "IL2DL", "VA01", "DVA", "I1L")] == \
        ["AVL", "RMD", "IL2", "VA", "DVA", "I1"]
    assert get("group", "ASJL") == "Sensory neuron"
    assert get("side", "AVAL") == "left" and get("side", "AVL") == ""


def test_worm_skeletons_cover_every_neuron_and_sit_in_the_body():
    n = load("worm-hermaphrodite")
    for i in range(n["neurons"]):
        raw = (OUT / "worm-hermaphrodite/skeletons" / str(i + 1)).read_bytes()
        nv, ne = np.frombuffer(raw[:8], "<u4")
        assert len(raw) == 8 + nv * 12 + ne * 8 + nv * 4
        v = np.frombuffer(raw[8 : 8 + nv * 12], "<f4")
        e = np.frombuffer(raw[8 + nv * 12 : 8 + nv * 12 + ne * 8], "<u4")
        assert np.abs(v).max() < 700_000 and e.max(initial=0) < nv


@pytest.mark.parametrize("ds", ["worm-hermaphrodite", "worm-male", "fly-male"])
def test_incoming_is_the_mirror_of_outgoing(ds):
    n = load(ds)["count"]
    for i in np.random.default_rng(0).integers(0, n, 15):
        for t, w in read_graph(OUT / ds / "out", int(i))[:20]:
            assert (int(i), w) in read_graph(OUT / ds / "in", t)


def test_fly_partners_match_the_release_table():
    ids = np.array(load("fly-male")["id"])
    table = pf.read_table(RAW / "malecns/weights.feather", columns=["body_pre", "body_post", "weight"], memory_map=True)
    known = set(ids.tolist())
    for i in [int(np.searchsorted(ids, 10001)), *map(int, np.random.default_rng(3).integers(0, len(ids), 5))]:
        t = table.filter(pc.equal(table["body_pre"], int(ids[i]))).to_pydict()
        want = {b: w for b, w in zip(t["body_post"], t["weight"])
                if w >= SETTINGS["malecns_min_synapses"] and b in known}
        assert {int(ids[j]): w for j, w in read_graph(OUT / "fly-male/out", i)} == want


def test_flywire_ids_are_exact_and_unique():
    n = load("fly-female")
    ids = [n["idPrefix"] + x for x in n["id"]]
    assert len(set(ids)) == n["count"] == 139248
    assert all(len(x) == 18 for x in ids)


def test_columns_have_one_value_per_neuron():
    for ds in ("worm-hermaphrodite", "worm-male", "fly-male", "fly-female"):
        n = load(ds)
        for k, v in n.items():
            if isinstance(v, dict):
                assert len(v["codes"]) == n["count"] and max(v["codes"]) < len(v["names"]), (ds, k)


@pytest.mark.parametrize("ds,parts", [("fly-male", 4), ("fly-female", 1)])
def test_outlines_are_light_and_keep_their_extent(ds, parts):
    for k in range(1, parts + 1):
        name = json.loads((OUT / ds / "outline/mesh" / f"{k}:0").read_text())["fragments"][0]
        read = lambda raw: (np.frombuffer(raw[4 : 4 + 12 * int.from_bytes(raw[:4], "little")], "<f4").reshape(-1, 3),
                            np.frombuffer(raw[4 + 12 * int.from_bytes(raw[:4], "little") :], "<u4"))
        v, f = read((OUT / ds / "outline/mesh" / name).read_bytes())
        original, _ = read((RAW / ds / f"{name}.ngmesh").read_bytes())
        assert len(np.unique(f)) == len(v)  # every vertex is used, no index is out of range
        assert f.max() < len(v) and len(f) // 3 < 27_000
        size = np.ptp(original, axis=0)
        assert (np.abs(v.min(0) - original.min(0)) < 0.03 * size).all()
        assert (np.abs(v.max(0) - original.max(0)) < 0.03 * size).all()
