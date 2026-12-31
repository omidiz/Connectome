"""C. elegans, both sexes: Cook et al. 2019 matrices plus OpenWorm neuron shapes."""
from __future__ import annotations

import re
import tarfile
import xml.etree.ElementTree as ET

import numpy as np
import openpyxl

from .fetch import RAW
from .metrics import summarise
from .pack import OUT, SHARD, encode, write_graph, write_json, write_positions

SEXES = {"worm-hermaphrodite": "hermaphrodite", "worm-male": "male"}
NM = 1000  # micrometres in the morphology files to nanometres


def load_matrix(ws) -> tuple[list[str], list[str], dict[tuple[str, str], int]]:
    rows = list(ws.iter_rows(values_only=True))
    cols = [(j, str(x).strip()) for j, x in enumerate(rows[2]) if j > 2 and x not in (None, "")]
    names, edges = [], {}
    for r in rows[3:]:
        if len(r) < 3 or r[2] in (None, ""):
            continue
        pre = str(r[2]).strip()
        names.append(pre)
        for j, post in cols:
            if j < len(r) and r[j] not in (None, "", 0):
                edges[pre, post] = int(round(r[j]))
    return names, [c for _, c in cols], edges


def load_cells() -> dict[str, dict[str, tuple[str, str]]]:
    """name -> (kind, detail) per sheet of the published cell list."""
    wb = openpyxl.load_workbook(RAW / "worm/cells.xlsx", read_only=True, data_only=True)
    cells = {}
    for ws in wb:
        if ws.title.startswith("TITLE"):
            continue
        cells[ws.title] = {
            str(r[0]).strip(): (str(r[1] or ""), str((r[2] if len(r) > 2 else "") or ""))
            for r in ws.iter_rows(values_only=True)
            if r[0] and r[0] != "name"
        }
    return cells


def kind_of(name: str, raw: str) -> str:
    raw = raw.lower()
    if name.startswith("CAN"):
        return "Other neuron"
    if "sensory" in raw:
        return "Sensory neuron"
    if "motor" in raw:
        return "Motor neuron"
    if "interneuron" in raw:
        return "Interneuron"
    if "muscle" in raw or re.match(r"(pm|vm|um|mu_)\d?", name):
        return "Muscle"
    return "Other cell"


def class_names() -> list[str]:
    wb = openpyxl.load_workbook(RAW / "worm/classes.xlsx", read_only=True, data_only=True)
    rows = list(next(iter(wb)).iter_rows(values_only=True))
    found = {str(r[i]).strip() for r in rows for i in (1, 2, 3) if len(r) > i and r[i]}
    return sorted((c for c in found if re.fullmatch(r"[A-Z0-9]{2,4}", c) and c != "MALE"), key=len, reverse=True)


def class_of(name: str, everyone: set[str], classes: list[str]) -> str:
    for c in classes:
        if name == c or re.fullmatch(re.escape(c) + r"(D|V)?(L|R)?|" + re.escape(c) + r"\d+", name):
            return c
    if m := re.fullmatch(r"([A-Z]+)\d\d", name):
        return m[1]
    if name[-1] in "LR" and name[:-1] + ("R" if name[-1] == "L" else "L") in everyone:
        return name[:-1]
    return name


def side_of(name: str, cls: str) -> str:
    rest = name[len(cls):]
    return {"L": "left", "R": "right"}.get(rest[-1:], "") if name.startswith(cls) else ""


def load_sex(sex: str):
    wb = openpyxl.load_workbook(RAW / "worm/adjacency.xlsx", read_only=True, data_only=True)
    pre, post, chem = load_matrix(wb[f"{sex} chemical"])
    g_rows, g_cols, gap = load_matrix(wb[f"{sex} gap jn symmetric"])
    lists = load_cells()
    specific = lists["male-specific"] if sex == "male" else lists["hermaphrodite specific"]
    known = lists["pharynx"] | lists["sex-shared"] | specific
    neurons = [n for n, (raw, _) in known.items() if "neuron" in raw.lower() or raw == "sensory"]
    if len(neurons) != (302 if sex == "hermaphrodite" else 385):
        raise ValueError(f"{sex}: {len(neurons)} neurons")
    others = sorted((set(pre) | set(post) | set(g_rows) | set(g_cols)) - set(neurons))
    return neurons, others, chem, gap, known


def read_morphologies() -> dict[str, tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """name -> (vertices in nm, edges, radii in nm). Soma is vertex 0."""
    result = {}
    ns = {"n": "http://www.neuroml.org/schema/neuroml2"}
    with tarfile.open(RAW / "worm/c302.tar.gz") as tar:
        for member in tar:
            m = re.search(r"/c302/NeuroML2/([A-Z0-9]+)\.cell\.nml$", member.name)
            if not m or m[1] == "MDL08":  # a muscle
                continue
            name = re.sub(r"^((?:AS|DA|DB|DD|VA|VB|VC|VD))(\d)$", r"\g<1>0\2", m[1])
            root = ET.parse(tar.extractfile(member)).getroot()
            verts, radii, edges, tip = [], [], [], {}
            for seg in root.iterfind(".//n:segment", ns):
                parent, prox, dist = (seg.find(f"n:{t}", ns) for t in ("parent", "proximal", "distal"))

                def add(p) -> int:
                    verts.append([float(p.get(c)) * NM for c in "xyz"])
                    radii.append(float(p.get("diameter")) / 2 * NM)
                    return len(verts) - 1

                start = tip[parent.get("segment")] if parent is not None else None
                if prox is not None:
                    p = add(prox)
                    if start is not None:
                        edges.append((start, p))
                    start = p
                end = add(dist)
                if start is not None:
                    edges.append((start, end))
                tip[seg.get("id")] = end
            result[name] = (np.array(verts), np.array(edges), np.array(radii))
    return result


def write_skeletons(folder, morph, index: dict[str, int], labels: list[str]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    write_json(folder / "info", {
        "@type": "neuroglancer_skeletons",
        "transform": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
        "vertex_attributes": [{"id": "radius", "data_type": "float32", "num_components": 1}],
        "segment_properties": "props",
    })
    have = [n for n in index if n in morph]
    for name in have:
        v, e, r = morph[name]
        (folder / str(index[name] + 1)).write_bytes(
            np.array([len(v), len(e)], "<u4").tobytes()
            + v.astype("<f4").tobytes() + e.astype("<u4").tobytes() + r.astype("<f4").tobytes()
        )
    write_json(folder / "props" / "info", {
        "@type": "neuroglancer_segment_properties",
        "inline": {
            "ids": [str(index[n] + 1) for n in have],
            "properties": [
                {"id": "label", "type": "label", "values": have},
                {"id": "kind", "type": "description", "values": [labels[index[n]] for n in have]},
            ],
        },
    })


def write_drawing(path, morph, names: list[str], kinds: list[str]) -> None:
    """Side view of every neuron for the home page: line segments in 0.1 um."""
    lines = []
    for n in names:
        v, e, _ = morph[n]
        flat = np.round(v[:, [1, 2]] / 100).astype(int)
        lines.append(np.hstack([flat[e[:, 0]], flat[e[:, 1]]]).ravel().tolist() if len(e) else [])
    write_json(path, {"name": names, "kind": kinds, "lines": lines})


def build() -> None:
    classes = class_names()
    morph = read_morphologies()
    for ds, sex in SEXES.items():
        neurons, others, chem, gap, known = load_sex(sex)
        names = neurons + others
        index = {n: i for i, n in enumerate(names)}
        everyone = set(names)
        kinds = [kind_of(n, known.get(n, ("", ""))[0]) for n in names]
        types = [class_of(n, everyone, classes) if i < len(neurons) else "" for i, n in enumerate(names)]
        folder = OUT / ds
        s, t, w = (np.array(x) for x in zip(*((index[a], index[b], x) for (a, b), x in chem.items())))
        gs, gt, gw = (np.array(x) for x in zip(*((index[a], index[b], x) for (a, b), x in gap.items())))
        write_graph(folder / "out", len(names), s, t, w)
        write_graph(folder / "in", len(names), t, s, w)
        write_graph(folder / "gap", len(names), gs, gt, gw)
        write_json(folder / "nodes.json", {
            "count": len(names), "neurons": len(neurons),
            "id": [i + 1 for i in range(len(names))], "name": names,
            "type": encode(types), "group": encode(kinds),
            "side": encode([side_of(n, c) if c else "" for n, c in zip(names, types)]),
        })
        nn = len(neurons)
        keep = (s < nn) & (t < nn)
        stats = summarise(nn, s[keep], t[keep], nulls=100)
        gap_pairs = {tuple(sorted(p)) for p in gap}
        stats |= {"allChemical": len(chem), "allGap": len(gap_pairs), "cells": len(names)}
        if sex == "hermaphrodite":
            write_skeletons(folder / "skeletons", morph, {n: index[n] for n in neurons}, kinds)
            write_drawing(folder / "drawing.json", morph, neurons, kinds[: len(neurons)])
            pos = np.full((len(names), 3), np.nan)
            for n in neurons:
                if n in morph:
                    pos[index[n]] = morph[n][0][0]
            write_positions(folder / "positions.bin", pos)
        write_json(folder / "meta.json", {"shard": SHARD, "stats": stats})
        print(ds, len(neurons), "neurons", len(chem), "chemical", len(gap_pairs), "gap")


if __name__ == "__main__":
    build()
