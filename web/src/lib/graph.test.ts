import { describe, expect, it } from "vitest";
import { readRow, shortestPaths, type Edge } from "./graph";

const graph = (edges: [number, number, number][], n: number): Edge[][] => {
  const g: Edge[][] = Array.from({ length: n }, () => []);
  for (const [a, b, weight] of edges) g[a].push({ node: b, weight });
  return g;
};

describe("readRow", () => {
  it("reads the layout written by pack.py", () => {
    const buf = new Uint32Array([2, 0, 2, 3, 7, 8, 9, 30, 20, 10]).buffer;
    expect(readRow(buf, 0)).toEqual([{ node: 7, weight: 30 }, { node: 8, weight: 20 }]);
    expect(readRow(buf, 1)).toEqual([{ node: 9, weight: 10 }]);
  });
});

describe("shortestPaths", () => {
  // Two routes of two steps (0-1-3 and 0-2-3) and a stronger one of three (0-4-5-3).
  const g = graph([[0, 1, 5], [1, 3, 9], [0, 2, 7], [2, 3, 8], [0, 4, 50], [4, 5, 50], [5, 3, 50]], 7);

  it("returns every shortest route, strongest weakest-link first", () => {
    const r = shortestPaths(g, [0], [3]);
    expect(r).toMatchObject({ steps: 2, total: 2 });
    expect(r.paths.map((p) => [p.nodes, p.weakest])).toEqual([[[0, 2, 3], 7], [[0, 1, 3], 5]]);
  });
  it("respects the minimum weight, the filter and the limit", () => {
    expect(shortestPaths(g, [0], [3], { minWeight: 10 }).steps).toBe(3);
    expect(shortestPaths(g, [0], [3], { allow: (n) => n !== 2 }).paths).toHaveLength(1);
    expect(shortestPaths(g, [0], [3], { limit: 1 })).toMatchObject({ total: 2, paths: [{ weakest: 7 }] });
  });
  it("reports when there is no route", () => {
    expect(shortestPaths(g, [3], [0])).toEqual({ paths: [], steps: null, total: 0 });
  });
  it("matches brute force on random graphs", () => {
    let seed = 1;
    const rnd = (k: number) => (seed = (seed * 48271) % 2147483647) % k;
    for (let t = 0; t < 40; t++) {
      const seen = new Set<string>();
      const edges: [number, number, number][] = [];
      for (let k = 0; k < 40; k++) {
        const [a, b] = [rnd(12), rnd(12)];
        if (a !== b && !seen.has(`${a},${b}`)) edges.push([a, b, 1 + rnd(20)]);
        seen.add(`${a},${b}`);
      }
      const h = graph(edges, 12);
      const all: number[][] = [];
      const walk = (path: number[]) => {
        if (path[path.length - 1] === 11) return void all.push(path);
        if (path.length < 7) for (const e of h[path[path.length - 1]]) if (!path.includes(e.node)) walk([...path, e.node]);
      };
      walk([0]);
      const shortest = Math.min(...all.map((p) => p.length));
      const want = all.filter((p) => p.length === shortest);
      const weakest = (p: number[]) => Math.min(...p.slice(1).map((n, i) => h[p[i]].find((e) => e.node === n)!.weight));
      const r = shortestPaths(h, [0], [11], { limit: 1000 });
      if (!all.length && (r.steps === null || r.steps > 6)) continue;
      expect(r.total).toBe(want.length);
      expect(r.paths.map((p) => p.weakest)).toEqual(want.map(weakest).sort((a, b) => b - a));
    }
  });
});
