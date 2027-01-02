// All tunable numbers live here.
export const CONFIG = {
  mapScale: 10,        // 10 real metres = 1 game metre along the map (used from step 4)
  rocksPerChunk: 260,
  maxPixelRatio: 1.5,  // cap: high-DPI screens would otherwise draw far more pixels
  hazeColor: 0xa9c6e0,
  groundColor: 0xb59a74,
  shadowMapSize: 2048,
  loadRadius: 800,     // detailed terrain within this many metres of the car
  unloadRadius: 950,   // larger, so chunks on the border don't flicker
};
// TypeScript note: types are inferred here, so no annotations are needed.

// Quality presets. Choose with ?quality=low, medium or high in the address.
const PRESETS = {
  low: { maxPixelRatio: 1, shadowMapSize: 0, loadRadius: 400, rocksPerChunk: 80 },
  medium: { maxPixelRatio: 1, shadowMapSize: 512, loadRadius: 525, rocksPerChunk: 105 },
  high: { maxPixelRatio: 2, shadowMapSize: 2048, loadRadius: 1100, rocksPerChunk: 420 },
};
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('quality');
export const QUALITY: keyof typeof PRESETS = asked === 'low' || asked === 'high' ? asked : 'medium';
Object.assign(CONFIG, PRESETS[QUALITY]);
CONFIG.unloadRadius = CONFIG.loadRadius + 150;
