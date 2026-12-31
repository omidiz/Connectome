import networkx as nx
import numpy as np
import pytest

from pipeline.metrics import MOTIFS, adjacency, motif_counts, reciprocity, rewire, rewire_keeping_mutual, transitivity


@pytest.fixture(params=[0, 1, 2])
def graph(request):
    rng = np.random.default_rng(request.param)
    return adjacency(60, rng.integers(0, 60, 700), rng.integers(0, 60, 700))


def test_motifs_match_networkx(graph):
    census = nx.triadic_census(nx.from_scipy_sparse_array(graph, create_using=nx.DiGraph))
    assert motif_counts(graph) == {m: census[m] for m in MOTIFS}


def test_transitivity_and_reciprocity_match_networkx(graph):
    g = nx.from_scipy_sparse_array(graph, create_using=nx.DiGraph)
    assert transitivity(graph, motif_counts(graph)) == pytest.approx(nx.transitivity(g.to_undirected()))
    assert reciprocity(graph) == pytest.approx(nx.overall_reciprocity(g))


def test_rewiring_keeps_degrees_and_changes_edges(graph):
    r = rewire(graph, 1)
    assert r.nnz == graph.nnz
    assert (np.diff(r.indptr) == np.diff(graph.indptr)).all()
    assert (np.diff(r.tocsc().indptr) == np.diff(graph.tocsc().indptr)).all()
    assert r.diagonal().sum() == 0
    assert r.multiply(graph).nnz < graph.nnz / 2


def test_mutual_rewiring_keeps_all_three_degrees(graph):
    a = adjacency(60, *(np.concatenate(p) for p in zip(graph.nonzero(), graph[:20].T.nonzero())))
    r = rewire_keeping_mutual(a, 1)
    for x in (lambda g: g, lambda g: g.T, lambda g: g.multiply(g.T)):
        assert (np.asarray(x(r).sum(1)) == np.asarray(x(a).sum(1))).all()
    assert r.diagonal().sum() == 0 and r.max() == 1
    assert reciprocity(r) == pytest.approx(reciprocity(a))
    assert r.multiply(a).nnz < a.nnz / 2
