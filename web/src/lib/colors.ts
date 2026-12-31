// Named after the interference colours of ultrathin sections: gold, violet, green.
export const GOLD = "#c98a00";
export const VIOLET = "#6b3fb5";
export const GREEN = "#0f8a6a";
export const INK = "#1f1c3d";
export const GREY = "#8a90a6";

/** Tells neighbouring cells apart in example views. The colors carry no meaning. */
export const CELL_COLORS = ["#6b3fb5", "#c98a00", "#0f8a6a", "#2b6fc4", "#b8455a", "#7a8a1e", "#9a5fc9", "#a8602a", "#2d9aa6", "#55587a", "#d0709a", "#4d7a4a"];

export const CHANNEL_COLOR = { in: VIOLET, out: GOLD, gap: GREEN } as const;

export const KIND_COLOR: Record<string, string> = {
  "Sensory neuron": GREEN,
  Interneuron: VIOLET,
  "Motor neuron": GOLD,
  "Other neuron": GREY,
};

export const DATASET_COLOR: Record<string, string> = {
  "worm-hermaphrodite": GOLD,
  "worm-male": GREEN,
  "fly-male": VIOLET,
};
