// Builds the Neuroglancer state for each dataset.
import type { Dataset } from "./datasets";

export const GROUND = "#eef1f5";

export interface Shape {
  id: string;
  color?: string;
}

export interface Camera {
  position?: number[];
  scale?: number;
  orientation?: number[];
}

export interface Scene {
  shapes: Shape[];
  surface: boolean;
  sections: boolean;
  camera?: Camera;
}

type Layer = Record<string, unknown>;

interface Source {
  voxel: [number, number, number]; // nanometres
  home: Required<Camera>;
  image?: string;
  segmentation: string | (() => string);
  skeletons: boolean;
  meshes: boolean;
  context?: Layer[];
}

const pre = (url: string) => `precomputed://${url}`;

const shell = (name: string, url: string, segments: string[]): Layer => ({
  type: "segmentation",
  name,
  source: { url: pre(url), subsources: { default: false, mesh: true }, enableDefaultSubsources: false },
  segments,
  objectAlpha: 0.12,
  meshSilhouetteRendering: 3,
  segmentDefaultColor: "#7d86a0",
  pick: false,
});

/** Seen from the front and above, so that brain and nerve cord are both visible. */
const TILTED = [0.5, 0, 0, 0.866];

const SOURCES: Record<string, Source> = {
  "worm-hermaphrodite": {
    voxel: [1, 1, 1],
    home: { position: [0, 49000, 0], scale: 760000, orientation: [-0.5, -0.5, 0.5, 0.5] },
    segmentation: () => pre(`${window.location.origin}/data/worm-hermaphrodite/skeletons`),
    skeletons: true,
    meshes: false,
    context: [
      {
        type: "segmentation",
        name: "whole nervous system",
        source: () => pre(`${window.location.origin}/data/worm-hermaphrodite/skeletons`),
        segments: Array.from({ length: 302 }, (_, i) => String(i + 1)),
        segmentDefaultColor: "#d3d9e4",
        skeletonRendering: { mode3d: "lines", lineWidth3d: 1 },
        pick: false,
      },
    ],
  },
  "fly-male": {
    voxel: [8, 8, 8],
    home: { position: [48000, 34000, 62000], scale: 150000, orientation: TILTED },
    image: pre("gs://flyem-male-cns/em/em-clahe-jpeg"),
    segmentation: pre("gs://flyem-male-cns/v1.0.1/segmentation"),
    skeletons: true,
    meshes: true,
    context: [
      shell("brain outline", "gs://flyem-male-cns/rois/fullbrain-major-shells", ["1", "2", "3"]),
      shell("nerve cord outline", "gs://flyem-male-cns/rois/vnc-neuropil-shell-v2", ["1"]),
    ],
  },
  "fly-female": {
    voxel: [4, 4, 40],
    home: { position: [132000, 55000, 3500], scale: 150000, orientation: [0, 0, 0, 1] },
    image: pre("https://bossdb-open-data.s3.amazonaws.com/flywire/fafbv14"),
    segmentation: pre("gs://flywire_v141_m783"),
    skeletons: true,
    meshes: true,
    context: [shell("brain outline", "gs://flywire_neuropil_meshes/whole_neuropil/brain_mesh_v3", ["1"])],
  },
  "mouse-cortex": {
    voxel: [4, 4, 40],
    home: { position: [240000, 180000, 21000], scale: 280000, orientation: [0, 0, 0, 1] },
    image: pre("https://bossdb-open-data.s3.amazonaws.com/iarpa_microns/minnie/minnie65/em"),
    segmentation: pre("gs://iarpa_microns/minnie/minnie65/seg_m1300"),
    skeletons: false,
    meshes: true,
  },
  "human-cortex": {
    voxel: [8, 8, 33],
    home: { position: [240000, 180000, 2600], scale: 380000, orientation: [0, 0, 0, 1] },
    image: pre("gs://h01-release/data/20210601/4nm_raw"),
    segmentation: pre("gs://h01-release/data/20210601/c3"),
    skeletons: true,
    meshes: true,
  },
};

export const canShowSurface = (ds: string) => SOURCES[ds]?.meshes && SOURCES[ds]?.skeletons;
export const canShowSections = (ds: string) => Boolean(SOURCES[ds]?.image);

/** Address of a small file that proves the publisher's server is reachable. */
export function probeUrl(ds: string): string | null {
  const s = SOURCES[ds]?.segmentation;
  if (typeof s !== "string") return null;
  const m = s.match(/^precomputed:\/\/gs:\/\/([^/]+)\/?(.*)$/);
  if (!m) return null;
  const object = [m[2], "info"].filter(Boolean).join("/");
  return `https://storage.googleapis.com/storage/v1/b/${m[1]}/o/${encodeURIComponent(object)}?alt=media`;
}

export function buildState(ds: Dataset, scene: Scene): Record<string, unknown> {
  const s = SOURCES[ds.id];
  const cam = { ...s.home, ...scene.camera };
  const surface = s.meshes && (scene.surface || !s.skeletons);
  const layers: Layer[] = [];
  if (s.image && scene.sections) {
    layers.push({
      type: "image",
      name: "EM",
      source: { url: s.image, subsources: { default: true }, enableDefaultSubsources: false },
    });
  }
  const colored = scene.shapes.filter((x) => x.color);
  layers.push({
    type: "segmentation",
    name: "neurons",
    source: s.image
      ? {
          url: typeof s.segmentation === "string" ? s.segmentation : s.segmentation(),
          subsources: { default: scene.sections, mesh: surface, skeletons: !surface },
          enableDefaultSubsources: false,
        }
      : typeof s.segmentation === "string" ? s.segmentation : s.segmentation(),
    segments: scene.shapes.map((x) => x.id),
    segmentColors: Object.fromEntries(colored.map((x) => [x.id, x.color])),
    skeletonRendering: { mode2d: "lines_and_points", mode3d: "lines", lineWidth3d: scene.shapes.length > 60 ? 1.5 : 2.5 },
    selectedAlpha: 0.35,
    notSelectedAlpha: 0,
  });
  const shown = new Set(scene.shapes.map((x) => x.id));
  for (const c of s.context ?? []) {
    // Worm context uses the same shapes; drawing one twice would hide the highlighted copy.
    const own = typeof c.source === "function";
    layers.push({
      ...c,
      source: own ? (c.source as () => string)() : c.source,
      segments: own ? (c.segments as string[]).filter((x) => !shown.has(x)) : c.segments,
    });
  }
  return {
    dimensions: Object.fromEntries(["x", "y", "z"].map((k, i) => [k, [s.voxel[i] * 1e-9, "m"]])),
    position: cam.position,
    projectionScale: cam.scale,
    projectionOrientation: cam.orientation,
    crossSectionScale: 4,
    projectionBackgroundColor: GROUND,
    crossSectionBackgroundColor: GROUND,
    showAxisLines: false,
    showSlices: false,
    showScaleBar: true,
    layout: scene.sections ? { type: "xy-3d", orthographicProjection: false } : { type: "3d", orthographicProjection: true },
    layers,
  };
}

export const standaloneUrl = (ds: Dataset, scene: Scene) =>
  `/viewer/index.html#!${encodeURIComponent(JSON.stringify(buildState(ds, scene)))}`;
