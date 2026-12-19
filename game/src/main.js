// Aurora Courier: Island Circuit — game shell. Owns the screen state
// machine (title / flying / paused / help / debrief), the fixed-step
// simulation loop, mission bookkeeping, and the deterministic screenshot
// scenes (?shot=cover|rings|landing|title&seed=1) used for the entry's
// cover images. Rendering, physics, input and sound live in their own
// modules; this file only conducts them.

import { clamp, TITLE } from './config.js';
import { makePlane, placeOnRunway, poseInFlight, stepPlane } from './physics.js';
import { runwayById } from './terrain.js';
import { MISSIONS, MissionRunner } from './missions.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { SoundBoard } from './audio.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const hud = new Hud(renderer.ctx);
const input = new Input(canvas);
const sound = new SoundBoard();
const plane = makePlane();
const mission = new MissionRunner(0);

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const SHOT_TIME = 14.37; // frozen dawn moment for reproducible screenshots

let screen = 'title'; // title | flying | paused | help | debrief
let selectedMission = 0;
let time = 0;
let lastStamp = performance.now();
let accumulator = 0;
let endTimer = 0;
let stallBeepAt = 0;
let titleOrbit = 0;
let bestScore = Number(window.localStorage?.getItem('aurora-courier-best') || 0);

renderer.resize();
window.addEventListener('resize', () => renderer.resize());

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function startMission(index) {
  selectedMission = index;
  mission.start(index);
  placeOnRunway(plane, runwayById('home'), MISSIONS[index].fuel);
  renderer.updateCamera(plane, 0, true);
  screen = 'flying';
  endTimer = 0;
  sound.unlock();
  announce(`${MISSIONS[index].name}. ${MISSIONS[index].brief}`);
}

function toTitle() {
  screen = 'title';
  poseTitleBackdrop();
}

function poseTitleBackdrop() {
  // A slow scenic circuit over Home Isle behind the title panel.
  poseInFlight(plane, {
    x: -900, y: 470, z: -2400, heading: 0.36, pitch: 0.04, roll: 0.3,
    speed: 60, throttle: 0.7, fuel: 84, hull: 100, gear: false, flaps: 0,
    gamma: 0.02, verticalSpeed: 1.2, propAngle: 2.1,
  });
  mission.start(selectedMission);
  mission.step = 1; // first ring glows over the bay in the backdrop
  renderer.updateCamera(plane, 0, true);
}

// --- Deterministic screenshot scenes --------------------------------------
// Each poses the plane, mission and camera so a single rendered frame
// tells the story: banking over the coast, threading a ring, on final
// approach, and the title over the archipelago.
function poseShot(name) {
  if (name === 'cover') {
    mission.start(0);
    mission.step = 1;
    mission.elapsed = 47;
    mission.score = 0;
    poseInFlight(plane, {
      x: -520, y: 480, z: -1750, heading: 0.19, pitch: 0.06, roll: 0.34,
      speed: 63, throttle: 0.74, fuel: 78, hull: 96, gear: false, flaps: 0,
      gamma: 0.03, verticalSpeed: 1.9, propAngle: 1.2,
    });
    screen = 'flying';
  } else if (name === 'rings') {
    mission.start(1);
    mission.step = 2;
    mission.elapsed = 96;
    mission.score = 620;
    mission.ringsHit = 1;
    poseInFlight(plane, {
      x: 1880, y: 492, z: 2340, heading: 0.59, pitch: 0.03, roll: -0.2,
      speed: 66, throttle: 0.8, fuel: 61, hull: 100, gear: false, flaps: 0,
      gamma: 0.04, verticalSpeed: 2.6, propAngle: 3.4,
    });
    screen = 'flying';
  } else if (name === 'landing') {
    mission.start(0);
    mission.step = 4;
    mission.elapsed = 138;
    mission.score = 1740;
    mission.ringsHit = 3;
    poseInFlight(plane, {
      x: 6, y: 128, z: -1060, heading: 0.01, pitch: -0.045, roll: 0.05,
      speed: 45, throttle: 0.3, fuel: 64, hull: 100, gear: true, flaps: 2,
      gamma: -0.085, verticalSpeed: -3.8, propAngle: 0.6,
    });
    screen = 'flying';
  } else {
    selectedMission = 0;
    poseTitleBackdrop();
    screen = 'title';
  }
  renderer.updateCamera(plane, 0, true);
  time = SHOT_TIME;
}

// --- Actions ---------------------------------------------------------------
function handleActions(actions) {
  for (const action of actions) {
    if (action === 'pointer') sound.unlock();
    if (screen === 'title') {
      if (action.startsWith('mission-')) {
        selectedMission = Number(action.slice(-1));
        poseTitleBackdrop();
      }
      if (action === 'confirm' || action === 'pointer') startMission(selectedMission);
      if (action === 'help') screen = 'help';
      continue;
    }
    if (screen === 'help') {
      if (action === 'help' || action === 'pause' || action === 'confirm') {
        screen = plane.airborne || mission.step > 0 ? 'flying' : 'title';
        if (screen === 'title') poseTitleBackdrop();
      }
      continue;
    }
    if (screen === 'paused') {
      if (action === 'pause' || action === 'confirm') screen = 'flying';
      if (action === 'restart') startMission(mission.index);
      if (action === 'help') screen = 'help';
      continue;
    }
    if (screen === 'debrief') {
      if (action === 'restart') startMission(mission.index);
      if (action === 'confirm') {
        if (mission.finished && !mission.failed && mission.index < MISSIONS.length - 1) {
          startMission(mission.index + 1);
        } else {
          toTitle();
        }
      }
      continue;
    }
    // Flying.
    if (action === 'pause') screen = 'paused';
    if (action === 'help') screen = 'help';
    if (action === 'restart') startMission(mission.index);
    if (action === 'camera') renderer.cameraMode = (renderer.cameraMode + 1) % 2;
    if (action === 'mute') {
      const muted = sound.toggleMute();
      mission.say(muted ? 'Sound off' : 'Sound on', time, 2);
    }
    if (action === 'gear' && plane.airborne) {
      plane.gear = !plane.gear;
      sound.play('gear');
      mission.say(plane.gear ? 'Gear down, three greens' : 'Gear up', time, 2.5);
    }
    if (action === 'flaps') {
      plane.flaps = (plane.flaps + 1) % 3;
      mission.say(
        plane.flaps === 0 ? 'Flaps up' : `Flaps ${plane.flaps} notch${plane.flaps > 1 ? 'es' : ''}`,
        time, 2.5,
      );
    }
  }
}

// --- Simulation ------------------------------------------------------------
function simulate(dt) {
  const controls = input.read();
  const events = stepPlane(plane, controls, dt, time);
  for (const event of events) {
    sound.play(event);
    if (event === 'liftoff') announce('Airborne');
    if (event === 'fuel-empty') mission.say('Engine coughs and quits — glide for a strip!', time, 6);
    if (event === 'crash') {
      mission.onCrash(plane.crashReason, time);
      renderer.shake = 1;
    }
    if (event === 'touchdown' && plane.touchdown) {
      const td = plane.touchdown;
      if (td.runwayId) {
        const counted = mission.onLanding(td.grade, td.runwayId, time);
        if (counted) sound.play('complete');
      } else if (td.reason) {
        mission.say(td.reason, time, 5);
      }
      if (td.damage >= 18) renderer.shake = Math.max(renderer.shake, 0.55);
    }
  }
  const missionEvents = mission.update(plane, time, dt);
  for (const event of missionEvents) sound.play(event);
  if (plane.stalled && time > stallBeepAt) {
    sound.play('stall');
    stallBeepAt = time + 0.85;
  }
  // Sortie end: debrief once she has stopped, or shortly after a crash.
  if (mission.finished || mission.failed) {
    endTimer += dt;
    const stopped = !plane.airborne && plane.speed < 5;
    if ((stopped && endTimer > 1.1) || endTimer > 6 || (plane.crashed && endTimer > 1.6)) {
      screen = 'debrief';
      if (mission.score > bestScore) {
        bestScore = mission.score;
        try { window.localStorage?.setItem('aurora-courier-best', String(bestScore)); } catch { /* private mode */ }
      }
      announce(mission.finished ? 'Sortie complete' : 'Sortie failed');
    }
  }
}

function frame(stamp) {
  requestAnimationFrame(frame);
  const rawDt = Math.min((stamp - lastStamp) / 1000, 0.1);
  lastStamp = stamp;

  if (shot) {
    // Frozen scene: render the posed frame, identical every load.
    renderer.draw({ plane, mission, time, planeXFrac: screen === 'title' ? 0.7 : 0.5 });
    hud.draw({
      w: renderer.w, h: renderer.h, plane, mission, time, screen, selectedMission,
    });
    return;
  }

  handleActions(input.drainActions());

  if (screen === 'title') {
    time += rawDt;
    titleOrbit += rawDt * 0.028;
    // Gentle circuit so the backdrop lives behind the panel.
    const r = 1750;
    plane.x = Math.sin(titleOrbit) * r - 200;
    plane.z = -Math.cos(titleOrbit) * r + 200;
    plane.heading = titleOrbit + Math.PI / 2 + Math.PI;
    plane.roll = 0.3;
    plane.propAngle += rawDt * 30;
    renderer.updateCamera(plane, rawDt);
  } else if (screen === 'flying') {
    // Fixed-step physics at 120 Hz for stable landings at any refresh rate.
    accumulator += rawDt;
    const step = 1 / 120;
    let guard = 0;
    while (accumulator >= step && guard < 16) {
      time += step;
      simulate(step);
      accumulator -= step;
      guard += 1;
      if (screen !== 'flying') break;
    }
    renderer.updateCamera(plane, rawDt);
  } else {
    time += rawDt * 0.25; // paused/help/debrief: world idles, aurora drifts
    renderer.updateCamera(plane, rawDt);
  }

  sound.update(plane, screen === 'flying');
  renderer.draw({ plane, mission, time, planeXFrac: screen === 'title' ? 0.7 : 0.5 });
  hud.draw({
    w: renderer.w, h: renderer.h, plane, mission, time, screen, selectedMission,
  });
}

// Touch buttons (shown by CSS only on coarse pointers).
function wireTouch() {
  const bind = (id, on, off) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); sound.unlock(); on(); });
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  };
  bind('touch-left', () => { input.touch.roll = -1; }, () => { input.touch.roll = 0; });
  bind('touch-right', () => { input.touch.roll = 1; }, () => { input.touch.roll = 0; });
  bind('touch-up', () => { input.touch.pitch = 1; }, () => { input.touch.pitch = 0; });
  bind('touch-down', () => { input.touch.pitch = -1; }, () => { input.touch.pitch = 0; });
  bind('touch-throttle', () => { input.touch.throttle = 1; }, () => { input.touch.throttle = 0; });
  bind('touch-brake', () => { input.touch.throttle = -1; }, () => { input.touch.throttle = 0; });
}

document.title = `${TITLE}: Island Circuit`;
wireTouch();
if (shot) poseShot(shot);
else poseTitleBackdrop();
announce(`${TITLE}. Press Enter to start engines.`);
requestAnimationFrame(frame);

export { clamp };
