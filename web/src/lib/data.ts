// Loads the files written by pipeline/pack.py. Every file is fetched once and kept.

export interface Column {
  names: string[];
  codes: number[];
}

export interface Nodes {
  count: number;
  /** Nodes [0, neurons) are neurons; the rest are muscles and other cells. */
  neurons: number;
  idPrefix?: string;
  id: (number | string)[];
  name: string[] | null;
  type: Column;
  group: Column;
  sub?: Column;
  side?: Column;
  nt?: Column;
}

export interface Motif {
  id: string;
  count: number;
  expected: number;
  sd: number;
  ratio: number | null;
}

export interface Stats {
  neurons: number;
  connections: number;
  density: number;
  meanPartners: number;
  medianIn: number;
  medianOut: number;
  reciprocity: number;
  reciprocityNull: number;
  transitivity: number;
  transitivityNull: number;
  nulls: number;
  motifs: Motif[];
  outDegree: [number, number][];
  inDegree: [number, number][];
  allChemical?: number;
  allGap?: number;
  cells?: number;
  minSynapses?: number;
  synapseShare?: number;
}

export interface Meta {
  shard: number;
  stats: Stats | null;
}

const cache = new Map<string, Promise<unknown>>();

function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let hit = cache.get(key) as Promise<T> | undefined;
  if (!hit) {
    hit = load();
    cache.set(key, hit);
    hit.catch(() => cache.delete(key)); // a failed download may be tried again
  }
  return hit;
}

async function get(path: string): Promise<Response> {
  const r = await fetch(`/data/${path}`);
  // A missing file can come back as the site's HTML page with status 200.
  if (!r.ok || r.headers.get("content-type")?.includes("text/html")) {
    throw new Error(`Could not load /data/${path}`);
  }
  return r;
}

export const loadJson = <T>(path: string): Promise<T> =>
  once(path, async () => (await get(path)).json() as Promise<T>);

export function loadBinary(path: string): Promise<ArrayBuffer> {
  return once(path, async () => {
    const raw = await (await get(path)).arrayBuffer();
    const head = new Uint8Array(raw, 0, Math.min(2, raw.byteLength));
    if (head[0] !== 0x1f || head[1] !== 0x8b) return raw; // the server already unpacked it
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  });
}

export const loadNodes = (ds: string) => loadJson<Nodes>(`${ds}/nodes.json`);
export const loadMeta = (ds: string) => loadJson<Meta>(`${ds}/meta.json`);

const NO_POSITION = -(2 ** 31);

export async function loadPosition(ds: string, i: number): Promise<[number, number, number] | null> {
  const a = new Int32Array(await loadBinary(`${ds}/positions.bin`));
  const p: [number, number, number] = [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  return p[0] === NO_POSITION ? null : p;
}

export const text = (c: Column | undefined, i: number): string => (c ? c.names[c.codes[i]] : "");

export const segmentId = (n: Nodes, i: number): string => (n.idPrefix ?? "") + n.id[i];

/** What a person would call the neuron. */
export const title = (n: Nodes, i: number): string => n.name?.[i] || text(n.type, i) || segmentId(n, i);

/** The part of the address that names a neuron: its cell name in worms, its body id in flies. */
export const slug = (n: Nodes, i: number, byName: boolean): string =>
  byName && n.name ? n.name[i] : segmentId(n, i);

const indexes = new WeakMap<Nodes, Map<string, number>>();

export function findSlug(n: Nodes, key: string, byName: boolean): number {
  let m = indexes.get(n);
  if (!m) {
    m = new Map();
    for (let i = 0; i < n.count; i++) m.set(slug(n, i, byName), i);
    indexes.set(n, m);
  }
  return m.get(key) ?? -1;
}

export interface Filter {
  query: string;
  group: number; // 0 means any
  nt: number;
}

/** Best matches first: exact, then prefix, then anywhere in the name, type or id. */
export function search(n: Nodes, f: Filter, limit: number): { hits: number[]; total: number; exact: number } {
  const q = f.query.trim().toLowerCase();
  const rankText = (s: string) => {
    if (!s) return 9;
    const t = s.toLowerCase();
    return t === q ? 0 : t.startsWith(q) ? 1 : t.includes(q) ? 2 : 9;
  };
  const typeRank = q ? n.type.names.map(rankText) : null;
  const subRank = q && n.sub ? n.sub.names.map((s) => (rankText(s) < 9 ? 3 : 9)) : null;
  const buckets: number[][] = [[], [], [], []];
  let total = 0;
  let exact = 0;
  const end = f.group ? n.count : n.neurons;
  for (let i = 0; i < end; i++) {
    if (f.group && n.group.codes[i] !== f.group) continue;
    if (f.nt && n.nt && n.nt.codes[i] !== f.nt) continue;
    let r = 0;
    if (typeRank) {
      r = typeRank[n.type.codes[i]];
      if (r > 0 && n.name) r = Math.min(r, rankText(n.name[i]));
      if (r > 0 && subRank) r = Math.min(r, subRank[n.sub!.codes[i]]);
      if (r > 0 && q.length > 3) r = Math.min(r, rankText(segmentId(n, i)));
      if (r === 9) continue;
    }
    total++;
    if (q && r === 0) exact++;
    if (buckets[r].length < limit) buckets[r].push(i);
  }
  return { hits: buckets.flat().slice(0, limit), total, exact };
}
