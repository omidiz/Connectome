import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { NeuronPanel, type Pick } from "../components/NeuronPanel";
import { Viewer } from "../components/Viewer";
import { CELL_COLORS, CHANNEL_COLOR, GREY, INK, KIND_COLOR } from "../lib/colors";
import { findSlug, loadNodes, loadPosition, search, segmentId, slug, text, title, type Nodes } from "../lib/data";
import { datasetById, type Dataset, type Preset } from "../lib/datasets";
import { useLoad, useTitle } from "../lib/hooks";
import { canShowSections, canShowSurface, type Camera, type Shape } from "../lib/viewer";

const NONE: Pick[] = [];

export function resolvePreset(p: Preset, nodes: Nodes | undefined): Shape[] {
  const paint = (id: string, k: number) => ({ id, color: CELL_COLORS[k % CELL_COLORS.length] });
  if (p.segments) return p.segments.map(paint);
  if (!nodes || !p.types) return [];
  const codes = new Set(p.types.map((t) => nodes.type.names.indexOf(t)).filter((c) => c > 0));
  const out: string[] = [];
  for (let i = 0; i < nodes.neurons; i++) if (codes.has(nodes.type.codes[i])) out.push(segmentId(nodes, i));
  return out.map(paint);
}

export function Explorer() {
  const { ds: id, key } = useParams();
  const ds = datasetById(id);
  if (!ds) {
    return (
      <main className="page">
        <h1>No dataset has this address</h1>
        <p><Link to="/">Go to the list of connectomes</Link></p>
      </main>
    );
  }
  return <DatasetExplorer key={ds.id} ds={ds} slugKey={key} />;
}

function DatasetExplorer({ ds, slugKey }: { ds: Dataset; slugKey?: string }) {
  const loaded = useLoad(ds.list ? ds.id : null, () => loadNodes(ds.id));
  const nodes = loaded.data;
  const index = nodes && slugKey ? findSlug(nodes, slugKey, ds.slugIsName) : -1;
  const [params, setParams] = useSearchParams();
  const presetNo = Math.min(Number(params.get("view") ?? 0) || 0, Math.max(ds.presets.length - 1, 0));
  const [picks, setPicks] = useState<{ for: number; list: Pick[] }>({ for: -1, list: NONE });
  const [surface, setSurface] = useState(false);
  const [sections, setSections] = useState(false);
  const shownPicks = picks.for === index ? picks.list : NONE;

  useTitle(nodes && index >= 0 ? `${title(nodes, index)}, ${ds.title}` : ds.title);

  const place = useLoad(nodes && index >= 0 && ds.viewer ? `${ds.id}/${index}` : null, () => loadPosition(ds.id, index));

  const { shapes, camera, focus } = useMemo((): { shapes: Shape[]; camera?: Camera; focus: string } => {
    if (nodes && index >= 0) {
      return {
        shapes: [
          ...shownPicks.map((p) => ({ id: segmentId(nodes, p.node), color: CHANNEL_COLOR[p.channel] })),
          { id: segmentId(nodes, index), color: INK },
        ],
        // Cross-sections need a point inside the cell; the 3D overview keeps the whole animal in view.
        camera: sections && place.data ? { position: place.data, scale: 30000 } : undefined,
        focus: `${ds.id}/${sections ? index : "overview"}/${sections && place.data ? "placed" : ""}`,
      };
    }
    if (ds.id === "worm-hermaphrodite" && nodes) {
      return {
        shapes: Array.from({ length: nodes.neurons }, (_, i) => ({
          id: segmentId(nodes, i),
          color: KIND_COLOR[text(nodes.group, i)] ?? GREY,
        })),
        focus: `${ds.id}/overview/`,
      };
    }
    const p = ds.presets[presetNo];
    if (!p) return { shapes: [], focus: ds.id };
    return {
      shapes: resolvePreset(p, nodes),
      camera: p.position && { position: p.position, ...(p.scale && { scale: p.scale }), orientation: p.orientation },
      focus: `${ds.id}/preset/${p.position ? presetNo : ""}`,
    };
  }, [ds, nodes, index, shownPicks, presetNo, sections, place.data]);

  const scene = useMemo(() => ({ shapes, camera, surface, sections }), [shapes, camera, surface, sections]);

  return (
    <main className={ds.viewer ? "explorer" : "explorer explorer-solo"}>
      <section className="panel">
        {loaded.error && <p role="alert" className="notice">The neuron list did not load. Check your connection and reload the page.</p>}
        {slugKey && nodes && index < 0 && (
          <p role="alert" className="notice">
            {ds.title} has no neuron “{slugKey}”. <Link to={`/d/${ds.id}`}>Search the list</Link>
          </p>
        )}
        {nodes && index >= 0 ? (
          <NeuronPanel
            key={index}
            ds={ds}
            nodes={nodes}
            index={index}
            picks={shownPicks}
            onPicks={(list) => setPicks({ for: index, list })}
          />
        ) : (
          <>
            <DatasetHead ds={ds} />
            {ds.presets.length > 0 && (
              <Presets ds={ds} active={presetNo} onPick={(k) => setParams(k ? { view: String(k) } : {}, { replace: true })} />
            )}
            {ds.id === "worm-hermaphrodite" && <KindLegend />}
            {ds.list && (nodes ? <NeuronList ds={ds} nodes={nodes} /> : !loaded.error && <p className="muted">Loading neurons…</p>)}
          </>
        )}
      </section>
      {ds.viewer && (
        <section className="stage-wrap" aria-label="3D view">
          {(canShowSurface(ds.id) || canShowSections(ds.id)) && (
            <div className="stage-tools">
              {canShowSurface(ds.id) && (
                <label><input type="checkbox" checked={surface} onChange={(e) => setSurface(e.target.checked)} /> Full surface</label>
              )}
              {canShowSections(ds.id) && (
                <label><input type="checkbox" checked={sections} onChange={(e) => setSections(e.target.checked)} /> EM image</label>
              )}
            </div>
          )}
          <Viewer ds={ds} scene={scene} focus={focus} />
        </section>
      )}
    </main>
  );
}

function DatasetHead({ ds }: { ds: Dataset }) {
  return (
    <div className="head">
      <h1>{ds.title}</h1>
      <p className="species"><i>{ds.species}</i>, {ds.extent.toLowerCase()}</p>
      <p>{ds.summary}</p>
      <details>
        <summary>How to read this data, and how to cite it</summary>
        {ds.caveats.map((c) => <p key={c}>{c}</p>)}
        <p>{ds.citation} <a href={`https://doi.org/${ds.doi}`} target="_blank" rel="noreferrer">doi:{ds.doi}</a></p>
        <p>License: {ds.licenseUrl ? <a href={ds.licenseUrl} target="_blank" rel="noreferrer">{ds.license}</a> : ds.license}.</p>
      </details>
    </div>
  );
}

function Presets({ ds, active, onPick }: { ds: Dataset; active: number; onPick: (k: number) => void }) {
  return (
    <div className="presets">
      <h2>Views</h2>
      <ul>
        {ds.presets.map((p, k) => (
          <li key={p.title}>
            <button type="button" aria-pressed={k === active} onClick={() => onPick(k)}>
              <b>{p.title}</b>
              {p.note && <span>{p.note}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const KindLegend = () => (
  <ul className="legend" aria-label="Colors in the 3D view">
    {Object.entries(KIND_COLOR).map(([k, c]) => (
      <li key={k}><i style={{ background: c }} />{k}s</li>
    ))}
  </ul>
);

const PAGE = 100;
const cells = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "cell" : "cells"}`;

function NeuronList({ ds, nodes }: { ds: Dataset; nodes: Nodes }) {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [group, setGroup] = useState(0);
  const [nt, setNt] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const late = useDeferredValue(query);
  const q = params.get("q");
  useEffect(() => {
    if (q !== null) setQuery(q);
  }, [q]);
  useEffect(() => setLimit(PAGE), [late, group, nt]);
  const { hits, total, exact } = useMemo(() => search(nodes, { query: late, group, nt }, limit), [nodes, late, group, nt, limit]);
  return (
    <div className="finder">
      <label className="field">
        <span>Find a neuron</span>
        <input
          type="search"
          value={query}
          placeholder={ds.slugIsName ? "AVAL, RMD, VA05" : "DNp01, Kenyon, or a body id"}
          onChange={(e) => {
            setQuery(e.target.value);
            if (q !== null) setParams({}, { replace: true });
          }}
        />
      </label>
      <div className="fields">
        <label className="field">
          <span>Group</span>
          <select value={group} onChange={(e) => setGroup(Number(e.target.value))}>
            <option value={0}>All neurons</option>
            {nodes.group.names.map((g, k) => k > 0 && <option key={g} value={k}>{g}</option>)}
          </select>
        </label>
        {nodes.nt && (
          <label className="field">
            <span>Transmitter</span>
            <select value={nt} onChange={(e) => setNt(Number(e.target.value))}>
              <option value={0}>Any</option>
              {nodes.nt.names.map((g, k) => k > 0 && <option key={g} value={k}>{g}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="muted" aria-live="polite">
        {total === 0
          ? "No match. Try a shorter name, or clear the filters."
          : exact > 0 && exact < total
            ? `${cells(exact)} named exactly “${late.trim()}”, then ${cells(total - exact)} with a similar name`
            : cells(total)}
      </p>
      <ul className="cells">
        {hits.map((i) => (
          <li key={i}>
            <Link to={`/d/${ds.id}/${slug(nodes, i, ds.slugIsName)}`}>
              <b>{title(nodes, i)}</b>
              <span>{[text(nodes.sub, i).replaceAll("_", " ") || text(nodes.group, i), text(nodes.side, i), text(nodes.nt, i)].filter(Boolean).join(", ")}</span>
            </Link>
          </li>
        ))}
      </ul>
      {total > hits.length && (
        <button type="button" className="quiet" onClick={() => setLimit(limit + PAGE * 4)}>Show more</button>
      )}
    </div>
  );
}
