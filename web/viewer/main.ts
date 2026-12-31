// A build of Neuroglancer that reads only the precomputed format from public
// buckets and from this site. The atlas page around it sets `viewer.state`.
import "neuroglancer/unstable/util/polyfills.js";
import "neuroglancer/unstable/layer/enabled_frontend_modules.js";
import "neuroglancer/unstable/datasource/enabled_frontend_modules.js";
import "neuroglancer/unstable/kvstore/enabled_frontend_modules.js";
import { setupDefaultViewer } from "neuroglancer/unstable/ui/default_viewer_setup.js";
import "./viewer.css";

const embedded = window.parent !== window;

if (embedded) document.documentElement.classList.add("embedded");

setupDefaultViewer({
  showLayerDialog: false,
  ...(embedded && {
    showUIControls: false,
    showPanelBorders: false,
    showLayerPanel: false,
  }),
});

if (embedded) window.parent.postMessage({ type: "viewer-ready" }, window.location.origin);
