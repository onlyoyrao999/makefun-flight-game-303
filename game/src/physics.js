// Flight model: a forgiving but honest little prop plane. Throttle and
// turn discipline matter — bank too hard at low speed and she stalls;
// arrive too fast or too steep and the hull pays for it.

import { clamp, lerp, wrapAngle, PLANE, WORLD } from './config.js';
import { terrainHeight, RUNWAYS, onRunway, runwayLocal } from './terrain.js';

export function makePlane() {
  return {
    x: 0, y: 48, z: -520,
    heading: 0, pitch: 0, roll: 0,
    gamma: 0,            // actual flight-path angle, lags the nose
    speed: 0, throttle: 0,
    fuel: 100, hull: 100,
    gear: true, flaps: 0, // flaps 0, 1 or 2 notches
    airborne: false, groundY: 46,
    verticalSpeed: 0, stalled: false,
    propAngle: 0, wheelSpin: 0,
    crashed: false, crashReason: '',
    touchdown: null,     // filled on the frame the wheels meet the ground
    spray: 0,            // dust/spray intensity while rolling
  };
}

// Park the plane on a strip, ready for departure.
export function placeOnRunway(plane, runway, fuel) {
  const back = runway.length / 2 - 90;
  plane.x = runway.x - Math.sin(runway.heading) * back;
  plane.z = runway.z - Math.cos(runway.heading) * back;
  plane.y = runway.alt + PLANE.gearHeight;
  plane.heading = runway.heading;
  plane.pitch = 0; plane.roll = 0; plane.gamma = 0;
  plane.speed = 0; plane.throttle = 0;
  plane.fuel = fuel; plane.hull = 100;
  plane.gear = true; plane.flaps = 0;
  plane.airborne = false; plane.crashed = false; plane.crashReason = '';
  plane.verticalSpeed = 0; plane.stalled = false; plane.touchdown = null;
  plane.groundY = runway.alt;
  return plane;
}

// Pose the plane mid-flight (used by the screenshot scenes).
export function poseInFlight(plane, pose) {
  Object.assign(plane, pose);
  plane.airborne = true;
  plane.crashed = false;
  plane.groundY = terrainHeight(plane.x, plane.z);
  plane.gamma = pose.gamma ?? pose.pitch ?? 0;
  return plane;
}

function windAt(time) {
  const gust = Math.sin(time * 0.7) * 0.6 + Math.sin(time * 1.9 + 1.3) * 0.4;
  return {
    x: -(WORLD.windBase + WORLD.windGust * gust) * 0.7,
    z: -(WORLD.windBase + WORLD.windGust * gust) * 0.7,
  };
}

// Advance the simulation. `controls` is {pitch, roll, throttleDelta,
// brake} with pitch/roll in [-1, 1]. Returns event strings for audio/HUD.
export function stepPlane(plane, controls, dt, time) {
  const events = [];
  if (plane.crashed) return events;
  plane.touchdown = null;
  dt = Math.min(dt, 0.05);

  // --- Throttle and engine -------------------------------------------------
  plane.throttle = clamp(
    plane.throttle + controls.throttleDelta * PLANE.maxThrottleRate * dt * 2.2,
    0, 1,
  );
  const engineOn = plane.fuel > 0;
  if (engineOn) {
    plane.fuel = Math.max(0, plane.fuel - plane.throttle * PLANE.fuelBurnCruise * dt);
    if (plane.fuel === 0) events.push('fuel-empty');
  }
  const thrust = engineOn ? plane.throttle * 15.5 : 0;

  // --- Aerodynamics --------------------------------------------------------
  const flapLift = plane.flaps * 0.09;
  const stallSpeed = PLANE.stallSpeed * (1 - flapLift) * (1 + Math.abs(plane.roll) * 0.35);
  plane.stalled = plane.airborne && plane.speed < stallSpeed;
  const drag = 0.0016 * plane.speed * plane.speed
    + plane.flaps * 0.55
    + (plane.gear && plane.airborne ? 0.35 : 0)
    + Math.abs(plane.roll) * plane.speed * 0.012;
  const gravityAlongPath = -9.81 * Math.sin(plane.gamma);
  let accel = thrust - drag + gravityAlongPath;
  if (!plane.airborne) {
    accel -= controls.brake ? 7.5 : 0.55; // rolling resistance / brakes
    if (plane.speed <= 0 && accel < 0) accel = 0;
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, PLANE.maxSpeed + 18);

  // --- Attitude ------------------------------------------------------------
  const authority = clamp(plane.speed / 46, 0.25, 1.15);
  if (plane.airborne || plane.speed > PLANE.rotateSpeed * 0.8) {
    plane.pitch = clamp(
      plane.pitch + controls.pitch * PLANE.pitchRate * authority * dt,
      -0.5, PLANE.maxPitch,
    );
  } else {
    plane.pitch = lerp(plane.pitch, 0, dt * 3);
  }
  if (plane.stalled) {
    // Nose drops, wing rocks: the classic warning, impossible to ignore.
    plane.pitch = lerp(plane.pitch, -0.34, dt * 1.6);
    plane.roll += Math.sin(time * 7) * 0.35 * dt;
  }
  plane.roll = clamp(
    plane.roll + controls.roll * PLANE.rollRate * authority * dt,
    -PLANE.maxRoll, PLANE.maxRoll,
  );
  if (controls.roll === 0 && plane.airborne) {
    plane.roll = lerp(plane.roll, 0, dt * 0.55); // gentle self-levelling
  }
  if (!plane.airborne) plane.roll = lerp(plane.roll, 0, dt * 6);

  // Banked lift turns the nose; rudder-free, like a well-rigged trainer.
  if (plane.airborne && plane.speed > 8) {
    const turnRate = (9.81 * Math.tan(plane.roll)) / Math.max(plane.speed, 18);
    plane.heading = wrapAngle(plane.heading + turnRate * dt);
  } else if (!plane.airborne && plane.speed > 2) {
    // Nose-wheel steering with the roll keys while rolling.
    plane.heading = wrapAngle(plane.heading + controls.roll * 0.22 * dt * clamp(plane.speed / 22, 0, 1));
  }

  // Flight path chases the nose, but lift decides how much it may climb.
  const liftFactor = clamp((plane.speed - stallSpeed * 0.72) / 26, 0, 1);
  const targetGamma = plane.airborne
    ? plane.pitch * liftFactor - (plane.stalled ? 0.3 : 0.015)
    : 0;
  plane.gamma = lerp(plane.gamma, targetGamma, dt * (plane.airborne ? 1.5 : 6));

  // --- Motion --------------------------------------------------------------
  const wind = windAt(time);
  const vx = Math.sin(plane.heading) * Math.cos(plane.gamma) * plane.speed + (plane.airborne ? wind.x : 0);
  const vz = Math.cos(plane.heading) * Math.cos(plane.gamma) * plane.speed + (plane.airborne ? wind.z : 0);
  const vy = Math.sin(plane.gamma) * plane.speed - (plane.stalled ? 6.5 : 0);
  plane.x += vx * dt;
  plane.z += vz * dt;
  plane.y += vy * dt;
  plane.verticalSpeed = lerp(plane.verticalSpeed, vy, dt * 4);
  plane.propAngle += dt * (4 + plane.throttle * 46 + plane.speed * 0.12);
  plane.wheelSpin += (plane.speed * dt) / 0.42;

  // Soft world edge: a friendly headwind turns you back toward the isles.
  const fromHome = Math.hypot(plane.x, plane.z - 1200);
  if (fromHome > 7200) {
    const back = Math.atan2(-plane.x, 1200 - plane.z);
    plane.heading += wrapAngle(back - plane.heading) * dt * 0.35;
  }

  // --- Ground contact ------------------------------------------------------
  plane.groundY = terrainHeight(plane.x, plane.z);
  const floorY = Math.max(plane.groundY, WORLD.seaLevel) + (plane.gear ? PLANE.gearHeight : 1.1);
  const wasAirborne = plane.airborne;

  if (plane.y <= floorY) {
    plane.y = floorY;
    const sink = -plane.verticalSpeed;
    const strip = RUNWAYS.find((r) => onRunway(r, plane.x, plane.z, 6));
    if (wasAirborne) {
      plane.touchdown = judgeTouchdown(plane, strip, sink);
      events.push(plane.touchdown.crashed ? 'crash' : 'touchdown');
      if (plane.touchdown.crashed) {
        plane.crashed = true;
        plane.crashReason = plane.touchdown.reason;
        plane.speed = 0;
        return events;
      }
      plane.hull = Math.max(0, plane.hull - plane.touchdown.damage);
    }
    plane.airborne = false;
    plane.gamma = 0;
    plane.spray = clamp(plane.speed / 40, 0, 1);
    // Rolling over rough ground shakes the airframe apart slowly.
    if (!strip && plane.speed > 16) {
      plane.hull = Math.max(0, plane.hull - dt * (plane.speed - 14) * 0.55);
      if (plane.hull <= 0) {
        plane.crashed = true;
        plane.crashReason = 'The rough ground broke the undercarriage.';
        events.push('crash');
      }
    }
  } else if (plane.y > floorY + 1.2 && plane.speed > PLANE.rotateSpeed * 0.82) {
    if (!plane.airborne) events.push('liftoff');
    plane.airborne = true;
    plane.spray = 0;
  } else if (!plane.airborne) {
    plane.y = floorY;
    plane.spray = clamp(plane.speed / 46, 0, 1);
  }

  // Rotation: with enough speed and back-pressure she leaves the strip.
  if (!plane.airborne && plane.speed > PLANE.rotateSpeed && plane.pitch > 0.1) {
    plane.airborne = true;
    plane.gamma = 0.12;
    plane.y += 1.5;
    events.push('liftoff');
  }

  return events;
}

// Grade a touchdown: gentle and aligned is a greaser; anything else costs.
function judgeTouchdown(plane, strip, sink) {
  const overSea = plane.groundY < WORLD.seaLevel - 2;
  if (overSea) {
    return plane.speed < 34 && sink < 3.2
      ? { crashed: true, grade: 'ditching', damage: 60, reason: 'Ditched in the bay. The mail is soggy, the pilot is fine.' }
      : { crashed: true, grade: 'crash', damage: 100, reason: 'Hit the sea hard and cartwheeled.' };
  }
  if (!plane.gear) {
    return { crashed: plane.speed > 44 || sink > 4.5, grade: 'belly', damage: 55,
      reason: 'Belly landing with the gear up. The prop is now a souvenir.' };
  }
  if (Math.abs(plane.roll) > 0.5) {
    return { crashed: true, grade: 'crash', damage: 100, reason: 'A wingtip dug in and swung the plane around.' };
  }
  if (sink > 7.5) {
    return { crashed: true, grade: 'crash', damage: 100, reason: 'Arrived like a dropped piano. The gear folded.' };
  }
  if (!strip) {
    const rough = sink > 3.4 || plane.speed > 52;
    return { crashed: rough && sink > 5.5, grade: 'rough', damage: rough ? 34 : 12,
      reason: 'Put down in a field, far from any strip.' };
  }
  const { v } = runwayLocal(strip, plane.x, plane.z);
  const alignment = Math.abs(wrapAngle(plane.heading - strip.heading));
  const alignmentBack = Math.abs(wrapAngle(plane.heading - strip.heading - Math.PI));
  const aligned = Math.min(alignment, alignmentBack) < 0.32;
  if (!aligned || Math.abs(v) > strip.width / 2) {
    return { crashed: false, grade: 'rough', damage: 22, runwayId: strip.id,
      reason: 'Landed across the strip and bounced into the grass.' };
  }
  if (sink < 1.4 && plane.speed < 52) {
    return { crashed: false, grade: 'greased', damage: 0, runwayId: strip.id, reason: '' };
  }
  if (sink < 3.2) {
    return { crashed: false, grade: 'firm', damage: 4, runwayId: strip.id, reason: '' };
  }
  return { crashed: false, grade: 'hard', damage: 18, runwayId: strip.id, reason: '' };
}
