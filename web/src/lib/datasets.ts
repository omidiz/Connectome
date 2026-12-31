import humanPresets from "./human-presets.json";
import mousePresets from "./mouse-presets.json";

export interface Preset {
  title: string;
  note?: string;
  /** Cell types resolved against the dataset's own neuron list. */
  types?: string[];
  segments?: string[];
  position?: number[];
  scale?: number;
  orientation?: number[];
}

export interface Dataset {
  id: string;
  species: string;
  common: string;
  title: string;
  extent: string;
  summary: string;
  neuronCount: string;
  /** What the site can do with it. */
  graph: "neuron" | "none";
  list: boolean;
  viewer: boolean;
  slugIsName: boolean;
  channels: { id: "in" | "out" | "gap"; label: string }[];
  unit: string;
  minWeights: number[];
  caveats: string[];
  citation: string;
  doi: string;
  source: { label: string; url: string };
  license: string;
  licenseUrl?: string;
  /** Kept on screen next to the 3D view. */
  credit: string;
  external?: { label: string; url: (id: string) => string };
  presets: Preset[];
}

const CHEMICAL: Dataset["channels"] = [
  { id: "in", label: "Inputs" },
  { id: "out", label: "Outputs" },
];

const COOK = {
  citation:
    "Cook SJ, Jarrell TA, Brittin CA, et al. Whole-animal connectomes of both Caenorhabditis elegans sexes. Nature 571, 63–71 (2019).",
  doi: "10.1038/s41586-019-1352-7",
  source: { label: "WormWiring", url: "https://wormwiring.org" },
  license: "The authors publish these tables without a stated data license",
  credit: "Connections: Cook et al. 2019, WormWiring",
};

const WORM_CAVEAT =
  "Weights are the number of EM sections a contact spans, so they grow with both the number and the size of synapses. Gaps in the imaged animals were filled from repeated regions elsewhere.";

export const DATASETS: Dataset[] = [
  {
    id: "worm-hermaphrodite",
    species: "Caenorhabditis elegans",
    common: "Roundworm, hermaphrodite",
    title: "Worm, hermaphrodite",
    extent: "Whole animal",
    summary: "Every neuron of the adult hermaphrodite, with chemical synapses and gap junctions, down to the muscles.",
    neuronCount: "302",
    graph: "neuron",
    list: true,
    viewer: true,
    slugIsName: true,
    channels: [...CHEMICAL, { id: "gap", label: "Gap junctions" }],
    unit: "sections",
    minWeights: [1, 2, 5, 10, 20],
    caveats: [
      WORM_CAVEAT,
      "The 3D shapes are a reference model from OpenWorm. They were not traced in the electron micrographs that the connections come from.",
    ],
    ...COOK,
    credit: "Shapes: OpenWorm c302. Connections: Cook et al. 2019, WormWiring",
    presets: [],
  },
  {
    id: "worm-male",
    species: "Caenorhabditis elegans",
    common: "Roundworm, male",
    title: "Worm, male",
    extent: "Whole animal",
    summary: "The adult male, including the 91 neurons that only males have, most of them in the mating circuits of the tail.",
    neuronCount: "385",
    graph: "neuron",
    list: true,
    viewer: false,
    slugIsName: true,
    channels: [...CHEMICAL, { id: "gap", label: "Gap junctions" }],
    unit: "sections",
    minWeights: [1, 2, 5, 10, 20],
    caveats: [WORM_CAVEAT, "No open set of male neuron shapes was found, so this dataset has no 3D view."],
    ...COOK,
    presets: [],
  },
  {
    id: "fly-male",
    species: "Drosophila melanogaster",
    common: "Fruit fly, adult male",
    title: "Fly, male",
    extent: "Brain and nerve cord",
    summary: "The complete central nervous system of one adult male, so circuits can be followed from the eye to the leg.",
    neuronCount: "166,694",
    graph: "neuron",
    list: true,
    viewer: true,
    slugIsName: false,
    channels: CHEMICAL,
    unit: "synapses",
    minWeights: [5, 10, 20, 50, 100],
    caveats: [
      "Connections of fewer than 5 synapses are left out, because many of them are detection errors.",
      "Transmitters are predicted from the images. They come from release v1.0, everything else from v1.0.1.",
    ],
    citation:
      "Berg et al. Sexual dimorphism in the complete Drosophila male central nervous system connectome. Cell (2026). Data release v1.0.1.",
    doi: "10.1016/j.cell.2026.08.015",
    source: { label: "Male CNS at Janelia", url: "https://male-cns.janelia.org" },
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    credit: "Male CNS v1.0.1, HHMI Janelia and collaborators, CC BY 4.0",
    presets: [
      { title: "Giant fibers", note: "Two descending neurons that trigger the escape jump", types: ["DNp01"] },
      { title: "Compass neurons", note: "EPG cells, which track heading", types: ["EPG"], position: [48000, 27000, 24000], scale: 65000, orientation: [0, 0, 0, 1] },
      { title: "Horizontal system", note: "Large motion-sensitive cells of the optic lobe", types: ["HSN", "HSE", "HSS"], position: [48000, 30000, 24000], scale: 85000, orientation: [0, 0, 0, 1] },
      { title: "Mushroom body APL and DPM", note: "One of each per side, covering the whole mushroom body", types: ["APL", "DPM"], position: [48000, 27000, 24000], scale: 65000, orientation: [0, 0, 0, 1] },
      { title: "Steering neurons", note: "DNa02, which runs from brain to nerve cord", types: ["DNa02"] },
    ],
  },
  {
    id: "fly-female",
    species: "Drosophila melanogaster",
    common: "Fruit fly, adult female",
    title: "Fly, female",
    extent: "Whole brain",
    summary: "The FlyWire brain. Search its annotated neurons and view their shapes; connections are not included yet.",
    neuronCount: "139,248",
    graph: "none",
    list: true,
    viewer: true,
    slugIsName: false,
    channels: [],
    unit: "synapses",
    minWeights: [],
    caveats: ["Transmitters are predicted from the images."],
    citation:
      "Dorkenwald S, Matsliah A, Sterling AR, et al. Neuronal wiring diagram of an adult brain. Nature 634, 124–138 (2024). Annotations: Schlegel P, Yin Y, Bates AS, et al. Nature 634, 139–152 (2024).",
    doi: "10.1038/s41586-024-07558-y",
    source: { label: "FlyWire", url: "https://flywire.ai" },
    license: "CC BY-NC 4.0, non-commercial use only",
    licenseUrl: "https://creativecommons.org/licenses/by-nc/4.0/",
    credit: "FlyWire v783, CC BY-NC 4.0",
    external: { label: "Open in Codex", url: (id) => `https://codex.flywire.ai/app/cell_details?root_id=${id}` },
    presets: [
      { title: "Giant fibers", note: "Two descending neurons that trigger the escape jump", types: ["DNp01"] },
      { title: "Compass neurons", note: "EPG cells, which track heading", types: ["EPG"] },
      { title: "Horizontal system", note: "Large motion-sensitive cells of the optic lobe", types: ["HSN", "HSE", "HSS"] },
      { title: "Mushroom body APL and DPM", note: "One of each per side, covering the whole mushroom body", types: ["APL", "DPM"] },
    ],
  },
  {
    id: "mouse-cortex",
    species: "Mus musculus",
    common: "Mouse",
    title: "Mouse visual cortex",
    extent: "About one cubic millimeter of cortex",
    summary: "A block of visual cortex from the MICrONS program. This is tissue from one region, not a whole brain.",
    neuronCount: "Region only",
    graph: "none",
    list: false,
    viewer: true,
    slugIsName: false,
    channels: [],
    unit: "synapses",
    minWeights: [],
    caveats: ["These cells were picked by the MICrONS team for their gallery. They are examples, not a sample."],
    citation:
      "The MICrONS Consortium. Functional connectomics spanning multiple areas of mouse visual cortex. Nature 640, 435–447 (2025).",
    doi: "10.1038/s41586-025-08790-w",
    source: { label: "MICrONS Explorer", url: "https://www.microns-explorer.org" },
    license: "Shown under the MICrONS citation policy",
    licenseUrl: "https://www.microns-explorer.org/citation-policy",
    credit: "MICrONS Consortium 2025, www.microns-explorer.org",
    presets: mousePresets.map((p) => ({
      ...p,
      note: p.total > p.segments.length ? `${p.segments.length} of the ${p.total} cells in the original scene` : undefined,
    })),
  },
  {
    id: "human-cortex",
    species: "Homo sapiens",
    common: "Human",
    title: "Human temporal cortex",
    extent: "About one cubic millimeter of cortex",
    summary: "The H01 sample of human temporal cortex. This is tissue from one region, not a whole brain.",
    neuronCount: "Region only",
    graph: "none",
    list: false,
    viewer: true,
    slugIsName: false,
    channels: [],
    unit: "synapses",
    minWeights: [],
    caveats: [
      "The segmentation is automatic and only partly proofread, so shapes can be cut short or merged.",
      "Each view shows the cells with the most detected input synapses among those the release gives that label.",
    ],
    citation:
      "Shapson-Coe A, Januszewski M, Berger DR, et al. A petavoxel fragment of human cerebral cortex reconstructed at nanoscale resolution. Science 384, eadk4858 (2024).",
    doi: "10.1126/science.adk4858",
    source: { label: "H01 release", url: "https://h01-release.storage.googleapis.com/landing.html" },
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    credit: "H01, Lichtman Lab and Google Research, CC BY 4.0",
    presets: humanPresets.map((p) => ({
      ...p,
      note: `${p.segments.length} of ${p.total.toLocaleString("en")} cells with this label`,
    })),
  },
];

export const datasetById = (id: string | undefined) => DATASETS.find((d) => d.id === id);
