// Aurora Courier: Island Circuit — shared constants and small math helpers.
// Every other module imports from here so tuning lives in exactly one place.

export const TITLE = 'Aurora Courier';
export const SUBTITLE = 'Island Circuit';

export const WORLD = {
  seaLevel: 0,
  viewDistance: 6200,      // metres of terrain drawn around the camera
  gridStep: 170,           // terrain mesh resolution in metres
  cloudCeiling: 980,
  windBase: 3.2,           // steady dawn breeze, m/s, from the north-west
  windGust: 2.4,
};

export const PLANE = {
  maxSpeed: 96,            // m/s, about 186 knots
  stallSpeed: 27,
  rotateSpeed: 36,
  cruiseSpeed: 58,
  maxThrottleRate: 0.55,   // throttle lever travel per second
  pitchRate: 0.85,         // rad/s at full deflection, scaled by airspeed
  rollRate: 1.9,
  maxPitch: 0.62,
  maxRoll: 1.15,
  fuelCapacity: 100,       // percent of a full tank
  fuelBurnCruise: 0.32,    // percent per second at full throttle
  gearHeight: 2.2,
};

export const COLOURS = {
  ink: '#10202e',
  paper: '#fff7e8',
  accent: '#ffb454',
  accentSoft: '#ffd9a0',
  teal: '#2ec4b6',
  danger: '#ff5d5d',
  good: '#7be495',
  hudGlass: 'rgba(10, 26, 38, 0.62)',
  hudEdge: 'rgba(255, 217, 160, 0.55)',
  hudText: '#ffeeda',
  hudDim: '#b9d2dc',
};

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;

// Wrap an angle to [-PI, PI].
export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// Degrees for the HUD, always 001..360 like a real compass card.
export function headingDegrees(rad) {
  let d = Math.round((rad * 180) / Math.PI) % 360;
  if (d <= 0) d += 360;
  return d;
}

export const toKnots = (ms) => Math.round(ms * 1.94384);
export const toFeet = (m) => Math.round(m * 3.28084);
export const toFpm = (ms) => Math.round((ms * 196.85) / 10) * 10;

// Deterministic hash noise: same seed, same archipelago, every load.
export function hash2(x, z, seed = 1) {
  let h = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

// Smooth value noise over the hash grid, used for hills and cloud puffs.
export function valueNoise(x, z, seed = 1) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, z, seed = 1) {
  return (
    valueNoise(x, z, seed) * 0.55 +
    valueNoise(x * 2.13, z * 2.13, seed + 7) * 0.3 +
    valueNoise(x * 4.31, z * 4.31, seed + 13) * 0.15
  );
}

// Mix two [r,g,b] triples and return a CSS colour.
export function mixColour(a, b, t) {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r},${g},${bl})`;
}
