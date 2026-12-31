import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { loadJson, loadMeta, loadNodes, slug, text, title, type Nodes } from "../lib/data";
import { DATASETS } from "../lib/datasets";
import { shortestPaths, wholeGraph, type Edge } from "../lib/graph";
import { useLoad, useTitle } from "../lib/hooks";

interface TypeInfo {
  count: number;
  size: number[];
  received: number[];
  minFraction: number;
}

interface Space {
  graph: Edge[][];
  gap?: Edge[][];
  label: (i: number) => string;
  find: (s: string) => number[];
  link: (i: number) => string;
  options: string[];
  isNeuron: (i: number) => boolean;
  /** Weights as shown: sections in the worm, percent of input in the fly. */
  unit: string;
  minimums: number[];
}

const CHOICES = DATASETS.filter((d) => d.graph === "neuron");
const DEFAULTS: Record<string, [string, string]> = {
  "worm-hermaphrodite": ["ASHL", "VA05"],
  "worm-male": ["ASHL", "VA05"],
  "fly-male": ["LC4", "MNwm36"],
};

async function wormSpace(ds: string): Promise<Space> {
  const [nodes, meta] = await Promise.all([loadNodes(ds), loadMeta(ds)]);
  const [graph, gap] = await Promise.all(["out", "gap"].map((c) => wholeGraph(`${ds}/${c}`, nodes.count, meta.shard)));
  const label = (i: number) => title(nodes, i);
  return {
    graph, gap, label,
    find: (s) => byNameOrType(nodes, s),
    link: (i) => `/d/${ds}/${slug(nodes, i, true)}`,
    options: [...new Set([...nodes.name!.slice(0, nodes.neurons), ...nodes.type.names.slice(1)])].sort(),
    isNeuron: (i) => i < nodes.neurons,
    unit: "sections",
    minimums: [1, 2, 5, 10, 20],
  };
}

function byNameOrType(nodes: Nodes, s: string): number[] {
  const q = s.trim().toLowerCase();
  const all = Array.from({ length: nodes.count }, (_, i) => i);
  const exact = all.filter((i) => nodes.name![i].toLowerCase() === q);
  return exact.length ? exact : all.filter((i) => q !== "" && text(nodes.type, i).toLowerCase() === q);
}

async function flySpace(ds: string): Promise<Space> {
  const [nodes, info] = await Promise.all([loadNodes(ds), loadJson<TypeInfo>(`${ds}/types.json`)]);
  const raw = await wholeGraph(`${ds}/types`, info.count, info.count);
  // Share of the receiving type's input, in percent, so large and small types compare.
  const graph = raw.map((row) =>
    row.map((e) => ({ node: e.node, weight: (100 * e.weight) / info.received[e.node] })),
  );
  const names = nodes.type.names;
  return {
    graph,
    label: (i) => names[i],
    find: (s) => {
      const k = names.findIndex((n) => n !== "" && n.toLowerCase() === s.trim().toLowerCase());
      return k < 0 ? [] : [k];
    },
    link: (i) => `/d/${ds}?q=${encodeURIComponent(names[i])}`,
    options: names.slice(1),
    isNeuron: () => true,
    unit: "% of input",
    minimums: [1, 2, 5, 10],
  };
}

export function RoutesPage() {
  useTitle("Routes");
  const [params, setParams] = useSearchParams();
  const ds = CHOICES.find((d) => d.id === params.get("in")) ?? CHOICES[0];
  const from = params.get("from") ?? DEFAULTS[ds.id][0];
  const to = params.get("to") ?? DEFAULTS[ds.id][1];
  const [min, setMin] = useState(1);
  const [useGap, setUseGap] = useState(false);
  const isFly = ds.id === "fly-male";
  const { data: space, error } = useLoad(`space/${ds.id}`, () => (isFly ? flySpace(ds.id) : wormSpace(ds.id)));

  const graph = useMemo(() => {
    if (!space?.gap || !useGap) return space?.graph;
    return space.graph.map((row, i) => {
      const m = new Map(row.map((e) => [e.node, e.weight]));
      for (const e of space.gap![i]) m.set(e.node, (m.get(e.node) ?? 0) + e.weight);
      return [...m].map(([node, weight]) => ({ node, weight }));
    });
  }, [space, useGap]);

  const a = useMemo(() => space?.find(from) ?? [], [space, from]);
  const b = useMemo(() => space?.find(to) ?? [], [space, to]);
  const result = useMemo(
    () => (graph && space && a.length && b.length ? shortestPaths(graph, a, b, { minWeight: min, allow: space.isNeuron }) : null),
    [graph, space, a, b, min],
  );

  const set = (patch: Record<string, string>) => setParams({ in: ds.id, from, to, ...patch }, { replace: true });
  const show = (w: number) => (isFly ? `${w.toFixed(1)}%` : String(w));

  return (
    <main className="page">
      <h1>Routes</h1>
      <p className="intro">
        The shortest chains of connections from one {isFly ? "cell type" : "neuron"} to another. When several are equally short,
        the ones whose weakest connection is strongest come first.
      </p>
      <form className="route-form" onSubmit={(e) => e.preventDefault()}>
        <label className="field">
          <span>Animal</span>
          <select
            value={ds.id}
            onChange={(e) => {
              setMin(1);
              setUseGap(false);
              setParams({ in: e.target.value }, { replace: true });
            }}
          >
            {CHOICES.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </label>
        <NameField label="From" value={from} bad={Boolean(space) && !a.length} options={space?.options} onChange={(v) => set({ from: v })} />
        <NameField label="To" value={to} bad={Boolean(space) && !b.length} options={space?.options} onChange={(v) => set({ to: v })} />
        <label className="field">
          <span>Each step at least</span>
          <select value={min} onChange={(e) => setMin(Number(e.target.value))}>
            {(space?.minimums ?? [1]).map((m) => <option key={m} value={m}>{isFly ? `${m}% of input` : `${m} ${m === 1 ? "section" : "sections"}`}</option>)}
          </select>
        </label>
        {!isFly && (
          <label className="tick"><input type="checkbox" checked={useGap} onChange={(e) => setUseGap(e.target.checked)} /> Also use gap junctions</label>
        )}
      </form>

      {error && <p role="alert" className="notice">The network did not load. Check your connection and reload the page.</p>}
      {!space && !error && <p className="muted">Loading the network…</p>}
      {space && (!a.length || !b.length) && (
        <p className="notice" role="alert">
          {!a.length ? `“${from}”` : `“${to}”`} is not a {isFly ? "cell type" : "neuron or class"} in this dataset. Start typing to choose one from the list.
        </p>
      )}
      {result && result.steps === null && <p className="notice">No route connects them at this strength. Lower the minimum per step.</p>}
      {result && result.steps !== null && (
        <>
          <p aria-live="polite">
            <b>{result.steps} {result.steps === 1 ? "step" : "steps"}</b>, {result.total.toLocaleString("en")} {result.total === 1 ? "route" : "routes"} of that length
            {result.total > result.paths.length && `. The strongest ${result.paths.length} are shown`}.
          </p>
          <ol className="routes">
            {result.paths.map((p) => (
              <li key={p.nodes.join("-")}>
                {p.nodes.map((n, k) => (
                  <span key={k} className="hop">
                    {k > 0 && (
                      <span className={p.weights[k - 1] === p.weakest ? "wire weak" : "wire"}>{show(p.weights[k - 1])}</span>
                    )}
                    <Link to={space!.link(n)}>{space!.label(n)}</Link>
                  </span>
                ))}
              </li>
            ))}
          </ol>
          <p className="muted">
            {isFly
              ? "Each number is the share of the receiving type’s input synapses that comes from the type before it. Connections under 1% are left out. A route between types does not prove that the same individual cells are linked end to end."
              : "Each number counts EM sections of contact. A short route shows that a signal could pass, not that it does."}{" "}
            The weakest step of each route has a thick gold line.
          </p>
        </>
      )}
    </main>
  );
}

function NameField({ label, value, bad, options, onChange }: {
  label: string; value: string; bad: boolean; options?: string[]; onChange: (v: string) => void;
}) {
  const id = `names-${label}`;
  const hits = useMemo(() => {
    const q = value.trim().toLowerCase();
    return (options ?? []).filter((o) => o.toLowerCase().startsWith(q)).slice(0, 40);
  }, [options, value]);
  return (
    <div>
      <label className="field">
        <span>{label}</span>
        <input value={value} list={id} aria-invalid={bad} spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      </label>
      <datalist id={id}>{hits.map((h) => <option key={h} value={h} />)}</datalist>
    </div>
  );
}
