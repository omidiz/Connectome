import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GREY, INK, KIND_COLOR } from "../lib/colors";
import { loadJson } from "../lib/data";
import { useLoad } from "../lib/hooks";

interface Drawing {
  name: string[];
  kind: string[];
  lines: number[][]; // x1, y1, x2, y2 in 0.1 um
}

const PAD = 90;
const REACH = 9; // pixels

/** Side view of all 302 neurons, drawn from the same shapes as the 3D view. */
export function WormDrawing() {
  const { data } = useLoad("drawing", () => loadJson<Drawing>("worm-hermaphrodite/drawing.json"));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const el = canvas.current!.parentElement!;
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const box = useMemo(() => {
    if (!data) return null;
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const l of data.lines) {
      for (let k = 0; k < l.length; k += 2) {
        x0 = Math.min(x0, l[k]); x1 = Math.max(x1, l[k]);
        y0 = Math.min(y0, l[k + 1]); y1 = Math.max(y1, l[k + 1]);
      }
    }
    return { x0: x0 - PAD, y1: y1 + PAD, w: x1 - x0 + 2 * PAD, h: y1 - y0 + 2 * PAD };
  }, [data]);

  // On narrow screens the worm keeps a readable height and scrolls sideways.
  const scale = box && width ? Math.max(width / box.w, 150 / box.h) : 0;
  const w = box ? box.w * scale : 0;
  const h = box ? box.h * scale : 0;

  useEffect(() => {
    const c = canvas.current;
    if (!data || !box || !scale || !c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.lineCap = "round";
    const stroke = (i: number, color: string, size: number) => {
      const l = data.lines[i];
      g.strokeStyle = color;
      g.lineWidth = size;
      g.beginPath();
      for (let k = 0; k < l.length; k += 4) {
        g.moveTo((l[k] - box.x0) * scale, (box.y1 - l[k + 1]) * scale);
        g.lineTo((l[k + 2] - box.x0) * scale, (box.y1 - l[k + 3]) * scale);
      }
      g.stroke();
    };
    g.globalAlpha = hover ? 0.22 : 0.75;
    data.lines.forEach((_, i) => stroke(i, KIND_COLOR[data.kind[i]] ?? GREY, 1));
    if (hover) {
      g.globalAlpha = 1;
      stroke(hover.i, INK, 2.5);
    }
  }, [data, box, scale, w, h, hover]);

  const nearest = (px: number, py: number): number => {
    if (!data || !box) return -1;
    const x = px / scale + box.x0;
    const y = box.y1 - py / scale;
    let best = (REACH / scale) ** 2;
    let hit = -1;
    data.lines.forEach((l, i) => {
      for (let k = 0; k < l.length; k += 4) {
        const dx = l[k + 2] - l[k];
        const dy = l[k + 3] - l[k + 1];
        const t = Math.max(0, Math.min(1, ((x - l[k]) * dx + (y - l[k + 1]) * dy) / (dx * dx + dy * dy || 1)));
        const d = (l[k] + t * dx - x) ** 2 + (l[k + 1] + t * dy - y) ** 2;
        if (d < best) {
          best = d;
          hit = i;
        }
      }
    });
    return hit;
  };

  const at = (e: React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <figure className="worm">
      <div className="worm-scroll">
        <div className="worm-inner" style={{ width: w || "100%", height: h || 150 }}>
          <canvas
            ref={canvas}
            role="img"
            aria-label="Side view of the 302 neurons of the hermaphrodite worm. The same neurons are listed on the dataset page."
            style={{ width: w || "100%", height: h || 150, cursor: hover ? "pointer" : "default" }}
            onMouseMove={(e) => {
              const p = at(e);
              const i = nearest(p.x, p.y);
              setHover(i < 0 ? null : { i, ...p });
            }}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => {
              const p = at(e);
              const i = nearest(p.x, p.y);
              if (i >= 0 && data) navigate(`/d/worm-hermaphrodite/${data.name[i]}`);
            }}
          />
          {hover && data && (
            <div className="tip" style={{ left: Math.min(hover.x + 14, w - 150), top: hover.y + 14 }}>
              <b>{data.name[hover.i]}</b> {data.kind[hover.i].toLowerCase()}
            </div>
          )}
        </div>
      </div>
      <figcaption>
        <ul className="legend">
          {Object.entries(KIND_COLOR).map(([k, c]) => <li key={k}><i style={{ background: c }} />{k}s</li>)}
        </ul>
        {scale > 0 && (
          <span className="scalebar"><i style={{ width: 1000 * scale }} />100 µm</span>
        )}
      </figcaption>
    </figure>
  );
}
