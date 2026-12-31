import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CHANNEL_COLOR } from "../lib/colors";
import { findSlug, loadNodes, segmentId, slug, text, title, type Nodes } from "../lib/data";
import { datasetById, type Dataset } from "../lib/datasets";
import { partners, type Edge } from "../lib/graph";
import { useLoad } from "../lib/hooks";

export interface Pick {
  node: number;
  channel: "in" | "out" | "gap";
}

interface Props {
  ds: Dataset;
  nodes: Nodes;
  index: number;
  picks: Pick[];
  onPicks: (p: Pick[]) => void;
}

const TOP = 10;
const PAGE = 60;

export function NeuronPanel({ ds, nodes, index, picks, onPicks }: Props) {
  const id = segmentId(nodes, index);
  const facts: [string, string][] = [
    ["Cell type", text(nodes.type, index) || "Not assigned"],
    ["Group", text(nodes.group, index)],
    ["Class", text(nodes.sub, index).replaceAll("_", " ")],
    ["Side", text(nodes.side, index)],
    ["Predicted transmitter", text(nodes.nt, index)],
    ...(ds.slugIsName ? [] : ([["Body id", id]] as [string, string][])),
  ];
  return (
    <>
      <p className="back"><Link to={`/d/${ds.id}`}>All neurons in {ds.title.toLowerCase()}</Link></p>
      <div className="head">
        <h1>{title(nodes, index)}</h1>
        <dl className="facts">
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {ds.external && <p><a href={ds.external.url(id)} target="_blank" rel="noreferrer">{ds.external.label}</a></p>}
        {ds.id.startsWith("worm-") && <OtherSex ds={ds} name={title(nodes, index)} />}
      </div>
      {ds.graph === "neuron" ? (
        <Partners ds={ds} nodes={nodes} index={index} picks={picks} onPicks={onPicks} />
      ) : (
        <p className="muted">
          Connections of this dataset are not in the atlas yet. <Link to={`/d/fly-male?q=${encodeURIComponent(text(nodes.type, index))}`}>Find the same cell type in the male fly</Link>
        </p>
      )}
    </>
  );
}

function OtherSex({ ds, name }: { ds: Dataset; name: string }) {
  const other = datasetById(ds.id === "worm-male" ? "worm-hermaphrodite" : "worm-male")!;
  const { data } = useLoad(other.id, () => loadNodes(other.id));
  if (!data) return null;
  if (findSlug(data, name, true) < 0) return <p className="muted">Found only in the {ds.id === "worm-male" ? "male" : "hermaphrodite"}.</p>;
  return (
    <p>
      <Link to={`/d/${other.id}/${name}`}>
        {other.id === "worm-male" ? `See ${name} in the male` : `See ${name} in the hermaphrodite, with its 3D shape`}
      </Link>
    </p>
  );
}

function Partners({ ds, nodes, index, picks, onPicks }: Props) {
  const [channel, setChannel] = useState<Pick["channel"]>("in");
  const [byType, setByType] = useState(false);
  const [min, setMin] = useState(ds.minWeights[0]);
  const [limit, setLimit] = useState(PAGE);
  const { data, error } = useLoad(`${ds.id}/${index}`, async () => {
    const all = await Promise.all(ds.channels.map((c) => partners(ds.id, c.id, index)));
    return Object.fromEntries(ds.channels.map((c, k) => [c.id, all[k]])) as Record<string, Edge[]>;
  });

  const rows = useMemo(() => (data?.[channel] ?? []).filter((e) => e.weight >= min), [data, channel, min]);
  const groups = useMemo(() => {
    const m = new Map<string, { cells: number; weight: number }>();
    for (const e of rows) {
      const t = text(nodes.type, e.node) || text(nodes.group, e.node);
      const g = m.get(t) ?? { cells: 0, weight: 0 };
      m.set(t, { cells: g.cells + 1, weight: g.weight + e.weight });
    }
    return [...m].map(([type, g]) => ({ type, ...g })).sort((a, b) => b.weight - a.weight);
  }, [rows, nodes]);

  if (error) return <p role="alert" className="notice">The partners did not load. Check your connection and reload the page.</p>;
  if (!data) return <p className="muted">Loading partners…</p>;

  const total = data[channel].reduce((s, e) => s + e.weight, 0);
  const biggest = Math.max(1, ...(byType ? groups : rows).map((r) => r.weight));
  const shown = new Set(picks.filter((p) => p.channel === channel).map((p) => p.node));
  const others = picks.filter((p) => p.channel !== channel);
  const drawable = rows.filter((e) => e.node < nodes.neurons && e.node !== index);
  const color = CHANNEL_COLOR[channel];

  const download = () => {
    const quote = (s: string | number) => `"${String(s).replaceAll('"', '""')}"`;
    const lines = [["direction", "neuron", "id", "type", "group", `weight_${ds.unit}`].join(",")];
    for (const c of ds.channels) {
      for (const e of data[c.id]) {
        lines.push([c.id, title(nodes, e.node), segmentId(nodes, e.node), text(nodes.type, e.node), text(nodes.group, e.node), e.weight].map(quote).join(","));
      }
    }
    const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${ds.id}_${slug(nodes, index, ds.slugIsName)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="partners">
      <div className="tabs" role="tablist" aria-label="Connection direction">
        {ds.channels.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === channel}
            onClick={() => {
              setChannel(c.id);
              setLimit(PAGE);
            }}
          >
            <i style={{ background: CHANNEL_COLOR[c.id] }} />
            {c.label} <span>{data[c.id].length.toLocaleString("en")}</span>
          </button>
        ))}
      </div>
      <div className="partner-tools">
        <label>
          At least{" "}
          <select value={min} onChange={(e) => setMin(Number(e.target.value))}>
            {ds.minWeights.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>{" "}
          {ds.unit}
        </label>
        <label><input type="checkbox" checked={byType} onChange={(e) => setByType(e.target.checked)} /> Group by type</label>
        <button type="button" className="quiet" onClick={download}>Download CSV</button>
      </div>
      {ds.viewer && !byType && drawable.length > 0 && (
        <p className="partner-tools">
          <button
            type="button"
            className="solid"
            onClick={() => onPicks([...others, ...drawable.slice(0, TOP).map((e) => ({ node: e.node, channel }))])}
          >
            Show the {Math.min(TOP, drawable.length) === 1 ? "partner" : `strongest ${Math.min(TOP, drawable.length)}`} in 3D
          </button>
          {picks.length > 0 && <button type="button" className="quiet" onClick={() => onPicks([])}>Clear partners from 3D</button>}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="muted">
          {data[channel].length ? `No partner reaches ${min} ${ds.unit}. Lower the minimum to see the rest.` : "None recorded."}
        </p>
      ) : (
        <table className="rows">
          <thead>
            <tr>
              {ds.viewer && !byType && <th><span className="sr">Show in 3D</span></th>}
              <th>{byType ? "Type" : "Partner"}</th>
              <th className="num">{ds.unit === "sections" ? "Sections" : "Synapses"}</th>
              <th className="num">Share</th>
            </tr>
          </thead>
          <tbody>
            {byType
              ? groups.slice(0, limit).map((g) => (
                  <tr key={g.type}>
                    <td>
                      <Link to={`/d/${ds.id}?q=${encodeURIComponent(g.type)}`}>{g.type}</Link>
                      <small>{g.cells} {g.cells === 1 ? "cell" : "cells"}</small>
                    </td>
                    <Weight w={g.weight} total={total} biggest={biggest} color={color} />
                  </tr>
                ))
              : rows.slice(0, limit).map((e) => {
                  const isNeuron = e.node < nodes.neurons;
                  const name = title(nodes, e.node);
                  return (
                    <tr key={e.node}>
                      {ds.viewer && (
                        <td className="check">
                          {isNeuron && e.node !== index && (
                            <input
                              type="checkbox"
                              aria-label={`Show ${name} in 3D`}
                              checked={shown.has(e.node)}
                              onChange={(ev) =>
                                onPicks(
                                  ev.target.checked
                                    ? [...picks, { node: e.node, channel }]
                                    : picks.filter((p) => p.node !== e.node || p.channel !== channel),
                                )
                              }
                            />
                          )}
                        </td>
                      )}
                      <td>
                        {e.node === index ? "Itself" : <Link to={`/d/${ds.id}/${slug(nodes, e.node, ds.slugIsName)}`}>{name}</Link>}
                        <small>{text(nodes.group, e.node)}</small>
                      </td>
                      <Weight w={e.weight} total={total} biggest={biggest} color={color} />
                    </tr>
                  );
                })}
          </tbody>
        </table>
      )}
      {(byType ? groups : rows).length > limit && (
        <button type="button" className="quiet" onClick={() => setLimit(limit + PAGE * 4)}>Show more</button>
      )}
    </div>
  );
}

function Weight({ w, total, biggest, color }: { w: number; total: number; biggest: number; color: string }) {
  return (
    <>
      <td className="num weight">
        <span>{w.toLocaleString("en")}</span>
        <i style={{ width: `${(100 * w) / biggest}%`, background: color }} />
      </td>
      <td className="num">{((100 * w) / total).toFixed(1)}%</td>
    </>
  );
}
