// The world renderer: a low-poly dawn archipelago projected in true
// perspective on a 2D canvas. Layered island mesh with flat shading and
// fog, a glittering sea, lit airstrips, glowing mail rings, villages,
// a lighthouse, drifting clouds and aurora ribbons overhead.

import { clamp, lerp, mixColour, hash2, WORLD } from './config.js';
import {
  terrainHeight, RUNWAYS, runwayAxes, TREES, HOUSES, BOATS,
  LIGHTHOUSE, CLOUDS, BIRDS,
} from './terrain.js';
import { drawAircraft } from './aircraft.js';

const SUN = { azimuth: 1.15, elevation: 0.16 }; // dawn, east-north-east
const FOG = [246, 205, 168];
const PALETTE = {
  seaDeep: [24, 92, 122],
  seaShallow: [52, 150, 164],
  sand: [238, 214, 160],
  grassLow: [104, 168, 92],
  grassHigh: [74, 138, 82],
  highland: [128, 146, 88],
  rock: [138, 118, 104],
  peak: [232, 222, 208],
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 1280;
    this.h = 800;
    this.cameraMode = 0; // 0 chase, 1 high chase
    this.camHeading = 0;
    this.camPitch = 0;
    this.camRoll = 0;
    this.shake = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Build the camera basis from the plane, smoothed so it never fights
  // the pilot: heading lags a touch, roll only partly follows the bank.
  updateCamera(plane, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 4.2);
    let dh = plane.heading - this.camHeading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    this.camHeading += dh * k;
    const targetPitch = plane.gamma * 0.55 - (this.cameraMode === 1 ? 0.3 : 0.1);
    this.camPitch = lerp(this.camPitch, targetPitch, snap ? 1 : 1 - Math.exp(-dt * 3));
    this.camRoll = lerp(this.camRoll, plane.roll * 0.42, snap ? 1 : 1 - Math.exp(-dt * 3.4));

    const back = this.cameraMode === 1 ? 58 : 36;
    const up = this.cameraMode === 1 ? 26 : 10.5;
    const h = this.camHeading;
    this.cam = {
      x: plane.x - Math.sin(h) * back,
      y: plane.y + up,
      z: plane.z - Math.cos(h) * back,
    };
    const cp = Math.cos(this.camPitch);
    const f = { x: Math.sin(h) * cp, y: Math.sin(this.camPitch), z: Math.cos(h) * cp };
    const r0 = { x: Math.cos(h), y: 0, z: -Math.sin(h) };
    const u0 = {
      x: f.y * r0.z - f.z * r0.y,
      y: f.z * r0.x - f.x * r0.z,
      z: f.x * r0.y - f.y * r0.x,
    };
    const cr = Math.cos(this.camRoll);
    const sr = Math.sin(this.camRoll);
    this.basis = {
      f,
      r: { x: r0.x * cr - u0.x * sr, y: r0.y * cr - u0.y * sr, z: r0.z * cr - u0.z * sr },
      u: { x: r0.x * sr + u0.x * cr, y: r0.y * sr + u0.y * cr, z: r0.z * sr + u0.z * cr },
    };
    this.focal = (this.h / 2) / Math.tan(0.62); // ~71 degree vertical fov
  }

  // Project a world point; returns null behind the camera.
  project(x, y, z) {
    const dx = x - this.cam.x;
    const dy = y - this.cam.y;
    const dz = z - this.cam.z;
    const { f, r, u } = this.basis;
    const cz = dx * f.x + dy * f.y + dz * f.z;
    if (cz < 6) return null;
    const cx = dx * r.x + dy * r.y + dz * r.z;
    const cy = dx * u.x + dy * u.y + dz * u.z;
    return {
      x: this.w / 2 + (cx / cz) * this.focal,
      y: this.h / 2 - (cy / cz) * this.focal,
      z: cz,
      scale: this.focal / cz,
    };
  }

  draw(state) {
    const { plane, mission, time } = state;
    const ctx = this.ctx;
    this.drawSky(time);
    this.drawTerrainMesh(7000, 430, time);   // far archipelago
    this.drawTerrainMesh(2750, 128, time);   // detailed near field
    this.drawRunways(time);
    this.drawScenery(time);
    this.drawRings(mission, time);
    this.drawClouds(time);
    this.drawBirds(time);
    this.drawShadow(plane);
    this.drawSpray(plane, time);
    // The aircraft rides centre-low, large enough to read every panel line.
    const planeScale = clamp(this.h / 13.5, 34, 64);
    const bob = plane.airborne ? Math.sin(time * 2.1) * 2.2 : 0;
    const planeX = this.w * (state.planeXFrac ?? 0.5);
    drawAircraft(ctx, plane, planeX, this.h * 0.615 + bob, planeScale, time);
    this.drawVignette();
  }

  drawSky(time) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, '#27355e');
    grad.addColorStop(0.34, '#5d6fa8');
    grad.addColorStop(0.52, '#c98bb0');
    grad.addColorStop(0.64, '#f6b183');
    grad.addColorStop(0.74, '#ffd9a0');
    grad.addColorStop(1, '#f6cd9d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);

    // Last stars of the night, fading toward the horizon.
    ctx.fillStyle = 'rgba(255,250,235,0.8)';
    for (let i = 0; i < 90; i += 1) {
      const x = hash2(i, 61, 1) * this.w;
      const y = hash2(61, i, 2) * this.h * 0.36;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.8 + i));
      ctx.globalAlpha = tw * (1 - y / (this.h * 0.42));
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;

    this.drawAurora(time);

    // The sun, low over the sea, with a warm halo.
    const sunDir = {
      x: Math.sin(SUN.azimuth) * Math.cos(SUN.elevation),
      y: Math.sin(SUN.elevation),
      z: Math.cos(SUN.azimuth) * Math.cos(SUN.elevation),
    };
    const p = this.project(
      this.cam.x + sunDir.x * 9000,
      this.cam.y + sunDir.y * 9000,
      this.cam.z + sunDir.z * 9000,
    );
    if (p) {
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, this.h * 0.55);
      halo.addColorStop(0, 'rgba(255,236,190,0.95)');
      halo.addColorStop(0.12, 'rgba(255,205,140,0.55)');
      halo.addColorStop(0.45, 'rgba(255,170,120,0.16)');
      halo.addColorStop(1, 'rgba(255,170,120,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.h * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Aurora ribbons: the courier flies under them every dawn.
  drawAurora(time) {
    const ctx = this.ctx;
    const bands = [
      { y: 0.1, amp: 26, colour: 'rgba(94,234,190,', phase: 0 },
      { y: 0.16, amp: 34, colour: 'rgba(110,200,255,', phase: 2.1 },
      { y: 0.07, amp: 18, colour: 'rgba(255,150,200,', phase: 4.2 },
    ];
    for (const band of bands) {
      for (let layer = 0; layer < 3; layer += 1) {
        ctx.beginPath();
        for (let x = -40; x <= this.w + 40; x += 32) {
          const wave = Math.sin(x / 340 + time * 0.14 + band.phase) * band.amp
            + Math.sin(x / 130 - time * 0.09 + band.phase) * band.amp * 0.4;
          const y = this.h * band.y + wave + layer * 15;
          if (x === -40) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `${band.colour}${0.16 - layer * 0.045})`;
        ctx.lineWidth = 26 - layer * 7;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }

  // One heightfield mesh ring, flat-shaded and painter-sorted.
  drawTerrainMesh(halfExtent, step, time) {
    const ctx = this.ctx;
    const cx = Math.round(this.cam.x / step) * step;
    const cz = Math.round(this.cam.z / step) * step;
    const n = Math.floor((halfExtent * 2) / step);
    const heights = [];
    for (let j = 0; j <= n; j += 1) {
      heights[j] = [];
      for (let i = 0; i <= n; i += 1) {
        const x = cx - halfExtent + i * step;
        const z = cz - halfExtent + j * step;
        heights[j][i] = terrainHeight(x, z);
      }
    }
    const quads = [];
    for (let j = 0; j < n; j += 1) {
      for (let i = 0; i < n; i += 1) {
        const x = cx - halfExtent + i * step;
        const z = cz - halfExtent + j * step;
        const dist = Math.hypot(x + step / 2 - this.cam.x, z + step / 2 - this.cam.z);
        quads.push({ i, j, x, z, dist });
      }
    }
    quads.sort((a, b) => b.dist - a.dist);
    for (const q of quads) {
      const h00 = heights[q.j][q.i];
      const h10 = heights[q.j][q.i + 1];
      const h01 = heights[q.j + 1][q.i];
      const h11 = heights[q.j + 1][q.i + 1];
      const avg = (h00 + h10 + h01 + h11) / 4;
      // Sea is drawn as a flat sheet; land keeps its relief.
      const y00 = Math.max(h00, 0);
      const y10 = Math.max(h10, 0);
      const y01 = Math.max(h01, 0);
      const y11 = Math.max(h11, 0);
      const p00 = this.project(q.x, y00, q.z);
      const p10 = this.project(q.x + step, y10, q.z);
      const p11 = this.project(q.x + step, y11, q.z + step);
      const p01 = this.project(q.x, y01, q.z + step);
      if (!p00 || !p10 || !p11 || !p01) continue;
      if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80) continue;
      if (Math.min(p00.x, p10.x, p11.x, p01.x) > this.w + 80) continue;
      if (Math.min(p00.y, p10.y, p11.y, p01.y) > this.h + 80) continue;

      const slope = Math.max(
        Math.abs(h10 - h00), Math.abs(h01 - h00),
        Math.abs(h11 - h10), Math.abs(h11 - h01),
      ) / step;
      const gx = (h10 + h11 - h00 - h01) / (2 * step);
      const gz = (h01 + h11 - h00 - h10) / (2 * step);
      // Dawn light from the east: east-facing slopes glow, west fall cool.
      const light = clamp(0.82 + gx * 0.55 + gz * 0.18, 0.55, 1.22);
      let colour = this.surfaceColour(avg, slope, q.x, q.z, time);
      colour = [
        clamp(colour[0] * light, 0, 255),
        clamp(colour[1] * light, 0, 255),
        clamp(colour[2] * light, 0, 255),
      ];
      const fog = clamp((q.dist - 2600) / 5200, 0, 0.82);
      ctx.fillStyle = mixColour(colour, FOG, fog);
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  surfaceColour(height, slope, x, z, time) {
    const n = hash2(Math.floor(x / 170), Math.floor(z / 170), 9);
    if (height < 1.2) {
      // Sea: depth tint, checker sparkle, and a glitter path to the sun.
      const depth = clamp(-height / 26, 0, 1);
      let c = [
        lerp(PALETTE.seaShallow[0], PALETTE.seaDeep[0], depth),
        lerp(PALETTE.seaShallow[1], PALETTE.seaDeep[1], depth),
        lerp(PALETTE.seaShallow[2], PALETTE.seaDeep[2], depth),
      ];
      const sparkle = hash2(Math.floor(x / 170), Math.floor(z / 170) + Math.floor(time * 0.7), 17);
      if (sparkle > 0.86) c = [c[0] + 52, c[1] + 48, c[2] + 30];
      if (n > 0.72) c = [c[0] + 14, c[1] + 16, c[2] + 10];
      return c;
    }
    if (height < 10) return PALETTE.sand;
    if (slope > 0.58) return PALETTE.rock;
    if (height > 310) return PALETTE.peak;
    if (height > 170) return PALETTE.highland;
    const t = clamp(height / 170 + (n - 0.5) * 0.35, 0, 1);
    return [
      lerp(PALETTE.grassLow[0], PALETTE.grassHigh[0], t),
      lerp(PALETTE.grassLow[1], PALETTE.grassHigh[1], t),
      lerp(PALETTE.grassLow[2], PALETTE.grassHigh[2], t),
    ];
  }

  drawRunways(time) {
    for (const runway of RUNWAYS) {
      const dist = Math.hypot(runway.x - this.cam.x, runway.z - this.cam.z);
      if (dist > 6800) continue;
      this.drawRunway(runway, time);
    }
  }

  drawRunway(r, time) {
    const ctx = this.ctx;
    const { along, across } = runwayAxes(r);
    const point = (u, v, lift = 0.6) => this.project(
      r.x + along.x * u + across.x * v,
      r.alt + lift,
      r.z + along.z * u + across.z * v,
    );
    const quad = (u0, u1, v0, v1, fill, lift = 0.6) => {
      const a = point(u0, v0, lift);
      const b = point(u1, v0, lift);
      const c = point(u1, v1, lift);
      const d = point(u0, v1, lift);
      if (!a || !b || !c || !d) return;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    };

    const L = r.length / 2;
    const W = r.width / 2;
    // Grass shoulder, then asphalt in segments so it hugs the perspective.
    quad(-L - 26, L + 26, -W - 22, W + 22, '#7fae62', 0.3);
    const segments = 14;
    for (let i = 0; i < segments; i += 1) {
      const u0 = -L + (i / segments) * r.length;
      const u1 = -L + ((i + 1) / segments) * r.length;
      quad(u0, u1, -W, W, i % 2 ? '#3d4750' : '#434e57');
    }
    // Edge lines and centreline dashes.
    quad(-L, L, -W + 1.6, -W + 3.4, '#f4ead2', 0.85);
    quad(-L, L, W - 3.4, W - 1.6, '#f4ead2', 0.85);
    for (let u = -L + 70; u < L - 60; u += 92) {
      quad(u, u + 46, -1.7, 1.7, '#fff7e0', 0.9);
    }
    // Threshold piano keys at both ends.
    for (const end of [-1, 1]) {
      for (let i = 0; i < 6; i += 1) {
        const v = -W + 6 + i * ((r.width - 12) / 6);
        quad(end * (L - 58), end * (L - 14), v, v + 5.4, '#ffffff', 0.95);
      }
      // Touchdown zone bars.
      for (const off of [150, 230]) {
        quad(end * (L - off - 34), end * (L - off), -W + 8, -W + 13, '#f4ead2', 0.9);
        quad(end * (L - off - 34), end * (L - off), W - 13, W - 8, '#f4ead2', 0.9);
      }
    }
    // Runway designator, painted where a pilot on final would read it.
    const numAt = point(-L + 108, 0, 1);
    const numDir = point(-L + 170, 0, 1);
    if (numAt && numDir && numAt.z < 2600) {
      const angle = Math.atan2(numDir.y - numAt.y, numDir.x - numAt.x) + Math.PI / 2;
      ctx.save();
      ctx.translate(numAt.x, numAt.y);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(255,250,235,0.92)';
      ctx.font = `700 ${clamp(numAt.scale * 30, 8, 64)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.id === 'home' ? '36' : '02', 0, 0);
      ctx.restore();
    }
    // Edge lights: amber beads, green threshold, red far end.
    const pulse = 0.75 + 0.25 * Math.sin(time * 2.4);
    for (let u = -L; u <= L; u += 82) {
      for (const side of [-1, 1]) {
        const p = point(u, side * (W + 5), 1.6);
        if (!p || p.z > 4200) continue;
        const rad = clamp(p.scale * 1.7, 1.1, 5);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 4);
        glow.addColorStop(0, `rgba(255,196,96,${0.85 * pulse})`);
        glow.addColorStop(1, 'rgba(255,196,96,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < 7; i += 1) {
      const v = -W + (i / 6) * r.width;
      const green = point(-L - 4, v, 1.6);
      const red = point(L + 4, v, 1.6);
      if (green) this.dot(green, '#3dff7a');
      if (red) this.dot(red, '#ff5d5d');
    }
    this.drawStripBuildings(r, time);
  }

  dot(p, colour) {
    const rad = clamp(p.scale * 1.8, 1.2, 5.5);
    this.ctx.fillStyle = colour;
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
    this.ctx.fill();
  }

  // Hangar, windsock, crates and fuel drums beside each strip.
  drawStripBuildings(r, time) {
    const ctx = this.ctx;
    const { along, across } = runwayAxes(r);
    const at = (u, v, lift) => ({
      x: r.x + along.x * u + across.x * v,
      y: r.alt + lift,
      z: r.z + along.z * u + across.z * v,
    });
    const hangar = at(-r.length / 2 + 130, r.width / 2 + 95, 0);
    this.drawBox(hangar.x, hangar.y, hangar.z, 74, 30, 52, r.heading, '#8a6a4a', '#5d7d84');
    const hut = at(-r.length / 2 + 230, r.width / 2 + 78, 0);
    this.drawBox(hut.x, hut.y, hut.z, 34, 18, 28, r.heading + 0.2, '#f2e3c2', '#c65b39');

    // Windsock, streaming with the dawn breeze.
    const sockBase = at(-r.length / 2 + 60, -r.width / 2 - 42, 0);
    const top = this.project(sockBase.x, sockBase.y + 26, sockBase.z);
    const foot = this.project(sockBase.x, sockBase.y, sockBase.z);
    if (top && foot && top.z < 3000) {
      ctx.strokeStyle = '#e8e2d2';
      ctx.lineWidth = clamp(top.scale * 1.1, 1, 4);
      ctx.beginPath();
      ctx.moveTo(foot.x, foot.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      const wave = Math.sin(time * 3.1) * 0.14;
      const len = clamp(top.scale * 17, 6, 54);
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#e4572e';
        const x0 = top.x + (len / 4) * i;
        const y0 = top.y + wave * len * (i / 4) + i * len * 0.012;
        const thick = (1 - i / 5) * clamp(top.scale * 3.4, 2, 11);
        ctx.beginPath();
        ctx.moveTo(x0, y0 - thick / 2);
        ctx.lineTo(x0 + len / 4, y0 - thick * 0.36);
        ctx.lineTo(x0 + len / 4, y0 + thick * 0.36);
        ctx.lineTo(x0, y0 + thick / 2);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Fuel drums and mail crates by the hangar door.
    for (let i = 0; i < 5; i += 1) {
      const drum = at(-r.length / 2 + 92 + i * 11, r.width / 2 + 58, 0);
      const p = this.project(drum.x, drum.y + 5, drum.z);
      if (p && p.z < 2400) {
        ctx.fillStyle = i % 2 ? '#c65b39' : '#177e89';
        const w = clamp(p.scale * 5.5, 2, 18);
        ctx.fillRect(p.x - w / 2, p.y - w * 0.9, w, w * 1.5);
      }
    }
  }

  // A simple gabled building: two walls and a roof, painter-friendly.
  drawBox(x, y, z, w, hgt, d, rot, wall, roof) {
    const ctx = this.ctx;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const corner = (lx, ly, lz) => this.project(
      x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos,
    );
    const c = [
      corner(-w / 2, 0, -d / 2), corner(w / 2, 0, -d / 2),
      corner(w / 2, 0, d / 2), corner(-w / 2, 0, d / 2),
      corner(-w / 2, hgt, -d / 2), corner(w / 2, hgt, -d / 2),
      corner(w / 2, hgt, d / 2), corner(-w / 2, hgt, d / 2),
    ];
    if (c.some((p) => !p) || c[0].z > 5200) return;
    const face = (idx, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      idx.forEach((i, k) => (k === 0 ? ctx.moveTo(c[i].x, c[i].y) : ctx.lineTo(c[i].x, c[i].y)));
      ctx.closePath();
      ctx.fill();
    };
    face([0, 1, 5, 4], wall);
    face([1, 2, 6, 5], mixColour([0, 0, 0], [255, 255, 255], 0) === '#000000' ? wall : wall);
    face([3, 2, 6, 7], wall);
    face([0, 3, 7, 4], wall);
    // Roof prism.
    const ridgeA = corner(0, hgt + hgt * 0.42, -d / 2 - 3);
    const ridgeB = corner(0, hgt + hgt * 0.42, d / 2 + 3);
    if (ridgeA && ridgeB) {
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(c[4].x, c[4].y);
      ctx.lineTo(ridgeA.x, ridgeA.y);
      ctx.lineTo(ridgeB.x, ridgeB.y);
      ctx.lineTo(c[7].x, c[7].y);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(c[5].x, c[5].y);
      ctx.lineTo(ridgeA.x, ridgeA.y);
      ctx.lineTo(ridgeB.x, ridgeB.y);
      ctx.lineTo(c[6].x, c[6].y);
      ctx.closePath();
      ctx.fill();
    }
    // Lit windows: someone is up early, sorting mail.
    ctx.fillStyle = 'rgba(255,214,130,0.95)';
    for (let i = 0; i < 3; i += 1) {
      const win = corner(-w / 4 + i * (w / 4), hgt * 0.55, d / 2 + 0.4);
      if (win) {
        const s = clamp(win.scale * 4.4, 1.5, 13);
        ctx.fillRect(win.x - s / 2, win.y - s / 2, s, s * 1.25);
      }
    }
  }

  drawScenery(time) {
    const ctx = this.ctx;
    const items = [];
    for (const tree of TREES) {
      const d = Math.hypot(tree.x - this.cam.x, tree.z - this.cam.z);
      if (d < 2400) items.push({ d, kind: 'tree', item: tree });
    }
    for (const house of HOUSES) {
      const d = Math.hypot(house.x - this.cam.x, house.z - this.cam.z);
      if (d < 3400) items.push({ d, kind: 'house', item: house });
    }
    for (const boat of BOATS) {
      const d = Math.hypot(boat.x - this.cam.x, boat.z - this.cam.z);
      if (d < 3200) items.push({ d, kind: 'boat', item: boat });
    }
    const lhD = Math.hypot(LIGHTHOUSE.x - this.cam.x, LIGHTHOUSE.z - this.cam.z);
    if (lhD < 6500) items.push({ d: lhD, kind: 'lighthouse', item: LIGHTHOUSE });
    items.sort((a, b) => b.d - a.d);

    for (const { kind, item } of items) {
      if (kind === 'tree') this.drawTree(item);
      else if (kind === 'house') {
        const roofs = ['#c65b39', '#177e89', '#8a5a3b', '#5d7d84'];
        this.drawBox(item.x, item.h, item.z, item.w, item.tall, item.w * 0.82,
          item.rot, '#f2e3c2', roofs[Math.floor(item.roof * roofs.length) % roofs.length]);
      } else if (kind === 'boat') this.drawBoat(item, time);
      else this.drawLighthouse(time);
    }
    void ctx;
  }

  drawTree(tree) {
    const ctx = this.ctx;
    const base = this.project(tree.x, tree.h, tree.z);
    const top = this.project(tree.x, tree.h + 30 * tree.s, tree.z);
    if (!base || !top) return;
    const hgt = base.y - top.y;
    if (hgt < 3 || hgt > 190) return;
    const w = hgt * 0.42;
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(base.x - w * 0.06, base.y - hgt * 0.22, w * 0.12, hgt * 0.22);
    const greens = ['#2e6b46', '#35794e', '#2a5f52'];
    for (let layer = 0; layer < 3; layer += 1) {
      const ly = base.y - hgt * (0.16 + layer * 0.27);
      const lw = w * (1 - layer * 0.26);
      ctx.fillStyle = greens[(layer + Math.floor(tree.tint * 3)) % 3];
      ctx.beginPath();
      ctx.moveTo(base.x - lw / 2, ly);
      ctx.lineTo(base.x, ly - hgt * 0.42);
      ctx.lineTo(base.x + lw / 2, ly);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawBoat(boat, time) {
    const ctx = this.ctx;
    const bob = Math.sin(time * 1.3 + boat.x * 0.01) * 0.7;
    const base = this.project(boat.x, bob, boat.z);
    if (!base || base.z > 3200) return;
    const s = clamp(base.scale * 16 * boat.s, 3, 46);
    ctx.fillStyle = '#7a4a2e';
    ctx.beginPath();
    ctx.moveTo(base.x - s, base.y);
    ctx.lineTo(base.x + s, base.y);
    ctx.lineTo(base.x + s * 0.62, base.y + s * 0.34);
    ctx.lineTo(base.x - s * 0.62, base.y + s * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5a4632';
    ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - s * 2.1);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,250,238,0.95)';
    ctx.beginPath();
    ctx.moveTo(base.x + s * 0.08, base.y - s * 2.05);
    ctx.lineTo(base.x + s * 0.08, base.y - s * 0.15);
    ctx.lineTo(base.x + s * 0.95, base.y - s * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(228,87,46,0.9)';
    ctx.beginPath();
    ctx.moveTo(base.x - s * 0.08, base.y - s * 1.8);
    ctx.lineTo(base.x - s * 0.08, base.y - s * 0.15);
    ctx.lineTo(base.x - s * 0.7, base.y - s * 0.15);
    ctx.closePath();
    ctx.fill();
  }

  drawLighthouse(time) {
    const ctx = this.ctx;
    const { x, z, h } = LIGHTHOUSE;
    const base = this.project(x, h, z);
    const top = this.project(x, h + 88, z);
    if (!base || !top) return;
    const wBase = clamp(base.scale * 15, 3, 60);
    const wTop = wBase * 0.58;
    // Striped tower.
    for (let i = 0; i < 5; i += 1) {
      const t0 = i / 5;
      const t1 = (i + 1) / 5;
      const y0 = lerp(base.y, top.y, t0);
      const y1 = lerp(base.y, top.y, t1);
      const w0 = lerp(wBase, wTop, t0) / 2;
      const w1 = lerp(wBase, wTop, t1) / 2;
      ctx.fillStyle = i % 2 ? '#e4572e' : '#fff7e8';
      ctx.beginPath();
      ctx.moveTo(base.x - w0, y0);
      ctx.lineTo(base.x + w0, y0);
      ctx.lineTo(base.x + w1, y1);
      ctx.lineTo(base.x - w1, y1);
      ctx.closePath();
      ctx.fill();
    }
    // Lamp room and sweeping beam.
    ctx.fillStyle = '#22303a';
    ctx.fillRect(top.x - wTop * 0.62, top.y - wTop * 0.85, wTop * 1.24, wTop * 0.85);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(top.x, top.y - wTop * 0.42, wTop * 0.34, 0, Math.PI * 2);
    ctx.fill();
    const beamAngle = time * 0.45;
    const beamEnd = this.project(
      x + Math.sin(beamAngle) * 1500, h + 60, z + Math.cos(beamAngle) * 1500,
    );
    if (beamEnd) {
      const grad = ctx.createLinearGradient(top.x, top.y, beamEnd.x, beamEnd.y);
      grad.addColorStop(0, 'rgba(255,233,168,0.4)');
      grad.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y - wTop * 0.42);
      ctx.lineTo(beamEnd.x, beamEnd.y - 26);
      ctx.lineTo(beamEnd.x, beamEnd.y + 26);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawRings(mission, time) {
    if (!mission) return;
    const objectives = mission.mission.objectives;
    // Upcoming rings faint, current ring blazing, cleared rings green.
    objectives.forEach((obj, i) => {
      if (obj.type !== 'ring') return;
      const state = i < mission.step ? 'done' : i === mission.step ? 'active' : 'next';
      this.drawRing(obj, state, time);
    });
    const obj = mission.objective;
    if (obj && obj.type === 'lowpass') {
      this.drawRing(
        { x: obj.x, y: obj.y, z: obj.z, r: obj.r * 0.55, heading: 0 },
        'active', time,
      );
    }
  }

  drawRing(obj, state, time) {
    const ctx = this.ctx;
    const centre = this.project(obj.x, obj.y, obj.z);
    if (!centre || centre.z > 9000) return;
    // Ring plane faces the route direction.
    const right = { x: Math.cos(obj.heading), z: -Math.sin(obj.heading) };
    const points = [];
    const steps = 44;
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * Math.PI * 2;
      const px = obj.x + right.x * Math.cos(a) * obj.r;
      const pz = obj.z + right.z * Math.cos(a) * obj.r;
      const py = obj.y + Math.sin(a) * obj.r;
      points.push(this.project(px, py, pz));
    }
    if (points.some((p) => !p)) return;
    const colours = {
      active: '#ffb454', next: 'rgba(120,220,210,0.55)', done: 'rgba(123,228,149,0.5)',
    };
    // Translucent membrane so the target reads at any distance.
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = state === 'active' ? 'rgba(255,180,84,0.13)' : 'rgba(140,220,215,0.06)';
    ctx.fill();
    const width = clamp(centre.scale * 4.6, 2, 17);
    ctx.strokeStyle = colours[state];
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    if (state === 'active') {
      ctx.shadowColor = 'rgba(255,180,84,0.9)';
      ctx.shadowBlur = 22 + Math.sin(time * 4) * 7;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Beads of light travelling around the active ring.
    if (state === 'active') {
      for (let i = 0; i < 10; i += 1) {
        const a = time * 1.7 + (i / 10) * Math.PI * 2;
        const px = obj.x + right.x * Math.cos(a) * obj.r;
        const pz = obj.z + right.z * Math.cos(a) * obj.r;
        const py = obj.y + Math.sin(a) * obj.r;
        const p = this.project(px, py, pz);
        if (!p) continue;
        ctx.fillStyle = '#fff3d0';
        ctx.beginPath();
        ctx.arc(p.x, p.y, clamp(p.scale * 3.4, 1.6, 8), 0, Math.PI * 2);
        ctx.fill();
      }
      // Centre chevron pointing the way through.
      const cs = clamp(centre.scale * 13, 7, 40);
      ctx.fillStyle = 'rgba(255,243,208,0.92)';
      ctx.beginPath();
      ctx.moveTo(centre.x - cs, centre.y - cs * 0.62);
      ctx.lineTo(centre.x + cs * 0.4, centre.y);
      ctx.lineTo(centre.x - cs, centre.y + cs * 0.62);
      ctx.lineTo(centre.x - cs * 0.45, centre.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawClouds(time) {
    const ctx = this.ctx;
    const drift = (time * 7) % 12000;
    const clouds = CLOUDS.map((c) => {
      let x = c.x + drift;
      if (x > 6000) x -= 12000;
      return { ...c, x, d: Math.hypot(x - this.cam.x, c.z - this.cam.z) };
    }).sort((a, b) => b.d - a.d);
    for (const cloud of clouds) {
      const centre = this.project(cloud.x, cloud.y, cloud.z);
      if (!centre || centre.z > 9500 || centre.z < 750) continue;
      const baseR = clamp(centre.scale * cloud.s * 0.3, 8, 150);
      for (let i = 0; i < cloud.puffs; i += 1) {
        const ox = (hash2(i, cloud.seed, 1) - 0.5) * baseR * 2.5;
        const oy = (hash2(cloud.seed, i, 2) - 0.5) * baseR * 0.55;
        const r = baseR * (0.55 + hash2(i, cloud.seed, 3) * 0.6);
        const grad = ctx.createRadialGradient(
          centre.x + ox, centre.y + oy - r * 0.25, r * 0.1,
          centre.x + ox, centre.y + oy, r,
        );
        grad.addColorStop(0, 'rgba(255,244,230,0.72)');
        grad.addColorStop(0.62, 'rgba(252,214,196,0.4)');
        grad.addColorStop(1, 'rgba(246,190,190,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(centre.x + ox, centre.y + oy, r * 1.35, r * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawBirds(time) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(34,48,58,0.75)';
    ctx.lineCap = 'round';
    for (const bird of BIRDS) {
      const a = bird.phase + time * bird.speed;
      const x = bird.cx + Math.cos(a) * bird.r;
      const z = bird.cz + Math.sin(a) * bird.r;
      const y = bird.y + Math.sin(time * 0.9 + bird.phase) * 9;
      const p = this.project(x, y, z);
      if (!p || p.z > 2600) continue;
      const s = clamp(p.scale * 5.2, 2.5, 17);
      const flap = Math.sin(time * 9 + bird.phase * 7) * s * 0.55;
      ctx.lineWidth = clamp(s * 0.16, 1, 3);
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y - flap);
      ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.18, p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.18, p.x + s, p.y - flap);
      ctx.stroke();
    }
  }

  drawShadow(plane) {
    const ctx = this.ctx;
    const groundY = Math.max(terrainHeight(plane.x, plane.z), 0);
    const p = this.project(plane.x + 14, groundY + 0.8, plane.z + 6);
    if (!p) return;
    const heightAbove = plane.y - groundY;
    const alpha = clamp(0.42 - heightAbove / 1400, 0.05, 0.42);
    const rx = clamp(p.scale * 13, 8, 190);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-plane.heading + this.camHeading);
    ctx.fillStyle = `rgba(20,34,44,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, rx * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wing bar across the shadow so it reads as an aircraft, not a blob.
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.32, rx * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSpray(plane, time) {
    if (plane.spray <= 0.03 || plane.airborne) return;
    const ctx = this.ctx;
    for (let i = 0; i < 16; i += 1) {
      const age = ((time * 2.4 + i / 16) % 1);
      const back = age * 46;
      const side = (hash2(i, 71, 1) - 0.5) * 15;
      const x = plane.x - Math.sin(plane.heading) * back + Math.cos(plane.heading) * side;
      const z = plane.z - Math.cos(plane.heading) * back - Math.sin(plane.heading) * side;
      const y = plane.groundY + 2 + age * 9;
      const p = this.project(x, y, z);
      if (!p) continue;
      const r = clamp(p.scale * (3 + age * 9), 2, 42);
      ctx.fillStyle = `rgba(238,222,190,${0.3 * plane.spray * (1 - age)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawVignette() {
    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(
      this.w / 2, this.h / 2, this.h * 0.42,
      this.w / 2, this.h / 2, this.h * 0.98,
    );
    grad.addColorStop(0, 'rgba(16,24,40,0)');
    grad.addColorStop(1, 'rgba(16,24,40,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}

export { WORLD };
