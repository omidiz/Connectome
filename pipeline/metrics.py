"""Network statistics that can be compared across datasets of different size.

All statistics use the directed, unweighted graph without self-connections.
Motifs and clustering are compared with random graphs in which every neuron keeps
its number of one-way inputs, one-way outputs and mutual partners (Milo et al.
2002). Without the last condition, a graph with many mutual pairs seems to lack
one-way motifs. Reciprocity itself is compared with a graph that keeps only the
number of inputs and outputs.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import numpy as np
from numba import get_num_threads, get_thread_id, njit, prange
from scipy import sparse

MOTIFS = ["030T", "030C", "120D", "120U", "120C", "210", "300"]


def adjacency(n: int, src, dst) -> sparse.csr_matrix:
    src, dst = np.asarray(src), np.asarray(dst)
    keep = src != dst
    a = sparse.csr_matrix((np.ones(keep.sum(), np.int64), (src[keep], dst[keep])), (n, n))
    a.sum_duplicates()
    a.data[:] = 1
    return a


@njit(parallel=True)
def _count_triangles(ptr, nbr, code):
    """Visit each triangle once and tally the pattern of its three dyads.

    Rows hold neighbours of higher rank only, sorted. code: 1 low->high, 2 high->low, 3 both.
    """
    n = len(ptr) - 1
    tally = np.zeros((get_num_threads(), 64), np.int64)
    for a in prange(n):
        mine = tally[get_thread_id()]
        for x in range(ptr[a], ptr[a + 1]):
            b = nbr[x]
            i, j, end_i, end_j = x + 1, ptr[b], ptr[a + 1], ptr[b + 1]
            while i < end_i and j < end_j:
                if nbr[i] == nbr[j]:
                    mine[(code[x] - 1) * 16 + (code[i] - 1) * 4 + code[j] - 1] += 1
                    i += 1
                    j += 1
                elif nbr[i] < nbr[j]:
                    i += 1
                else:
                    j += 1
    return tally.sum(0)


def _triad_name(ab: int, ac: int, bc: int) -> str:
    """Holland-Leinhardt name of the triad with these dyad codes (nodes a < b < c)."""
    dyads = [(0, 1, ab), (0, 2, ac), (1, 2, bc)]
    mutual = [d for d in dyads if d[2] == 3]
    arcs = [(x, y) if c == 1 else (y, x) for x, y, c in dyads if c != 3]
    if len(mutual) == 3:
        return "300"
    if len(mutual) == 2:
        return "210"
    if not mutual:
        return "030C" if len({x for x, _ in arcs}) == 3 else "030T"
    third = ({0, 1, 2} - set(mutual[0][:2])).pop()
    outgoing = sum(x == third for x, _ in arcs)
    return {2: "120D", 0: "120U", 1: "120C"}[outgoing]


def motif_counts(a: sparse.csr_matrix) -> dict[str, int]:
    """Counts of the seven fully connected triads (Holland-Leinhardt names)."""
    n = a.shape[0]
    src, dst = (x.astype(np.int64) for x in a.nonzero())
    rank = np.empty(n, np.int64)
    rank[np.argsort(np.bincount(src, minlength=n) + np.bincount(dst, minlength=n), kind="stable")] = np.arange(n)
    x, y = rank[src], rank[dst]
    low, high, way = np.minimum(x, y), np.maximum(x, y), np.where(x < y, 1, 2)
    f = sparse.csr_matrix((way, (low, high)), (n, n))  # duplicates add up: 1 + 2 = 3
    f.sum_duplicates()
    tally = _count_triangles(f.indptr.astype(np.int64), f.indices.astype(np.int64), f.data.astype(np.int64))
    counts = dict.fromkeys(MOTIFS, 0)
    for k in np.flatnonzero(tally):
        counts[_triad_name(k // 16 + 1, k // 4 % 4 + 1, k % 4 + 1)] += int(tally[k])
    return counts


@njit(cache=True)
def _slot(key, mask):
    h = np.uint64(key) * np.uint64(0x9E3779B97F4A7C15)
    return np.int64((h >> np.uint64(20)) & np.uint64(mask))


@njit(cache=True)
def _find(table, mask, key):
    """Slot holding key, or the empty slot (-1) where it would go."""
    i = _slot(key, mask)
    while table[i] != -1 and table[i] != key:
        i = (i + 1) & mask
    return i


@njit(cache=True)
def _discard(table, mask, key):
    i = _find(table, mask, key)
    j = i
    while True:  # close the gap so that later probes still succeed
        table[i] = -1
        while True:
            j = (j + 1) & mask
            if table[j] == -1:
                return
            home = _slot(table[j], mask)
            if (i <= j and (home <= i or home > j)) or (i > j and home <= i and home > j):
                break
        table[i] = table[j]
        i = j


@njit(cache=True)
def _key(x, y, n, undirected):
    return min(x, y) * n + max(x, y) if undirected else x * n + y


@njit(cache=True, nogil=True)
def _shuffle(src, dst, first_mutual, n, undirected, tries, seed):
    """Swap targets between random edge pairs in place, skipping any swap that would
    create a self-connection or touch a pair that is already connected.

    Edges from first_mutual on stand for mutual pairs and only swap with each other.
    """
    np.random.seed(seed)
    e = len(src)
    size = 16
    while size < 3 * e:
        size *= 2
    mask = size - 1
    table = np.full(size, -1, np.int64)
    for i in range(e):
        k = _key(src[i], dst[i], n, undirected)
        table[_find(table, mask, k)] = k
    for _ in range(tries * e):
        i = np.random.randint(0, e)
        lo, hi = (0, first_mutual) if i < first_mutual else (first_mutual, e)
        j = np.random.randint(lo, hi)
        a, b, c, d = src[i], dst[i], src[j], dst[j]
        if i >= first_mutual and np.random.random() < 0.5:
            c, d = d, c  # a mutual pair has no fixed orientation
        if a == d or c == b or a == c or b == d:
            continue
        k1, k2 = _key(a, d, n, undirected), _key(c, b, n, undirected)
        if k1 == k2 or table[_find(table, mask, k1)] == k1 or table[_find(table, mask, k2)] == k2:
            continue
        _discard(table, mask, _key(a, b, n, undirected))
        _discard(table, mask, _key(c, d, n, undirected))
        table[_find(table, mask, k1)] = k1
        table[_find(table, mask, k2)] = k2
        src[i], dst[i], src[j], dst[j] = a, d, c, b


def rewire(a: sparse.csr_matrix, seed: int, tries: int = 10) -> sparse.csr_matrix:
    """Random graph with the same number of inputs and outputs for every neuron."""
    src, dst = (x.astype(np.int64) for x in a.nonzero())
    _shuffle(src, dst, len(src), a.shape[0], False, tries, seed)
    return adjacency(a.shape[0], src, dst)


def rewire_keeping_mutual(a: sparse.csr_matrix, seed: int, tries: int = 10) -> sparse.csr_matrix:
    """Like rewire, but also keeps every neuron's number of mutual partners."""
    m = a.multiply(a.T).tocsr()
    u = (a - m).tocsr()
    u.eliminate_zeros()
    one, both = u.nonzero(), sparse.triu(m).nonzero()
    src, dst = (np.concatenate(p).astype(np.int64) for p in zip(one, both))
    cut = len(one[0])
    _shuffle(src, dst, cut, a.shape[0], True, tries, seed)
    return adjacency(a.shape[0], np.concatenate([src, dst[cut:]]), np.concatenate([dst, src[cut:]]))


def transitivity(a: sparse.csr_matrix, motifs: dict[str, int]) -> float:
    k = np.diff((a + a.T).tocsr().indptr).astype(np.int64)
    wedges = int((k * (k - 1) // 2).sum())
    return 3 * sum(motifs.values()) / wedges if wedges else 0.0


def reciprocity(a: sparse.csr_matrix) -> float:
    return float(a.multiply(a.T).sum() / a.nnz)


def ccdf(k: np.ndarray, points: int = 48) -> list[list[float]]:
    """Share of neurons with at least x connections, at log-spaced x."""
    xs = np.unique(np.round(np.geomspace(1, max(int(k.max()), 2), points)).astype(int))
    s = np.sort(k)
    return [[int(x), float((len(s) - np.searchsorted(s, x)) / len(s))] for x in xs]


def summarise(n: int, src, dst, nulls: int, seed: int = 0) -> dict:
    a = adjacency(n, src, dst)
    real = motif_counts(a)
    null_motifs, null_trans, null_rec = [], [], []
    # The shuffles release the GIL, so they run side by side; counting uses all cores itself.
    with ThreadPoolExecutor() as pool:
        shuffled = pool.map(lambda k: (rewire_keeping_mutual(a, seed + k), rewire(a, seed + k)), range(nulls))
        for keeping, plain in shuffled:
            c = motif_counts(keeping)
            null_motifs.append([c[m] for m in MOTIFS])
            null_trans.append(transitivity(keeping, c))
            null_rec.append(reciprocity(plain))
    expected = np.mean(null_motifs, axis=0)
    out_k, in_k = np.diff(a.indptr), np.diff(a.tocsc().indptr)
    t, rec = transitivity(a, real), reciprocity(a)
    return {
        "neurons": n,
        "connections": int(a.nnz),
        "density": a.nnz / (n * (n - 1)),
        "meanPartners": a.nnz / n,
        "medianOut": float(np.median(out_k)),
        "medianIn": float(np.median(in_k)),
        "reciprocity": rec,
        "reciprocityNull": float(np.mean(null_rec)),
        "transitivity": t,
        "transitivityNull": float(np.mean(null_trans)),
        "nulls": nulls,
        "motifs": [
            {"id": m, "count": real[m], "expected": float(e), "sd": float(sd),
             "ratio": real[m] / e if e >= 1 else None}
            for m, e, sd in zip(MOTIFS, expected, np.std(null_motifs, axis=0))
        ],
        "outDegree": ccdf(out_k),
        "inDegree": ccdf(in_k),
    }
