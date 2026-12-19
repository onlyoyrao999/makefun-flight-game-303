// The morning's mail run: three sorties, each a chain of objectives.
// An objective is a ring to thread, a strip to land on, a takeoff to make,
// or a low pass over a landmark. Physics reports events; this module
// decides what they mean for the mission.

export const MISSIONS = [
  {
    id: 'dawn-rings',
    name: 'Sortie 1 · Dawn Rings',
    brief: 'Take off from Home Strip and thread the three training rings over the bay.',
    fuel: 100,
    par: 150,
    objectives: [
      { type: 'takeoff', label: 'Take off from Home Strip' },
      { type: 'ring', x: 60, y: 300, z: 1150, r: 95, heading: 0, label: 'Thread ring 1 over the bay' },
      { type: 'ring', x: 760, y: 380, z: 2050, r: 90, heading: 0.65, label: 'Thread ring 2 toward Gull Rock' },
      { type: 'ring', x: -420, y: 330, z: 2850, r: 85, heading: -0.9, label: 'Thread ring 3, turning for home' },
      { type: 'land', runway: 'home', label: 'Land back at Home Strip' },
    ],
  },
  {
    id: 'brine-delivery',
    name: 'Sortie 2 · Brine Cay Delivery',
    brief: 'Carry the mail sack north-east to Brine Cay. Mind the fuel: the direct line crosses open sea.',
    fuel: 82,
    par: 240,
    objectives: [
      { type: 'takeoff', label: 'Take off with the mail sack aboard' },
      { type: 'ring', x: 1150, y: 460, z: 1650, r: 100, heading: 0.61, label: 'Climb through the departure gate' },
      { type: 'ring', x: 2150, y: 520, z: 2750, r: 95, heading: 0.61, label: 'Thread the mid-sea ring' },
      { type: 'land', runway: 'brine', label: 'Deliver: land at Brine Cay Strip' },
    ],
  },
  {
    id: 'lantern-circuit',
    name: 'Sortie 3 · Lantern Circuit',
    brief: 'A timed circuit: buzz the lighthouse low, round Far Lantern, and be home before the kettle boils.',
    fuel: 92,
    par: 210,
    objectives: [
      { type: 'takeoff', label: 'Take off from Home Strip' },
      { type: 'lowpass', x: -2050, y: 210, z: 2280, r: 260, maxAlt: 330, label: 'Low pass by the Gull Rock lighthouse' },
      { type: 'ring', x: 1500, y: 430, z: 3300, r: 90, heading: 1.15, label: 'Thread the northern ring' },
      { type: 'ring', x: 3950, y: 480, z: 1250, r: 90, heading: 1.85, label: 'Round Far Lantern through its ring' },
      { type: 'land', runway: 'home', label: 'Land at Home Strip to stop the clock' },
    ],
  },
];

export class MissionRunner {
  constructor(index = 0) {
    this.index = index;
    this.reset();
  }

  get mission() { return MISSIONS[this.index]; }
  get objective() { return this.mission.objectives[this.step] || null; }
  get done() { return this.step >= this.mission.objectives.length; }

  reset() {
    this.step = 0;
    this.elapsed = 0;
    this.score = 0;
    this.ringsHit = 0;
    this.message = '';
    this.messageUntil = 0;
    this.failed = null;
    this.finished = false;
    this.landingGrade = null;
  }

  start(index) {
    this.index = index;
    this.reset();
  }

  say(text, now, seconds = 4) {
    this.message = text;
    this.messageUntil = now + seconds;
  }

  // Called every frame with the plane state; returns event strings the
  // caller turns into sound and score popups.
  update(plane, now, dt) {
    const events = [];
    if (this.finished || this.failed) return events;
    if (plane.airborne || this.step > 0) this.elapsed += dt;
    const obj = this.objective;
    if (!obj) return events;

    if (obj.type === 'takeoff' && plane.airborne && plane.y > plane.groundY + 26) {
      this.advance(now, 'Airborne. The bay is yours.', events);
    } else if (obj.type === 'ring') {
      const d = Math.hypot(plane.x - obj.x, plane.y - obj.y, plane.z - obj.z);
      if (d < obj.r) {
        this.ringsHit += 1;
        const centred = 1 - d / obj.r;
        const points = 300 + Math.round(centred * 300);
        this.score += points;
        this.advance(now, `Ring threaded · +${points}`, events, 'ring');
      }
    } else if (obj.type === 'lowpass') {
      const d = Math.hypot(plane.x - obj.x, plane.z - obj.z);
      if (d < obj.r && plane.y < obj.maxAlt && plane.airborne) {
        this.score += 450;
        this.advance(now, 'Lighthouse buzzed, keeper waved · +450', events, 'ring');
      }
    }
    return events;
  }

  // A touchdown the physics judged survivable. Returns true if it counted.
  onLanding(grade, runwayId, now) {
    const obj = this.objective;
    if (!obj || obj.type !== 'land') return false;
    if (obj.runway !== runwayId) {
      this.say('Wrong strip — the mail goes elsewhere.', now, 5);
      return false;
    }
    this.landingGrade = grade;
    const points = grade === 'greased' ? 800 : grade === 'firm' ? 500 : 250;
    this.score += points;
    const parBonus = Math.max(0, Math.round((this.mission.par - this.elapsed) * 4));
    this.score += parBonus;
    this.step += 1;
    this.finished = true;
    this.say(
      `${grade === 'greased' ? 'Greased it on' : grade === 'firm' ? 'Firm arrival' : 'Arrived, mostly'} · +${points}` +
      (parBonus ? ` · time bonus +${parBonus}` : ''),
      now, 8,
    );
    return true;
  }

  onCrash(reason, now) {
    if (this.finished) return;
    this.failed = reason;
    this.say(reason, now, 8);
  }

  advance(now, text, events, kind = 'objective') {
    this.step += 1;
    this.say(text, now);
    events.push(kind);
    if (this.done && !this.finished) {
      // Objective chains that end without a landing still complete.
      this.finished = true;
    }
  }

  // Distance/bearing to the current objective for the HUD arrow.
  guidance(plane) {
    const obj = this.objective;
    if (!obj) return null;
    let tx = obj.x;
    let ty = obj.y;
    let tz = obj.z;
    if (obj.type === 'takeoff') { tx = plane.x; ty = plane.y + 120; tz = plane.z + 400; }
    if (obj.type === 'land') {
      // Aim at the threshold, a little above the strip.
      const table = { home: [0, 90, -120], brine: [2700, 100, 3560] };
      [tx, ty, tz] = table[obj.runway] || table.home;
    }
    const dx = tx - plane.x;
    const dz = tz - plane.z;
    return {
      distance: Math.hypot(dx, dz),
      altitudeDelta: ty - plane.y,
      bearing: Math.atan2(dx, dz),
      label: obj.label,
    };
  }
}
