// Instruments and screens: heading tape, speed and altitude readouts,
// artificial horizon, throttle/fuel/hull gauges, a chart-style minimap,
// mission banner with guidance arrow, and the title / pause / help /
// debrief panels. Drawn over the world each frame.

import {
  clamp, lerp, wrapAngle, headingDegrees, toKnots, toFeet, toFpm,
  COLOURS, TITLE, SUBTITLE,
} from './config.js';
import { ISLANDS, RUNWAYS } from './terrain.js';
import { MISSIONS } from './missions.js';
import { CONTROL_LINES } from './input.js';
import { roundRect } from './aircraft.js';

const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

export class Hud {
  constructor(ctx) {
    this.ctx = ctx;
  }

  panel(x, y, w, h, radius = 14) {
    const ctx = this.ctx;
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = COLOURS.hudGlass;
    ctx.fill();
    ctx.strokeStyle = COLOURS.hudEdge;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  text(str, x, y, size, colour = COLOURS.hudText, align = 'left', weight = 600) {
    const ctx = this.ctx;
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  draw(state) {
    const { w, h, plane, mission, time, screen } = state;
    if (screen === 'title') {
      this.drawTitle(w, h, state.selectedMission, time);
      return;
    }
    this.drawHeadingTape(w, plane);
    this.drawSpeedTape(w, h, plane);
    this.drawAltitudeTape(w, h, plane);
    this.drawGauges(w, h, plane);
    this.drawHorizon(w, h, plane);
    this.drawMinimap(w, h, plane, mission);
    this.drawMissionBanner(w, h, plane, mission, time);
    this.drawWarnings(w, h, plane, mission, time);
    if (screen === 'paused') this.drawPause(w, h);
    if (screen === 'help') this.drawHelp(w, h);
    if (screen === 'debrief') this.drawDebrief(w, h, mission, plane);
  }

  drawHeadingTape(w, plane) {
    const ctx = this.ctx;
    const cx = w / 2;
    const width = Math.min(460, w * 0.42);
    const y = 16;
    this.panel(cx - width / 2, y, width, 46, 12);
    const deg = headingDegrees(plane.heading);
    const pxPerDeg = width / 120;
    ctx.save();
    roundRect(ctx, cx - width / 2 + 4, y + 3, width - 8, 40, 10);
    ctx.clip();
    for (let hd = Math.ceil((deg - 75) / 5) * 5; hd <= deg + 75; hd += 5) {
      const heading = ((hd % 360) + 360) % 360;
      const x = cx + (hd - deg) * pxPerDeg;
      const major = heading % 30 === 0;
      ctx.strokeStyle = major ? COLOURS.accentSoft : 'rgba(255,238,218,0.55)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, y + 30);
      ctx.lineTo(x, y + (major ? 18 : 24));
      ctx.stroke();
      if (major) {
        const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[heading]
          || String(heading / 10).padStart(2, '0');
        this.text(label, x, y + 11, 12, COLOURS.hudText, 'center', 700);
      }
    }
    ctx.restore();
    // Lubber line and digital readout.
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath();
    ctx.moveTo(cx - 7, y + 44);
    ctx.lineTo(cx + 7, y + 44);
    ctx.lineTo(cx, y + 34);
    ctx.closePath();
    ctx.fill();
    this.panel(cx - 34, y + 48, 68, 30, 8);
    this.text(`${String(deg).padStart(3, '0')}°`, cx, y + 64, 17, '#ffffff', 'center', 800);
  }

  tape(x, y, w, h, value, step, format, label, dangerBelow = null) {
    const ctx = this.ctx;
    this.panel(x, y, w, h, 12);
    const cy = y + h / 2;
    const pxPerUnit = h / (step * 6);
    ctx.save();
    roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 10);
    ctx.clip();
    const base = Math.round(value / step) * step;
    for (let i = -4; i <= 4; i += 1) {
      const v = base + i * step;
      if (v < 0) continue;
      const ty = cy - (v - value) * pxPerUnit;
      if (ty < y + 28 || ty > y + h - 10 || Math.abs(ty - cy) < 26) continue;
      ctx.strokeStyle = 'rgba(255,238,218,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + w - 16, ty);
      ctx.lineTo(x + w - 6, ty);
      ctx.stroke();
      this.text(format(v), x + w - 22, ty, 12.5, COLOURS.hudDim, 'right', 600);
    }
    if (dangerBelow !== null) {
      const dy = cy - (dangerBelow - value) * pxPerUnit;
      ctx.fillStyle = 'rgba(255,93,93,0.35)';
      ctx.fillRect(x + 4, Math.max(y + 4, dy), 7, y + h - 4 - Math.max(y + 4, dy));
    }
    ctx.restore();
    // Current value box.
    roundRect(ctx, x + 6, cy - 17, w - 12, 34, 8);
    ctx.fillStyle = 'rgba(255,180,84,0.92)';
    ctx.fill();
    this.text(format(Math.round(value)), x + w / 2, cy + 1, 19, COLOURS.ink, 'center', 800);
    this.text(label, x + w / 2, y + 15, 10.5, COLOURS.accentSoft, 'center', 700);
  }

  drawSpeedTape(w, h, plane) {
    const knots = toKnots(plane.speed);
    this.tape(18, h * 0.3, 96, Math.min(270, h * 0.36), knots, 20,
      (v) => String(v), 'AIRSPEED KT', 52);
  }

  drawAltitudeTape(w, h, plane) {
    const feet = toFeet(Math.max(0, plane.y));
    this.tape(w - 114, h * 0.3, 96, Math.min(270, h * 0.36), feet, 200,
      (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)), 'ALTITUDE FT');
    // Vertical speed needle under the tape.
    const fpm = toFpm(plane.verticalSpeed);
    const x = w - 114;
    const y = h * 0.3 + Math.min(270, h * 0.36) + 10;
    this.panel(x, y, 96, 40, 10);
    const colour = fpm > 60 ? COLOURS.good : fpm < -420 ? COLOURS.danger : COLOURS.hudText;
    this.text(`${fpm > 0 ? '+' : ''}${fpm}`, x + 48, y + 15, 15, colour, 'center', 800);
    this.text('FT / MIN', x + 48, y + 31, 9, COLOURS.hudDim, 'center', 700);
  }

  bar(x, y, w, frac, colour, label, valueText) {
    const ctx = this.ctx;
    this.text(label, x, y, 10.5, COLOURS.accentSoft, 'left', 700);
    this.text(valueText, x + w, y, 11.5, COLOURS.hudText, 'right', 700);
    roundRect(ctx, x, y + 9, w, 11, 5.5);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
    const fillW = Math.max(0, clamp(frac, 0, 1) * w);
    if (fillW > 4) {
      roundRect(ctx, x, y + 9, fillW, 11, 5.5);
      ctx.fillStyle = colour;
      ctx.fill();
    }
  }

  drawGauges(w, h, plane) {
    const x = 18;
    const y = h - 148;
    const width = 196;
    this.panel(x, y, width, 132, 14);
    this.bar(x + 14, y + 20, width - 28, plane.throttle, COLOURS.accent,
      'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
    this.bar(x + 14, y + 58, width - 28, plane.fuel / 100,
      plane.fuel < 18 ? COLOURS.danger : COLOURS.teal,
      'FUEL', `${Math.round(plane.fuel)}%`);
    this.bar(x + 14, y + 96, width - 28, plane.hull / 100,
      plane.hull < 40 ? COLOURS.danger : COLOURS.good,
      'HULL', `${Math.round(plane.hull)}%`);
    // Gear and flap lamps.
    const lamp = (lx, ly, label, on, colour) => {
      const ctx = this.ctx;
      roundRect(ctx, lx, ly, 80, 22, 6);
      ctx.fillStyle = on ? colour : 'rgba(255,255,255,0.1)';
      ctx.fill();
      this.text(label, lx + 40, ly + 12, 11, on ? COLOURS.ink : COLOURS.hudDim, 'center', 800);
    };
    lamp(x + width + 10, y + 6, plane.gear ? 'GEAR ▼' : 'GEAR ▲', plane.gear, COLOURS.good);
    lamp(x + width + 10, y + 36, `FLAP ${plane.flaps}`, plane.flaps > 0, COLOURS.accent);
    lamp(x + width + 10, y + 66, plane.airborne ? 'AIRBORNE' : 'ON GROUND', plane.airborne, COLOURS.teal);
  }

  drawHorizon(w, h, plane) {
    const ctx = this.ctx;
    const cx = w / 2;
    const cy = h - 78;
    const r = 58;
    this.panel(cx - r - 12, cy - r - 12, (r + 12) * 2, (r + 12) * 2, 18);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-plane.roll);
    const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.15;
    const sky = ctx.createLinearGradient(0, -r * 2, 0, pitchPx);
    sky.addColorStop(0, '#3f6ea8');
    sky.addColorStop(1, '#9fd0e8');
    ctx.fillStyle = sky;
    ctx.fillRect(-r * 2, -r * 2, r * 4, r * 2 + pitchPx);
    const ground = ctx.createLinearGradient(0, pitchPx, 0, r * 2);
    ground.addColorStop(0, '#a9713f');
    ground.addColorStop(1, '#6e4525');
    ctx.fillStyle = ground;
    ctx.fillRect(-r * 2, pitchPx, r * 4, r * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-r * 2, pitchPx - 1.2, r * 4, 2.4);
    // Pitch ladder.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.4;
    for (const deg of [-20, -10, 10, 20]) {
      const ly = pitchPx - deg * r * 0.033;
      const len = Math.abs(deg) === 10 ? r * 0.42 : r * 0.26;
      ctx.beginPath();
      ctx.moveTo(-len, ly);
      ctx.lineTo(-len * 0.35, ly);
      ctx.moveTo(len * 0.35, ly);
      ctx.lineTo(len, ly);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed aircraft symbol and bank pointer.
    ctx.strokeStyle = COLOURS.accent;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx - r * 0.2, cy);
    ctx.lineTo(cx - r * 0.2, cy + 7);
    ctx.moveTo(cx + r * 0.62, cy);
    ctx.lineTo(cx + r * 0.2, cy);
    ctx.lineTo(cx + r * 0.2, cy + 7);
    ctx.stroke();
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();
    const bankA = -Math.PI / 2 - plane.roll;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(bankA) * (r - 2), cy + Math.sin(bankA) * (r - 2));
    ctx.lineTo(cx + Math.cos(bankA + 0.09) * (r - 13), cy + Math.sin(bankA + 0.09) * (r - 13));
    ctx.lineTo(cx + Math.cos(bankA - 0.09) * (r - 13), cy + Math.sin(bankA - 0.09) * (r - 13));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = COLOURS.hudEdge;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawMinimap(w, h, plane, mission) {
    const ctx = this.ctx;
    const size = 172;
    const x = w - size - 18;
    const y = h - size - 44;
    const cx = x + size / 2;
    const cy = y + size / 2;
    const range = 6800; // metres across the chart
    const px = (wx) => cx + ((wx - 400) / range) * size;
    const py = (wz) => cy - ((wz - 1400) / range) * size;
    this.panel(x, y, size, size + 24, 14);
    ctx.save();
    roundRect(ctx, x + 6, y + 6, size - 12, size - 12, 10);
    ctx.clip();
    const sea = ctx.createLinearGradient(x, y, x, y + size);
    sea.addColorStop(0, '#1d5f7a');
    sea.addColorStop(1, '#2a7d94');
    ctx.fillStyle = sea;
    ctx.fillRect(x, y, size, size);
    for (const isle of ISLANDS) {
      const r = (isle.radius / range) * size;
      ctx.fillStyle = '#e8d9a8';
      ctx.beginPath();
      ctx.ellipse(px(isle.x), py(isle.z), r * 0.86, r * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6fae62';
      ctx.beginPath();
      ctx.ellipse(px(isle.x), py(isle.z), r * 0.68, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4d8a52';
      ctx.beginPath();
      ctx.ellipse(px(isle.x), py(isle.z), r * 0.36, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Strips as white bars, rings as gold circles.
    for (const r of RUNWAYS) {
      ctx.save();
      ctx.translate(px(r.x), py(r.z));
      ctx.rotate(-r.heading);
      ctx.fillStyle = '#ffffff';
      const len = (r.length / range) * size;
      ctx.fillRect(-1.6, -len / 2, 3.2, len);
      ctx.restore();
    }
    if (mission) {
      mission.mission.objectives.forEach((obj, i) => {
        if (obj.type !== 'ring' && obj.type !== 'lowpass') return;
        ctx.strokeStyle = i === mission.step ? COLOURS.accent
          : i < mission.step ? COLOURS.good : 'rgba(160,230,220,0.8)';
        ctx.lineWidth = i === mission.step ? 2.6 : 1.6;
        ctx.beginPath();
        ctx.arc(px(obj.x), py(obj.z), Math.max(4, (obj.r / range) * size), 0, Math.PI * 2);
        ctx.stroke();
      });
    }
    // The courier herself, nose pointing along her heading.
    ctx.save();
    ctx.translate(px(plane.x), py(plane.z));
    ctx.rotate(plane.heading);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = COLOURS.ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    this.text('ISLAND CHART · N ↑', cx, y + size + 11, 10, COLOURS.accentSoft, 'center', 700);
  }

  drawMissionBanner(w, h, plane, mission, time) {
    if (!mission) return;
    const ctx = this.ctx;
    const x = 18;
    const y = 16;
    const width = Math.min(372, w * 0.34);
    this.panel(x, y, width, 104, 14);
    this.text(mission.mission.name.toUpperCase(), x + 16, y + 20, 12, COLOURS.accent, 'left', 800);
    const obj = mission.objective;
    const label = mission.finished
      ? 'Sortie complete — well flown.'
      : mission.failed
        ? 'Sortie failed.'
        : obj ? obj.label : '';
    this.wrapText(label, x + 16, y + 44, width - 92, 16.5, COLOURS.hudText, 700);
    const mins = Math.floor(mission.elapsed / 60);
    const secs = Math.floor(mission.elapsed % 60);
    this.text(
      `⏱ ${mins}:${String(secs).padStart(2, '0')}   ★ ${mission.score}`,
      x + 16, y + 88, 14, COLOURS.hudDim, 'left', 700,
    );
    // Objective progress pips.
    mission.mission.objectives.forEach((o, i) => {
      ctx.fillStyle = i < mission.step ? COLOURS.good
        : i === mission.step ? COLOURS.accent : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(x + width - 16 - (mission.mission.objectives.length - 1 - i) * 17, y + 19, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Guidance arrow + range to the objective.
    const guide = mission.guidance(plane);
    if (guide && !mission.finished && !mission.failed) {
      const rel = wrapAngle(guide.bearing - plane.heading);
      const ax = x + width - 42;
      const ay = y + 42;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(rel);
      ctx.fillStyle = COLOURS.accent;
      ctx.beginPath();
      ctx.moveTo(0, -17);
      ctx.lineTo(10, 9);
      ctx.lineTo(0, 3);
      ctx.lineTo(-10, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const distText = guide.distance > 950
        ? `${(guide.distance / 1000).toFixed(1)} km`
        : `${Math.round(guide.distance)} m`;
      this.text(distText, ax, ay + 28, 12.5, COLOURS.hudText, 'center', 800);
      if (Math.abs(guide.altitudeDelta) > 45) {
        this.text(
          guide.altitudeDelta > 0 ? `▲ ${Math.round(guide.altitudeDelta)} m` : `▼ ${Math.round(-guide.altitudeDelta)} m`,
          ax, ay + 45, 10.5, COLOURS.hudDim, 'center', 700,
        );
      }
    }

    // Transient radio-style message under the banner.
    if (mission.message && time < mission.messageUntil) {
      const fade = clamp((mission.messageUntil - time) / 0.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = fade;
      const msgW = Math.min(560, w * 0.6);
      this.panel(w / 2 - msgW / 2, 128, msgW, 42, 12);
      this.text(mission.message, w / 2, 150, 16, '#ffffff', 'center', 700);
      ctx.restore();
    }
    void h;
  }

  drawWarnings(w, h, plane, mission, time) {
    const ctx = this.ctx;
    const warnings = [];
    if (plane.stalled) warnings.push(['STALL', COLOURS.danger]);
    if (plane.fuel <= 0 && plane.airborne) warnings.push(['ENGINE OUT — GLIDE!', COLOURS.danger]);
    else if (plane.fuel < 15) warnings.push(['LOW FUEL', COLOURS.accent]);
    if (!plane.gear && plane.airborne && plane.y - plane.groundY < 130 && plane.verticalSpeed < -1) {
      warnings.push(['GEAR UP', COLOURS.danger]);
    }
    if (plane.hull < 35) warnings.push(['AIRFRAME CRITICAL', COLOURS.danger]);
    warnings.forEach(([label, colour], i) => {
      const flash = 0.65 + 0.35 * Math.sin(time * 9);
      ctx.save();
      ctx.globalAlpha = flash;
      const y = h * 0.24 + i * 46;
      roundRect(ctx, w / 2 - 108, y - 19, 216, 38, 10);
      ctx.fillStyle = 'rgba(60,12,12,0.72)';
      ctx.fill();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.stroke();
      this.text(label, w / 2, y + 1, 19, colour, 'center', 900);
      ctx.restore();
    });
    void mission;
  }

  wrapText(str, x, y, maxWidth, size, colour, weight = 600) {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px ${FONT}`;
    const words = str.split(' ');
    let line = '';
    let ly = y;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        this.text(line, x, ly, size, colour, 'left', weight);
        line = word;
        ly += size * 1.28;
      } else {
        line = test;
      }
    }
    if (line) this.text(line, x, ly, size, colour, 'left', weight);
    return ly;
  }

  drawTitle(w, h, selected, time) {
    const ctx = this.ctx;
    // Soft dawn wash so the panel reads over the scenic backdrop.
    const wash = ctx.createLinearGradient(0, 0, w, 0);
    wash.addColorStop(0, 'rgba(16,28,48,0.66)');
    wash.addColorStop(0.55, 'rgba(16,28,48,0.34)');
    wash.addColorStop(1, 'rgba(16,28,48,0.05)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    const x = Math.max(36, w * 0.055);
    let y = h * 0.1;
    this.text('✉  THE DAWN MAIL RUN', x, y, 15, COLOURS.accent, 'left', 800);
    y += 56;
    ctx.fillStyle = '#fff7e8';
    ctx.font = `900 ${clamp(w * 0.052, 42, 72)}px Georgia, 'Times New Roman', serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(10,20,36,0.65)';
    ctx.shadowBlur = 16;
    ctx.fillText(TITLE, x, y);
    ctx.shadowBlur = 0;
    y += clamp(w * 0.042, 36, 54);
    this.text(SUBTITLE.toUpperCase(), x + 3, y, 21, COLOURS.accentSoft, 'left', 800);
    y += 34;
    this.wrapText(
      'Fly the mail between island strips under the aurora. Thread the rings, '
      + 'mind the fuel gauge, and grease every landing.',
      x, y, Math.min(470, w * 0.42), 16.5, 'rgba(255,244,226,0.94)', 600,
    );
    y += 66;

    MISSIONS.forEach((m, i) => {
      const cardW = Math.min(500, w * 0.46);
      const cardH = 64;
      const active = i === selected;
      roundRect(ctx, x, y, cardW, cardH, 14);
      ctx.fillStyle = active ? 'rgba(255,180,84,0.92)' : 'rgba(12,28,42,0.62)';
      ctx.fill();
      ctx.strokeStyle = active ? '#ffffff' : COLOURS.hudEdge;
      ctx.lineWidth = active ? 2 : 1.2;
      ctx.stroke();
      this.text(`${i + 1}`, x + 24, y + cardH / 2, 24,
        active ? COLOURS.ink : COLOURS.accent, 'center', 900);
      this.text(m.name, x + 50, y + 21, 16.5,
        active ? COLOURS.ink : '#ffffff', 'left', 800);
      this.text(m.brief, x + 50, y + 44, 12,
        active ? 'rgba(16,32,46,0.8)' : COLOURS.hudDim, 'left', 600);
      y += cardH + 12;
    });

    y += 8;
    const pulse = 0.78 + 0.22 * Math.sin(time * 3.2);
    ctx.save();
    ctx.globalAlpha = pulse;
    this.text('Press ENTER to start engines', x, y, 19, '#ffffff', 'left', 800);
    ctx.restore();
    y += 30;
    this.text(
      'Shift throttle · arrows fly · G gear · F flaps · H help',
      x, y, 13.5, 'rgba(255,238,218,0.85)', 'left', 600,
    );
  }

  centredPanel(w, h, pw, ph) {
    const x = w / 2 - pw / 2;
    const y = h / 2 - ph / 2;
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10,20,34,0.45)';
    ctx.fillRect(0, 0, w, h);
    roundRect(ctx, x, y, pw, ph, 20);
    ctx.fillStyle = 'rgba(13,30,45,0.92)';
    ctx.fill();
    ctx.strokeStyle = COLOURS.hudEdge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    return { x, y };
  }

  drawPause(w, h) {
    const { x, y } = this.centredPanel(w, h, 420, 250);
    this.text('Paused', w / 2, y + 58, 36, '#ffffff', 'center', 900);
    this.text('The mail can wait a moment.', w / 2, y + 102, 15.5, COLOURS.hudDim, 'center', 600);
    this.text('P resume · R restart sortie · H help', w / 2, y + 150, 15, COLOURS.accentSoft, 'center', 700);
    this.text('M mute', w / 2, y + 184, 14, COLOURS.hudDim, 'center', 600);
    void x;
  }

  drawHelp(w, h) {
    const pw = Math.min(620, w * 0.86);
    const ph = 120 + CONTROL_LINES.length * 34;
    const { x, y } = this.centredPanel(w, h, pw, ph);
    this.text('How to fly the courier', w / 2, y + 44, 27, '#ffffff', 'center', 900);
    CONTROL_LINES.forEach(([keys, what], i) => {
      const ly = y + 92 + i * 34;
      this.text(keys, x + 42, ly, 15, COLOURS.accent, 'left', 800);
      this.text(what, x + pw * 0.47, ly, 15, COLOURS.hudText, 'left', 600);
    });
    this.text(
      'Bank to turn. Slow + steep bank = stall. Land gently, aligned, gear down.',
      w / 2, y + ph - 30, 13.5, COLOURS.hudDim, 'center', 600,
    );
  }

  drawDebrief(w, h, mission, plane) {
    const ctx = this.ctx;
    const success = mission.finished && !mission.failed;
    const { y } = this.centredPanel(w, h, Math.min(560, w * 0.88), 380);
    this.text(success ? '✉  Mail delivered' : 'Sortie over', w / 2, y + 56, 36,
      success ? COLOURS.good : COLOURS.danger, 'center', 900);
    const reason = mission.failed || plane.crashReason
      || (mission.landingGrade === 'greased'
        ? 'A greaser. The keeper barely looked up from his tea.'
        : 'Down safe, sack intact, kettle on.');
    this.wrapText(reason, w / 2 - 220, y + 104, 440, 16, COLOURS.hudText, 600);
    const mins = Math.floor(mission.elapsed / 60);
    const secs = Math.floor(mission.elapsed % 60);
    const rows = [
      ['Score', String(mission.score)],
      ['Time', `${mins}:${String(secs).padStart(2, '0')}  (par ${Math.floor(mission.mission.par / 60)}:${String(mission.mission.par % 60).padStart(2, '0')})`],
      ['Rings threaded', String(mission.ringsHit)],
      ['Fuel remaining', `${Math.round(plane.fuel)}%`],
      ['Hull', `${Math.round(plane.hull)}%`],
    ];
    rows.forEach(([k, v], i) => {
      const ly = y + 162 + i * 32;
      this.text(k, w / 2 - 200, ly, 15.5, COLOURS.hudDim, 'left', 600);
      this.text(v, w / 2 + 200, ly, 16.5, '#ffffff', 'right', 800);
    });
    const next = success && mission.index < MISSIONS.length - 1;
    this.text(
      next ? 'ENTER next sortie · R fly it again' : 'ENTER title screen · R fly it again',
      w / 2, y + 342, 15.5, COLOURS.accentSoft, 'center', 800,
    );
    void ctx;
    void lerp;
  }
}
