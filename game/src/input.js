// Keyboard, mouse and touch controls, normalised into one controls object
// the physics step can read. Also owns the one-shot action keys (gear,
// flaps, pause, help, restart) as an event queue for main.js.

import { clamp } from './config.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouseSteer = false;
    this.mouseX = 0;
    this.mouseY = 0;
    this.touch = { pitch: 0, roll: 0, throttle: 0 };
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === 'g') this.actions.push('gear');
        if (k === 'f') this.actions.push('flaps');
        if (k === 'p' || k === 'escape') this.actions.push('pause');
        if (k === 'h') this.actions.push('help');
        if (k === 'r') this.actions.push('restart');
        if (k === 'm') this.actions.push('mute');
        if (k === 'enter' || k === ' ') this.actions.push('confirm');
        if (k === '1') this.actions.push('mission-0');
        if (k === '2') this.actions.push('mission-1');
        if (k === '3') this.actions.push('mission-2');
        if (k === 'c') this.actions.push('camera');
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointerdown', (e) => {
      this.mouseSteer = true;
      this.updateMouse(e, canvas);
      this.actions.push('pointer');
    });
    window.addEventListener('pointermove', (e) => {
      if (this.mouseSteer) this.updateMouse(e, canvas);
    });
    window.addEventListener('pointerup', () => { this.mouseSteer = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle = clamp((this.wheelThrottle || 0) - Math.sign(e.deltaY) * 0.6, -1.2, 1.2);
    }, { passive: false });
    this.wheelThrottle = 0;
  }

  updateMouse(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    this.mouseX = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.mouseY = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
  }

  // Continuous controls for this frame.
  read() {
    const k = this.keys;
    let pitch = 0;
    let roll = 0;
    let throttleDelta = 0;
    if (k.has('arrowup') || k.has('w')) pitch -= 1;   // push: nose down
    if (k.has('arrowdown') || k.has('s')) pitch += 1; // pull: nose up
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (k.has('shift')) throttleDelta += 1;
    if (k.has('control')) throttleDelta -= 1;
    if (k.has('q')) throttleDelta -= 1;
    if (k.has('e')) throttleDelta += 1;
    if (this.mouseSteer) {
      roll += this.mouseX * 1.15;
      pitch += -this.mouseY * 0.9;
    }
    throttleDelta += this.touch.throttle;
    pitch += this.touch.pitch;
    roll += this.touch.roll;
    if (Math.abs(this.wheelThrottle) > 0.01) {
      throttleDelta += this.wheelThrottle;
      this.wheelThrottle *= 0.72;
    }
    return {
      pitch: clamp(pitch, -1, 1),
      roll: clamp(roll, -1, 1),
      throttleDelta: clamp(throttleDelta, -1.4, 1.4),
      brake: k.has('b') || k.has(' '),
    };
  }

  drainActions() {
    const out = this.actions;
    this.actions = [];
    return out;
  }
}

export const CONTROL_LINES = [
  ['Shift / Ctrl or E / Q', 'Throttle up / down (or mouse wheel)'],
  ['↑ ↓ or W / S', 'Push / pull the stick'],
  ['← → or A / D', 'Bank left / right (hold mouse to steer)'],
  ['G', 'Landing gear'],
  ['F', 'Flaps (two notches)'],
  ['B or Space', 'Wheel brakes'],
  ['C', 'Camera: chase / high chase'],
  ['P', 'Pause · H help · R restart sortie'],
  ['1 · 2 · 3', 'Choose sortie on the title screen'],
];
