// The archipelago: island heightfield, two airstrips, villages, trees,
// lighthouse and clouds. Pure data + height queries; drawing is render.js.

import { clamp, lerp, smoothstep, fbm, hash2, WORLD } from './config.js';

// Each island is a broad gaussian dome roughened by fractal noise.
// `peak` is the summit height in metres above the sea.
export const ISLANDS = [
  { name: 'Home Isle', x: 0, z: 0, radius: 1500, peak: 210, seed: 3 },
  { name: 'Brine Cay', x: 2700, z: 3600, radius: 1250, peak: 260, seed: 11 },
  { name: 'Gull Rock', x: -2400, z: 1900, radius: 900, peak: 330, seed: 23 },
  { name: 'Saffron Isle', x: 1500, z: -2600, radius: 1150, peak: 190, seed: 31 },
  { name: 'Tern Shoal', x: -1900, z: -2100, radius: 800, peak: 120, seed: 41 },
  { name: 'Far Lantern', x: 4300, z: 900, radius: 950, peak: 380, seed: 53 },
  { name: 'Mistral Head', x: -4200, z: 4200, radius: 1400, peak: 460, seed: 67 },
  { name: 'Low Ember', x: 800, z: 5600, radius: 1000, peak: 170, seed: 71 },
];

// Airstrips. `heading` is the direction of travel on departure, in radians
// (0 = north, +z). The ground is flattened to `alt` around each strip.
export const RUNWAYS = [
  {
    id: 'home', name: 'Home Strip', island: 'Home Isle',
    x: 0, z: -120, heading: 0, length: 980, width: 64, alt: 46,
  },
  {
    id: 'brine', name: 'Brine Cay Strip', island: 'Brine Cay',
    x: 2700, z: 3560, heading: 0.42, length: 860, width: 58, alt: 58,
  },
];

export function runwayById(id) {
  return RUNWAYS.find((r) => r.id === id) || RUNWAYS[0];
}

// Unit vectors along and across a runway.
export function runwayAxes(r) {
  return {
    along: { x: Math.sin(r.heading), z: Math.cos(r.heading) },
    across: { x: Math.cos(r.heading), z: -Math.sin(r.heading) },
  };
}

// Where a point sits in runway-local coordinates: u along, v across.
export function runwayLocal(r, x, z) {
  const { along, across } = runwayAxes(r);
  const dx = x - r.x;
  const dz = z - r.z;
  return { u: dx * along.x + dz * along.z, v: dx * across.x + dz * across.z };
}

export function onRunway(r, x, z, margin = 0) {
  const { u, v } = runwayLocal(r, x, z);
  return Math.abs(u) <= r.length / 2 + margin && Math.abs(v) <= r.width / 2 + margin;
}

// Raw island height before the airstrip flattening is applied.
function islandHeight(x, z) {
  let h = -26; // seabed
  for (const isle of ISLANDS) {
    const dx = x - isle.x;
    const dz = z - isle.z;
    const d2 = (dx * dx + dz * dz) / (isle.radius * isle.radius);
    if (d2 > 4.5) continue;
    const dome = Math.exp(-d2 * 1.55);
    const rough = 0.72 + fbm(x / 620 + isle.seed, z / 620, isle.seed) * 0.62;
    const ridge = Math.pow(fbm(x / 1500 + isle.seed * 2, z / 1500, isle.seed + 5), 2) * 0.5;
    h = Math.max(h, -18 + isle.peak * dome * rough + isle.peak * ridge * dome);
  }
  return h;
}

// Terrain height at a point, with flat aprons carved around the strips so
// takeoffs and landings have somewhere honest to happen.
export function terrainHeight(x, z) {
  let h = islandHeight(x, z);
  for (const r of RUNWAYS) {
    const { u, v } = runwayLocal(r, x, z);
    const du = Math.max(0, Math.abs(u) - r.length / 2);
    const dv = Math.max(0, Math.abs(v) - r.width / 2);
    const dist = Math.hypot(du, dv);
    const blend = 1 - smoothstep(40, 420, dist);
    if (blend > 0) h = lerp(h, r.alt, blend);
  }
  return h;
}

// Surface classification for shading: returns a palette key + blend amount.
export function surfaceKind(height, slope) {
  if (height < 1.5) return 'sea';
  if (height < 9) return 'sand';
  if (slope > 0.62) return 'rock';
  if (height > 300) return 'peak';
  if (height > 150) return 'highland';
  return 'grass';
}

// --- Scenery placement (deterministic, built once) -------------------------

function scatter(count, seed, accept) {
  const out = [];
  let guard = 0;
  while (out.length < count && guard < count * 40) {
    guard += 1;
    const i = guard * 1.618 + seed;
    const x = (hash2(i, seed, seed) - 0.5) * 9800;
    const z = (hash2(seed, i, seed + 3) - 0.5) * 9800;
    const h = terrainHeight(x, z);
    const item = accept(x, z, h, i);
    if (item) out.push(item);
  }
  return out;
}

// Pine-like trees on grassy slopes, kept clear of the strips.
export const TREES = scatter(900, 101, (x, z, h, i) => {
  if (h < 12 || h > 240) return null;
  if (RUNWAYS.some((r) => onRunway(r, x, z, 130))) return null;
  return { x, z, h, s: 0.75 + hash2(i, 9, 4) * 0.9, tint: hash2(i, 4, 9) };
});

// Cottages clustered near each strip and along the home-isle shore.
export const HOUSES = (() => {
  const houses = [];
  const villages = [
    { x: 210, z: -420, n: 16, seed: 201 },
    { x: -260, z: 330, n: 11, seed: 211 },
    { x: 2980, z: 3300, n: 13, seed: 223 },
    { x: 620, z: -1980, n: 9, seed: 227 },
  ];
  for (const v of villages) {
    for (let i = 0; i < v.n; i += 1) {
      const a = hash2(i, v.seed, 1) * Math.PI * 2;
      const d = 40 + hash2(v.seed, i, 2) * 260;
      const x = v.x + Math.cos(a) * d;
      const z = v.z + Math.sin(a) * d;
      const h = terrainHeight(x, z);
      if (h < 8 || RUNWAYS.some((r) => onRunway(r, x, z, 90))) continue;
      houses.push({
        x, z, h,
        w: 22 + hash2(i, 3, v.seed) * 16,
        tall: 13 + hash2(i, 5, v.seed) * 9,
        roof: hash2(i, 7, v.seed),
        rot: hash2(i, 11, v.seed) * Math.PI,
      });
    }
  }
  return houses;
})();

// The lighthouse on Gull Rock, its beam sweeping the dawn.
export const LIGHTHOUSE = { x: -2050, z: 2280 };
LIGHTHOUSE.h = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);

// Moored sailboats in the home harbour, hulls and white sails.
export const BOATS = scatter(26, 307, (x, z, h, i) => {
  if (h > -4 || Math.hypot(x, z) > 2600) return null;
  return { x, z, rot: hash2(i, 2, 6) * Math.PI * 2, s: 0.8 + hash2(i, 6, 2) * 0.7 };
});

// Dawn cloud puffs drifting slowly east; each is a cluster of ellipses.
export const CLOUDS = (() => {
  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    clouds.push({
      x: (hash2(i, 401, 1) - 0.5) * 11000,
      z: (hash2(401, i, 2) - 0.5) * 11000,
      y: 620 + hash2(i, 403, 3) * 420,
      s: 260 + hash2(i, 405, 4) * 520,
      puffs: 4 + Math.floor(hash2(i, 407, 5) * 4),
      seed: i * 3.7,
    });
  }
  return clouds;
})();

// Birds riding the morning lift near the cliffs.
export const BIRDS = (() => {
  const birds = [];
  for (let i = 0; i < 22; i += 1) {
    birds.push({
      cx: (hash2(i, 501, 1) - 0.5) * 5200,
      cz: 600 + (hash2(501, i, 2) - 0.5) * 5200,
      r: 90 + hash2(i, 503, 3) * 220,
      y: 240 + hash2(i, 505, 4) * 260,
      phase: hash2(i, 507, 5) * Math.PI * 2,
      speed: 0.12 + hash2(i, 509, 6) * 0.14,
    });
  }
  return birds;
})();

export function nearestRunway(x, z) {
  let best = RUNWAYS[0];
  let bestD = Infinity;
  for (const r of RUNWAYS) {
    const d = Math.hypot(x - r.x, z - r.z);
    if (d < bestD) { bestD = d; best = r; }
  }
  return { runway: best, distance: bestD };
}

export { WORLD, clamp };
