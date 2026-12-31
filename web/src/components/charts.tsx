import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Stats } from "../lib/data";

export interface Series {
  id: string;
  label: string;
  color: string;
  stats: Stats;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width));
    o.observe(ref.current!);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

const log = (d0: number, d1: number, r0: number, r1: number) => {
  const [a, b] = [Math.log10(d0), Math.log10(d1)];
  return Object.assign((v: number) => r0 + ((Math.log10(v) - a) / (b - a)) * (r1 - r0), {
    invert: (p: number) => 10 ** (a + ((p - r0) / (r1 - r0)) * (b - a)),
  });
};

const short = (v: number) => (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toPrecision(2));
const share = (v: number) => {
  const p = 100 * v;
  return `${p >= 1 ? +p.toFixed(1) : +p.toPrecision(2)}%`;
};

const Legend = ({ series, line }: { series: Series[]; line?: boolean }) => (
  <ul className="legend">
    {series.map((s) => <li key={s.id}><i className={line ? "line" : ""} style={{ background: s.color }} />{s.label}</li>)}
  </ul>
);

function Tip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  return <div className="tip" style={x > w / 2 ? { right: w - x + 14, top: y } : { left: x + 14, top: y }}>{children}</div>;
}

const Table = ({ head, rows }: { head: string[]; rows: (string | number)[][] }) => (
  <details className="chart-table">
    <summary>Show the numbers</summary>
    <div className="scroll">
      <table className="stats">
        <thead><tr>{head.map((h, k) => <th key={h} className={k ? "num" : ""}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r[0]}>{r.map((c, k) => (k ? <td key={k} className="num">{c}</td> : <th key={k} scope="row">{c}</th>))}</tr>)}
        </tbody>
      </table>
    </div>
  </details>
);

// ---- share of neurons with at least x partners -------------------------------------

/** Share of neurons with at least `x` times the mean number of partners. */
function shareAt(s: Series, dir: "inDegree" | "outDegree", x: number): number {
  const k = x * s.stats.meanPartners;
  const pts = s.stats[dir];
  if (k > pts[pts.length - 1][0]) return 0;
  let i = pts.findIndex((p) => p[0] >= k);
  if (i <= 0) return pts[0][1];
  const [x0, y0] = pts[i - 1];
  const [x1, y1] = pts[i];
  const t = (Math.log(k) - Math.log(x0)) / (Math.log(x1) - Math.log(x0));
  return y1 === 0 ? 0 : Math.exp(Math.log(y0) + t * (Math.log(y1) - Math.log(y0)));
}

export function PartnerPlot({ series, dir }: { series: Series[]; dir: "inDegree" | "outDegree" }) {
  const [ref, w] = useWidth();
  const [hx, setHx] = useState<number | null>(null);
  const h = 340;
  const m = { l: 62, r: 16, t: 10, b: 46 };
  const x = log(0.1, 200, m.l, w - m.r);
  const y = log(1, 3e-6, m.t, h - m.b);
  const ticks = [0.1, 1, 10, 100];
  const move = (px: number) => setHx(px >= m.l && px <= w - m.r ? px : null);
  return (
    <div className="chart" ref={ref}>
      <Legend series={series} line />
      <svg
        width={w} height={h} role="img" tabIndex={0}
        aria-label="Share of neurons by number of partners, for three networks. The numbers are in the table below."
        onPointerMove={(e) => move(e.clientX - e.currentTarget.getBoundingClientRect().left)}
        onPointerLeave={() => setHx(null)}
        onBlur={() => setHx(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          move((hx ?? x(1)) + (e.key === "ArrowLeft" ? -12 : 12));
        }}
      >
        {[1, 0.1, 0.01, 0.001, 1e-4, 1e-5].map((v) => (
          <g key={v}>
            <line className="grid" x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />
            <text x={m.l - 8} y={y(v) + 4} textAnchor="end">{share(v)}</text>
          </g>
        ))}
        {ticks.map((v) => <text key={v} x={x(v)} y={h - m.b + 20} textAnchor="middle">{v}</text>)}
        <text x={(m.l + w - m.r) / 2} y={h - 6} textAnchor="middle">Partners, as a multiple of the network’s mean</text>
        {series.map((s) => (
          <path
            key={s.id} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            d={s.stats[dir]
              .map(([k, v]) => [k / s.stats.meanPartners, v])
              .filter(([k, v]) => v > 0 && k >= 0.1)
              .map(([k, v], i) => `${i ? "L" : "M"}${x(k).toFixed(1)},${y(v).toFixed(1)}`)
              .join("")}
          />
        ))}
        {hx !== null && <line className="cross" x1={hx} x2={hx} y1={m.t} y2={h - m.b} />}
        {hx !== null && series.map((s) => {
          const v = shareAt(s, dir, x.invert(hx));
          return v > 0 && <circle key={s.id} cx={hx} cy={y(v)} r={4.5} fill={s.color} className="ring" />;
        })}
      </svg>
      {hx !== null && (
        <Tip x={hx} y={60} w={w}>
          <div>At least {short(x.invert(hx))} times the mean</div>
          {series.map((s) => (
            <div key={s.id}><i style={{ background: s.color }} /><b>{share(shareAt(s, dir, x.invert(hx)))}</b> {s.label}, {Math.round(x.invert(hx) * s.stats.meanPartners).toLocaleString("en")} partners</div>
          ))}
        </Tip>
      )}
      <Table
        head={["Multiple of the mean", ...series.map((s) => s.label)]}
        rows={[0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100].map((v) => [v, ...series.map((s) => share(shareAt(s, dir, v)))])}
      />
    </div>
  );
}

// ---- observed against random --------------------------------------------------------

interface Panel {
  title: string;
  real: (s: Stats) => number;
  random: (s: Stats) => number;
}

export function ObservedPlot({ series, panels }: { series: Series[]; panels: Panel[] }) {
  const [ref, w] = useWidth();
  const [tip, setTip] = useState<{ p: number; k: number } | null>(null);
  const two = w > 640;
  const pw = two ? (w - 32) / 2 : w;
  const m = { l: 128, r: 20, t: 8, b: 26 };
  const h = m.t + series.length * 38 + m.b;
  const x = log(0.001, 1, m.l, pw - m.r);
  return (
    <div className="chart" ref={ref}>
      <div className="panels">
        {panels.map((p, pi) => (
          <div key={p.title} style={{ width: pw, position: "relative" }}>
            <h3>{p.title}</h3>
            <svg width={pw} height={h} role="img" aria-label={`${p.title}. The numbers are in the table below.`}>
              {[0.001, 0.01, 0.1, 1].map((v) => (
                <g key={v}>
                  <line className="grid" x1={x(v)} x2={x(v)} y1={m.t} y2={h - m.b} />
                  <text x={x(v)} y={h - 6} textAnchor="middle">{share(v)}</text>
                </g>
              ))}
              {series.map((s, k) => {
                const cy = m.t + 19 + k * 38;
                const [a, b] = [x(p.random(s.stats)), x(p.real(s.stats))];
                const on = () => setTip({ p: pi, k });
                return (
                  <g key={s.id} tabIndex={0} onPointerEnter={on} onPointerLeave={() => setTip(null)} onFocus={on} onBlur={() => setTip(null)}
                    aria-label={`${s.label}: ${share(p.real(s.stats))}, random ${share(p.random(s.stats))}`}>
                    <rect x={0} y={cy - 19} width={pw} height={38} fill="transparent" />
                    <text x={m.l - 12} y={cy + 4} textAnchor="end" className="name">{s.label.replace(", hermaphrodite", ", herm.")}</text>
                    <line x1={a} x2={b} y1={cy} y2={cy} stroke={s.color} strokeWidth={2} opacity={0.45} />
                    <circle cx={a} cy={cy} r={5} fill="var(--ground)" stroke={s.color} strokeWidth={2} />
                    <circle cx={b} cy={cy} r={6} fill={s.color} className="ring" />
                  </g>
                );
              })}
            </svg>
            {tip?.p === pi && (
              <Tip x={x(p.random(series[tip.k].stats))} y={30 + tip.k * 38 + 50} w={pw}>
                <div><b>{share(p.real(series[tip.k].stats))}</b> in the real network</div>
                <div><b>{share(p.random(series[tip.k].stats))}</b> with random wiring</div>
              </Tip>
            )}
          </div>
        ))}
      </div>
      <Table
        head={["Measure", ...series.map((s) => s.label)]}
        rows={panels.flatMap((p) => [
          [p.title, ...series.map((s) => share(p.real(s.stats)))],
          [`${p.title}, random`, ...series.map((s) => share(p.random(s.stats)))],
        ])}
      />
    </div>
  );
}

// ---- three-neuron circuits ----------------------------------------------------------

type Arc = [number, number];
const TRIADS: Record<string, { name: string; arcs: Arc[] }> = {
  "030T": { name: "Feed-forward", arcs: [[0, 1], [0, 2], [1, 2]] },
  "030C": { name: "Cycle", arcs: [[0, 1], [1, 2], [2, 0]] },
  "120D": { name: "One drives a mutual pair", arcs: [[0, 1], [0, 2], [1, 2], [2, 1]] },
  "120U": { name: "Mutual pair drives one", arcs: [[1, 0], [2, 0], [1, 2], [2, 1]] },
  "120C": { name: "Chain with a mutual pair", arcs: [[1, 0], [0, 2], [1, 2], [2, 1]] },
  "210": { name: "Two mutual pairs", arcs: [[1, 2], [0, 1], [1, 0], [0, 2], [2, 0]] },
  "300": { name: "All mutual", arcs: [[0, 1], [1, 0], [0, 2], [2, 0], [1, 2], [2, 1]] },
};
const TRIAD_ORDER = ["030T", "030C", "120D", "120U", "120C", "210", "300"]; // numeric keys would sort first
const CORNERS = [[14, 5], [4, 24], [24, 24]];

function Glyph({ arcs }: { arcs: Arc[] }) {
  return (
    <g className="glyph">
      {arcs.map(([a, b]) => {
        const [x0, y0] = CORNERS[a];
        const [x1, y1] = CORNERS[b];
        const len = Math.hypot(x1 - x0, y1 - y0);
        const [ux, uy] = [(x1 - x0) / len, (y1 - y0) / len];
        const [tx, ty] = [x1 - ux * 3.5, y1 - uy * 3.5];
        return (
          <g key={`${a}${b}`}>
            <line x1={x0} y1={y0} x2={tx} y2={ty} />
            <path d={`M${tx},${ty}L${tx - ux * 5 - uy * 2.6},${ty - uy * 5 + ux * 2.6}L${tx - ux * 5 + uy * 2.6},${ty - uy * 5 - ux * 2.6}Z`} />
          </g>
        );
      })}
      {CORNERS.map(([x, y]) => <circle key={x} cx={x} cy={y} r={2.6} />)}
    </g>
  );
}

export function MotifPlot({ series }: { series: Series[] }) {
  const [ref, w] = useWidth();
  const [tip, setTip] = useState<number | null>(null);
  const ids = TRIAD_ORDER;
  const narrow = w < 560;
  const m = { l: narrow ? 84 : 250, r: 20, t: 26, b: 44 };
  const row = 42;
  const h = m.t + ids.length * row + m.b;
  const x = log(0.5, 40, m.l, w - m.r);
  const at = (s: Series, id: string) => s.stats.motifs.find((q) => q.id === id)!;
  return (
    <div className="chart" ref={ref}>
      <Legend series={series} />
      <div style={{ position: "relative" }}>
        <svg width={w} height={h} role="img" aria-label="Ratio of observed to expected circuits. The numbers are in the table below.">
          {[0.5, 1, 2, 5, 10, 20, 40].map((v) => (
            <g key={v}>
              {v !== 1 && <line className="grid" x1={x(v)} x2={x(v)} y1={m.t} y2={h - m.b} />}
              <text x={x(v)} y={h - m.b + 18} textAnchor="middle">{v}×</text>
            </g>
          ))}
          <line className="ref" x1={x(1)} x2={x(1)} y1={m.t} y2={h - m.b} />
          <text x={x(1)} y={m.t - 10} textAnchor="middle">Same as random, 1×</text>
          <text x={(m.l + w - m.r) / 2} y={h - 4} textAnchor="middle">Times as frequent as in randomized networks</text>
          {ids.map((id, k) => {
            const cy = m.t + row * k + row / 2;
            return (
              <g key={id} tabIndex={0} onPointerEnter={() => setTip(k)} onPointerLeave={() => setTip(null)} onFocus={() => setTip(k)} onBlur={() => setTip(null)}
                aria-label={`${TRIADS[id].name}: ${series.map((s) => `${s.label} ${short(at(s, id).ratio ?? 0)}`).join(", ")}`}>
                <rect x={0} y={cy - row / 2} width={w} height={row} fill={tip === k ? "var(--wash)" : "transparent"} />
                <g transform={`translate(0 ${cy - 15})`}><Glyph arcs={TRIADS[id].arcs} /></g>
                {!narrow && <text x={38} y={cy + 4} className="name">{TRIADS[id].name}</text>}
                <text x={m.l - 14} y={cy + 4} textAnchor="end">{id}</text>
                {series.map((s) => {
                  const r = at(s, id).ratio;
                  return r && <circle key={s.id} cx={x(r)} cy={cy} r={6} fill={s.color} className="ring" />;
                })}
              </g>
            );
          })}
        </svg>
        {tip !== null && (
          <Tip x={w * 0.42} y={m.t + row * tip + row} w={w}>
            <div>{TRIADS[ids[tip]].name}</div>
            {series.map((s) => {
              const q = at(s, ids[tip]);
              return (
                <div key={s.id}><i style={{ background: s.color }} /><b>{short(q.ratio ?? 0)}×</b> {s.label}, {q.count.toLocaleString("en")} found, {Math.round(q.expected).toLocaleString("en")} expected</div>
              );
            })}
          </Tip>
        )}
      </div>
      <Table
        head={["Circuit", ...series.flatMap((s) => [`${s.label}: found`, "expected", "ratio"])].map((c, k) => (k && k % 3 !== 1 ? `${c}${"\u200b".repeat(k)}` : c))}
        rows={ids.map((id) => [
          `${TRIADS[id].name} (${id})`,
          ...series.flatMap((s) => {
            const q = at(s, id);
            return [q.count.toLocaleString("en"), Math.round(q.expected).toLocaleString("en"), short(q.ratio ?? 0)];
          }),
        ])}
      />
    </div>
  );
}
