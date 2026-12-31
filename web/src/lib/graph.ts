import { loadBinary, loadMeta } from "./data";

export interface Edge {
  node: number;
  weight: number;
}

/** Read one row of a graph shard (layout documented in pipeline/pack.py). */
export function readRow(buf: ArrayBuffer, row: number): Edge[] {
  const d = new Uint32Array(buf);
  const rows = d[0];
  const targets = rows + 2;
  const weights = targets + d[rows + 1];
  const out: Edge[] = [];
  for (let k = d[1 + row]; k < d[2 + row]; k++) out.push({ node: d[targets + k], weight: d[weights + k] });
  return out;
}

export async function partners(ds: string, channel: string, i: number): Promise<Edge[]> {
  const { shard } = await loadMeta(ds);
  return readRow(await loadBinary(`${ds}/${channel}/${Math.floor(i / shard)}.bin`), i % shard);
}

/** Load a small graph completely: the worm, or the fly's cell types. */
export async function wholeGraph(folder: string, count: number, shard: number): Promise<Edge[][]> {
  const files = await Promise.all(
    Array.from({ length: Math.ceil(count / shard) }, (_, s) => loadBinary(`${folder}/${s}.bin`)),
  );
  return Array.from({ length: count }, (_, i) => readRow(files[Math.floor(i / shard)], i % shard));
}

export interface Path {
  nodes: number[];
  weights: number[];
  /** The weakest connection on the way; the route is only as strong as this. */
  weakest: number;
}

/**
 * Every route with the fewest steps from one of `from` to one of `to`, strongest first.
 * A route's strength is its weakest connection. `allow` filters the cells passed through.
 */
export function shortestPaths(
  graph: Edge[][],
  from: number[],
  to: number[],
  { minWeight = 1, limit = 25, allow = (_: number): boolean => true } = {},
): { paths: Path[]; steps: number | null; total: number } {
  const goal = new Set(to);
  const level = new Map<number, number>(from.map((i) => [i, 0]));
  const back = new Map<number, Edge[]>();
  let frontier = from;
  let depth = 0;
  let reached: number[] = [];
  while (frontier.length && !reached.length) {
    depth++;
    const next: number[] = [];
    for (const a of frontier) {
      for (const { node, weight } of graph[a]) {
        if (weight < minWeight || node === a) continue;
        if (!goal.has(node) && !allow(node)) continue;
        const seen = level.get(node);
        if (seen === undefined) {
          level.set(node, depth);
          back.set(node, [{ node: a, weight }]);
          next.push(node);
          if (goal.has(node)) reached.push(node);
        } else if (seen === depth) back.get(node)!.push({ node: a, weight });
      }
    }
    frontier = next;
  }
  if (!reached.length) return { paths: [], steps: null, total: 0 };

  // Number of routes and the best achievable strength from the start to each cell.
  const routes = new Map<number, number>();
  const count = (n: number): number => {
    if (level.get(n) === 0) return 1;
    let c = routes.get(n);
    if (c === undefined) routes.set(n, (c = back.get(n)!.reduce((s, e) => s + count(e.node), 0)));
    return c;
  };
  const best = new Map<number, number>();
  const strength = (n: number): number => {
    if (level.get(n) === 0) return Infinity;
    let b = best.get(n);
    if (b === undefined) {
      b = Math.max(...back.get(n)!.map((e) => Math.min(e.weight, strength(e.node))));
      best.set(n, b);
    }
    return b;
  };

  // Best-first expansion from the goal: partial routes are ordered by the strength
  // they can still reach, so complete routes come out strongest first.
  type Partial = { nodes: number[]; weights: number[]; low: number; bound: number };
  const open: Partial[] = reached.map((n) => ({ nodes: [n], weights: [], low: Infinity, bound: strength(n) }));
  const paths: Path[] = [];
  while (open.length && paths.length < limit) {
    let k = 0;
    for (let i = 1; i < open.length; i++) {
      const d = open[i].bound - open[k].bound;
      if (d > 0 || (d === 0 && open[i].nodes.length > open[k].nodes.length)) k = i;
    }
    const p = open[k];
    open[k] = open[open.length - 1];
    open.pop();
    if (level.get(p.nodes[0]) === 0) {
      paths.push({ nodes: p.nodes, weights: p.weights, weakest: p.low });
      continue;
    }
    for (const e of back.get(p.nodes[0])!) {
      const low = Math.min(p.low, e.weight);
      open.push({
        nodes: [e.node, ...p.nodes],
        weights: [e.weight, ...p.weights],
        low,
        bound: Math.min(low, strength(e.node)),
      });
    }
  }
  return { paths, steps: depth, total: reached.reduce((s, n) => s + count(n), 0) };
}
