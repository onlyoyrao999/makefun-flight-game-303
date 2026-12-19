// The courier plane herself, drawn in chase view: a cream-and-teal
// high-wing taildragger with a spinning prop, blinking nav lights,
// working gear and flaps, and a mail sack strapped behind the seat.
// All vector shapes, painted back-to-front like a paper model.

import { clamp } from './config.js';

const CREAM = '#fdf3d8';
const CREAM_SHADE = '#ecd9ac';
const TEAL = '#177e89';
const TEAL_DARK = '#0f5a63';
const CORAL = '#e4572e';
const GLASS = '#bfe6f2';
const TYRE = '#22303a';

// Draw the aircraft centred at (cx, cy), `scale` in pixels per metre of
// wingspan-ish size, banked by plane.roll. `time` drives prop and lights.
export function drawAircraft(ctx, plane, cx, cy, scale, time) {
  const s = scale;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  ctx.scale(1, 0.86); // foreshorten: chase view, not a top-down plan
  // Nose rises/falls a touch against the horizon as she pitches.
  ctx.translate(0, -plane.pitch * s * 0.55);

  const wingSpan = s * 5.6;
  const wingY = -s * 0.52;
  const blink = Math.sin(time * 5.2) > 0.55;
  const strobe = (time % 1.4) < 0.06;

  drawPropeller(ctx, plane, s);
  drawWing(ctx, plane, wingSpan, wingY, s, blink, strobe);
  drawFuselage(ctx, plane, s);
  drawTail(ctx, plane, s, strobe);
  if (plane.gear) drawGear(ctx, s);
  drawDetails(ctx, plane, s, blink);
  ctx.restore();
}

function drawPropeller(ctx, plane, s) {
  // The prop disc sits at the nose, beyond the fuselage from chase view:
  // a translucent ellipse with two blurred blade ghosts sweeping it.
  const noseY = -s * 1.62;
  const r = s * 1.28;
  ctx.save();
  ctx.translate(0, noseY);
  ctx.scale(1, 0.94);
  const disc = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
  disc.addColorStop(0, 'rgba(240,248,255,0.03)');
  disc.addColorStop(0.78, 'rgba(230,242,250,0.07)');
  disc.addColorStop(0.97, 'rgba(255,255,255,0.18)');
  disc.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  const speed = 0.25 + plane.throttle;
  for (let i = 0; i < 2; i += 1) {
    const a = plane.propAngle + i * Math.PI;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = `rgba(38,48,58,${0.34 * speed})`;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.52, s * 0.11, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255,180,84,${0.5 * speed})`;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.94, s * 0.1, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawWing(ctx, plane, span, wingY, s, blink, strobe) {
  const half = span / 2;
  const chord = s * 0.78;
  // Main wing: gentle taper, cream top with teal tips and coral stripe.
  const grad = ctx.createLinearGradient(0, wingY - chord / 2, 0, wingY + chord / 2);
  grad.addColorStop(0, '#fffaf0');
  grad.addColorStop(0.55, CREAM);
  grad.addColorStop(1, CREAM_SHADE);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-half, wingY + chord * 0.18);
  ctx.lineTo(-s * 0.42, wingY - chord * 0.5);
  ctx.lineTo(s * 0.42, wingY - chord * 0.5);
  ctx.lineTo(half, wingY + chord * 0.18);
  ctx.lineTo(half - s * 0.1, wingY + chord * 0.52);
  ctx.lineTo(-half + s * 0.1, wingY + chord * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,40,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.stroke();

  // Teal wingtips.
  for (const side of [-1, 1]) {
    ctx.fillStyle = TEAL;
    ctx.beginPath();
    ctx.moveTo(side * half, wingY + chord * 0.18);
    ctx.lineTo(side * (half - s * 0.85), wingY - chord * 0.08);
    ctx.lineTo(side * (half - s * 0.95), wingY + chord * 0.44);
    ctx.lineTo(side * (half - s * 0.1), wingY + chord * 0.52);
    ctx.closePath();
    ctx.fill();
    // Coral cheatline along the trailing edge.
    ctx.fillStyle = CORAL;
    ctx.fillRect(
      side > 0 ? s * 0.5 : -half + s * 0.95,
      wingY + chord * 0.34,
      half - s * 1.45,
      s * 0.09,
    );
    // Aileron hinge line.
    ctx.strokeStyle = 'rgba(90,70,40,0.4)';
    ctx.beginPath();
    ctx.moveTo(side * (half - s * 1.5), wingY + chord * 0.1);
    ctx.lineTo(side * (half - s * 0.25), wingY + chord * 0.26);
    ctx.stroke();
    // Wing struts down to the fuselage.
    ctx.strokeStyle = TEAL_DARK;
    ctx.lineWidth = Math.max(1.5, s * 0.07);
    ctx.beginPath();
    ctx.moveTo(side * s * 1.55, wingY + chord * 0.3);
    ctx.lineTo(side * s * 0.34, s * 0.52);
    ctx.stroke();
  }

  // Flaps droop behind the wing roots when selected.
  if (plane.flaps > 0) {
    ctx.fillStyle = CREAM_SHADE;
    const droop = plane.flaps * s * 0.16;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.45, wingY + chord * 0.5);
      ctx.lineTo(side * s * 1.5, wingY + chord * 0.42);
      ctx.lineTo(side * s * 1.5, wingY + chord * 0.42 + droop);
      ctx.lineTo(side * s * 0.45, wingY + chord * 0.5 + droop);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Navigation lights: red port, green starboard, white strobe flashes.
  light(ctx, -half + s * 0.08, wingY + chord * 0.3, s * 0.13, '#ff4d4d', blink ? 1 : 0.35);
  light(ctx, half - s * 0.08, wingY + chord * 0.3, s * 0.13, '#3dff7a', blink ? 0.35 : 1);
  if (strobe) {
    light(ctx, -half + s * 0.08, wingY + chord * 0.3, s * 0.3, '#ffffff', 0.9);
    light(ctx, half - s * 0.08, wingY + chord * 0.3, s * 0.3, '#ffffff', 0.9);
  }
}

function drawFuselage(ctx, plane, s) {
  // Tapered body from spinner (top) to tail post (bottom of frame).
  const grad = ctx.createLinearGradient(-s * 0.55, 0, s * 0.55, 0);
  grad.addColorStop(0, CREAM_SHADE);
  grad.addColorStop(0.32, '#fffaf0');
  grad.addColorStop(0.62, CREAM);
  grad.addColorStop(1, '#dcc491');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.78);
  ctx.bezierCurveTo(s * 0.5, -s * 1.55, s * 0.58, -s * 0.9, s * 0.52, -s * 0.2);
  ctx.bezierCurveTo(s * 0.46, s * 0.55, s * 0.3, s * 1.25, s * 0.13, s * 1.78);
  ctx.lineTo(-s * 0.13, s * 1.78);
  ctx.bezierCurveTo(-s * 0.3, s * 1.25, -s * 0.46, s * 0.55, -s * 0.52, -s * 0.2);
  ctx.bezierCurveTo(-s * 0.58, -s * 0.9, -s * 0.5, -s * 1.55, 0, -s * 1.78);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,40,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.stroke();

  // Teal engine cowling and spinner.
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.78);
  ctx.bezierCurveTo(s * 0.46, -s * 1.6, s * 0.56, -s * 1.18, s * 0.54, -s * 0.92);
  ctx.lineTo(-s * 0.54, -s * 0.92);
  ctx.bezierCurveTo(-s * 0.56, -s * 1.18, -s * 0.46, -s * 1.6, 0, -s * 1.78);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CORAL;
  ctx.beginPath();
  ctx.ellipse(0, -s * 1.66, s * 0.17, s * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  // Exhaust stub, breathing a faint shimmer at high throttle.
  ctx.fillStyle = '#5a4632';
  ctx.fillRect(s * 0.4, -s * 0.86, s * 0.16, s * 0.1);

  // Coral cheatline sweeping back along the flanks.
  ctx.strokeStyle = CORAL;
  ctx.lineWidth = s * 0.13;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * s * 0.5, -s * 0.55);
    ctx.bezierCurveTo(side * s * 0.5, s * 0.2, side * s * 0.34, s * 1.0, side * s * 0.16, s * 1.6);
    ctx.stroke();
  }

  // Canopy glass with a dawn reflection and the pilot's silhouette.
  const glass = ctx.createLinearGradient(-s * 0.4, -s * 0.85, s * 0.4, s * 0.1);
  glass.addColorStop(0, '#eaf9ff');
  glass.addColorStop(0.45, GLASS);
  glass.addColorStop(1, '#5f9db8');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.88);
  ctx.bezierCurveTo(s * 0.42, -s * 0.82, s * 0.46, -s * 0.25, s * 0.4, s * 0.12);
  ctx.bezierCurveTo(s * 0.2, s * 0.3, -s * 0.2, s * 0.3, -s * 0.4, s * 0.12);
  ctx.bezierCurveTo(-s * 0.46, -s * 0.25, -s * 0.42, -s * 0.82, 0, -s * 0.88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = TEAL_DARK;
  ctx.lineWidth = Math.max(1.5, s * 0.055);
  ctx.stroke();
  // Pilot: cap, head, shoulders, scarf fluttering in the slipstream.
  ctx.fillStyle = '#2c4a5a';
  ctx.beginPath();
  ctx.arc(0, -s * 0.18, s * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a5a3b';
  ctx.beginPath();
  ctx.arc(0, -s * 0.3, s * 0.155, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-s * 0.2, -s * 0.32, s * 0.4, s * 0.07);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-s * 0.17, -s * 0.55, s * 0.1, s * 0.3, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Mail sack strapped behind the seat, stencilled with a winged envelope.
  ctx.fillStyle = '#c98f4e';
  roundRect(ctx, -s * 0.34, s * 0.42, s * 0.68, s * 0.62, s * 0.14);
  ctx.fill();
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.stroke();
  ctx.strokeStyle = '#7a4a22';
  ctx.beginPath();
  ctx.moveTo(-s * 0.34, s * 0.62);
  ctx.lineTo(s * 0.34, s * 0.62);
  ctx.moveTo(0, s * 0.42);
  ctx.lineTo(0, s * 1.04);
  ctx.stroke();
  ctx.fillStyle = '#fff7e8';
  ctx.fillRect(-s * 0.16, s * 0.72, s * 0.32, s * 0.2);
  ctx.strokeStyle = CORAL;
  ctx.beginPath();
  ctx.moveTo(-s * 0.16, s * 0.72);
  ctx.lineTo(0, s * 0.84);
  ctx.lineTo(s * 0.16, s * 0.72);
  ctx.stroke();
}

function drawTail(ctx, plane, s, strobe) {
  const tailY = s * 1.72;
  // Horizontal stabiliser with teal tips.
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(-s * 1.35, tailY + s * 0.16);
  ctx.lineTo(-s * 0.18, tailY - s * 0.16);
  ctx.lineTo(s * 0.18, tailY - s * 0.16);
  ctx.lineTo(s * 1.35, tailY + s * 0.16);
  ctx.lineTo(s * 1.28, tailY + s * 0.42);
  ctx.lineTo(-s * 1.28, tailY + s * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,40,0.35)';
  ctx.stroke();
  ctx.fillStyle = TEAL;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * s * 1.35, tailY + s * 0.16);
    ctx.lineTo(side * s * 0.95, tailY + s * 0.02);
    ctx.lineTo(side * s * 0.92, tailY + s * 0.4);
    ctx.lineTo(side * s * 1.28, tailY + s * 0.42);
    ctx.closePath();
    ctx.fill();
  }
  // Fin rising toward the camera, coral flash and registration letters.
  const finGrad = ctx.createLinearGradient(0, tailY - s * 0.9, 0, tailY + s * 0.5);
  finGrad.addColorStop(0, TEAL);
  finGrad.addColorStop(1, TEAL_DARK);
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(0, tailY - s * 0.95);
  ctx.bezierCurveTo(s * 0.16, tailY - s * 0.4, s * 0.14, tailY + s * 0.1, s * 0.1, tailY + s * 0.5);
  ctx.lineTo(-s * 0.1, tailY + s * 0.5);
  ctx.bezierCurveTo(-s * 0.14, tailY + s * 0.1, -s * 0.16, tailY - s * 0.4, 0, tailY - s * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CORAL;
  ctx.beginPath();
  ctx.moveTo(0, tailY - s * 0.95);
  ctx.bezierCurveTo(s * 0.1, tailY - s * 0.62, s * 0.1, tailY - s * 0.4, s * 0.08, tailY - s * 0.2);
  ctx.lineTo(-s * 0.08, tailY - s * 0.2);
  ctx.bezierCurveTo(-s * 0.1, tailY - s * 0.4, -s * 0.1, tailY - s * 0.62, 0, tailY - s * 0.95);
  ctx.closePath();
  ctx.fill();
  if (strobe) light(ctx, 0, tailY + s * 0.44, s * 0.22, '#ffffff', 0.95);
  else light(ctx, 0, tailY + s * 0.44, s * 0.09, '#ffffff', 0.7);
}

function drawGear(ctx, s) {
  // Fixed taildragger legs with spats; wheels spin-blurred on the ground.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = TEAL_DARK;
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.moveTo(side * s * 0.3, s * 0.35);
    ctx.lineTo(side * s * 0.78, s * 1.28);
    ctx.stroke();
    ctx.fillStyle = TEAL;
    ctx.beginPath();
    ctx.ellipse(side * s * 0.82, s * 1.34, s * 0.2, s * 0.34, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = TYRE;
    ctx.beginPath();
    ctx.ellipse(side * s * 0.82, s * 1.52, s * 0.17, s * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfd8dc';
    ctx.beginPath();
    ctx.arc(side * s * 0.82, s * 1.52, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  // Tail wheel.
  ctx.fillStyle = TYRE;
  ctx.beginPath();
  ctx.ellipse(0, s * 2.06, s * 0.09, s * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawDetails(ctx, plane, s, blink) {
  // Rotating beacon on the spine, antenna wire to the fin.
  light(ctx, 0, s * 0.18, s * 0.12, '#ff4d4d', blink ? 1 : 0.25);
  ctx.strokeStyle = 'rgba(30,40,50,0.55)';
  ctx.lineWidth = Math.max(1, s * 0.022);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.3);
  ctx.lineTo(0, s * 1.0);
  ctx.stroke();
  // Battle scars: hull damage shows as scuffs and a wisp of smoke.
  if (plane.hull < 62) {
    ctx.fillStyle = 'rgba(60,50,45,0.5)';
    ctx.beginPath();
    ctx.ellipse(s * 0.3, -s * 0.7, s * 0.16, s * 0.3, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function light(ctx, x, y, r, colour, strength) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
  glow.addColorStop(0, colour);
  glow.addColorStop(0.35, colour);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.globalAlpha = clamp(strength, 0, 1);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}
