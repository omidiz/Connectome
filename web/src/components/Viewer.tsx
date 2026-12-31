import { useEffect, useRef, useState } from "react";
import type { Dataset } from "../lib/datasets";
import { useLoad } from "../lib/hooks";
import { buildState, probeUrl, standaloneUrl, type Scene } from "../lib/viewer";

interface NgState {
  restoreState(s: unknown): void;
  toJSON(): Record<string, unknown>;
}
type NgWindow = Window & { viewer?: { state: NgState; isReady(): boolean } };

// Positions and scales are counted in the units of `dimensions`, so that travels with them.
const CAMERA_KEYS = ["dimensions", "position", "projectionScale", "projectionOrientation", "crossSectionScale", "crossSectionOrientation"];

/**
 * The 3D view. `focus` names what the camera points at: while it stays the same,
 * the person's own rotation and zoom survive changes to the scene.
 */
export function Viewer({ ds, scene, focus }: { ds: Dataset; scene: Scene; focus: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(true);
  const shown = useRef("");

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === frame.current?.contentWindow && e.data?.type === "viewer-ready") {
        setReady(true);
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);

  useEffect(() => {
    const viewer = (frame.current?.contentWindow as NgWindow | null)?.viewer;
    if (!ready || !viewer) return;
    const next = buildState(ds, scene);
    if (shown.current === focus) {
      const now = viewer.state.toJSON();
      for (const k of CAMERA_KEYS) if (now[k] !== undefined) next[k] = now[k];
    }
    shown.current = focus;
    viewer.state.restoreState(next);
    setBusy(true);
    const started = Date.now();
    const timer = setInterval(() => {
      // Layers take a moment to register, so an immediate "ready" means nothing yet.
      if (Date.now() - started > 700 && viewer.isReady()) {
        setBusy(false);
        clearInterval(timer);
      }
    }, 300);
    return () => clearInterval(timer);
  }, [ready, ds, scene, focus]);

  const probe = probeUrl(ds.id);
  const reachable = useLoad(probe, async () => {
    const r = await fetch(probe!);
    if (!r.ok) throw new Error(String(r.status));
    return true;
  });

  return (
    <div className="stage">
      <iframe ref={frame} src="/viewer/index.html" title={`3D view of ${ds.title}`} />
      {(!ready || busy) && !reachable.error && (
        <p className="stage-note" role="status">{ready ? "Loading shapes…" : "Starting the 3D view…"}</p>
      )}
      {reachable.error && (
        <p className="stage-note stage-warn" role="alert">
          The server that hosts these shapes is not answering. Partners and statistics still work. Try the 3D view again later.
        </p>
      )}
      <div className="stage-foot">
        <span>
          {ds.credit}. <a href={ds.source.url} target="_blank" rel="noreferrer">Source</a>
        </span>
        <a href={standaloneUrl(ds, scene)} target="_blank" rel="noreferrer">Open full viewer</a>
      </div>
    </div>
  );
}
