// Written by scripts/build-subnet-logos.mjs; do not edit by hand. The subnets whose logo we keep a copy of, because the
// chain has none that opens, each with the block it registered at. The pictures are in subnetLogos.json (server only).
export const KEPT_LOGOS: ReadonlyMap<number, number> = new Map([
  [5, 2491604], // Hone
  [33, 2943950], // SN33
  [43, 3408582], // Graphite
  [52, 3989825], // Dojo
  [62, 4474225], // Ridges
  [101, 5481350], // Tag101
  [111, 5615562], // Claims
  [141, 9758504], // TensorArx
]);
