import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampValue,
  computeAirPressTilt,
  computeLivingLightVector,
  dampValue,
  detectWalkImpulse,
  normalizeDeviceOrientation,
  normalizeGravityAcceleration,
  shortestAngleDeltaDeg,
  speedToMultiplier,
  unwrapYawRadians,
} from '../../core/spatialLighting.ts';

test('spatialLighting: clampValue bounds numbers and guards non-finite values', () => {
  assert.equal(clampValue(2.5, -1, 1), 1);
  assert.equal(clampValue(-4, -1, 1), -1);
  assert.equal(clampValue(0.35, -1, 1), 0.35);
  assert.equal(clampValue(Number.NaN, -1, 1), -1);
});

test('spatialLighting: dampValue converges smoothly toward target independent of frame size', () => {
  let oneStep = 0;
  oneStep = dampValue(oneStep, 1, 5, 0.05);

  let fiveSteps = 0;
  for (let i = 0; i < 5; i += 1) {
    fiveSteps = dampValue(fiveSteps, 1, 5, 0.01);
  }
  assert.ok(Math.abs(oneStep - fiveSteps) < 0.0001);
  assert.ok(oneStep > 0 && oneStep < 1);
});

test('spatialLighting: normalizeDeviceOrientation applies deadzone and clamps tilt', () => {
  const neutral = normalizeDeviceOrientation(42.5, -0.5, 42, 0, 1.2, 28);
  assert.equal(neutral.tiltX, 0);
  assert.equal(neutral.tiltY, 0);

  const tiltedRight = normalizeDeviceOrientation(42, 35, 42, 0, 1.2, 28);
  assert.equal(tiltedRight.tiltX, 1);
  assert.equal(tiltedRight.tiltY, 0);

  const tiltedBackLeft = normalizeDeviceOrientation(10, -18, 42, 0, 1.2, 28);
  assert.ok(tiltedBackLeft.tiltX < -0.5 && tiltedBackLeft.tiltX > -1);
  assert.equal(tiltedBackLeft.tiltY, -1);
});

test('spatialLighting: computeLivingLightVector casts shadows opposite the active light source', () => {
  const leftLight = computeLivingLightVector({
    x: -0.9,
    y: -0.4,
    elapsedSec: 0,
    animated: false,
    speed: 'calm',
    pressBoost: 0,
  });
  const rightLight = computeLivingLightVector({
    x: 0.9,
    y: -0.4,
    elapsedSec: 0,
    animated: false,
    speed: 'calm',
    pressBoost: 0,
  });

  // Light moves from left to right.
  assert.ok(leftLight.lightX < rightLight.lightX);
  assert.ok(leftLight.lightPctX < rightLight.lightPctX);
  // Specular moves with the light; cast shadow moves opposite.
  assert.ok(leftLight.specX < 0);
  assert.ok(rightLight.specX > 0);
  assert.ok(leftLight.shadowX > 0);
  assert.ok(rightLight.shadowX < 0);
  // Angle stays normalized inside [0, 360).
  assert.ok(leftLight.lightAngleDeg >= 0 && leftLight.lightAngleDeg < 360);
  assert.ok(rightLight.lightAngleDeg >= 0 && rightLight.lightAngleDeg < 360);
});

test('spatialLighting: speedToMultiplier and pressBoost behave monotonically', () => {
  assert.ok(speedToMultiplier('calm') < speedToMultiplier('normal'));
  assert.ok(speedToMultiplier('normal') < speedToMultiplier('vivid'));

  const idle = computeLivingLightVector({
    x: 0,
    y: 0,
    elapsedSec: 2,
    animated: true,
    speed: 'calm',
    pressBoost: 0,
  });
  const pressed = computeLivingLightVector({
    x: 0,
    y: 0,
    elapsedSec: 2,
    animated: true,
    speed: 'calm',
    pressBoost: 1,
  });
  assert.ok(pressed.sheenAlpha > idle.sheenAlpha);
});

test('spatialLighting: computeAirPressTilt dips toward exact pointer touch side', () => {
  const topLeft = computeAirPressTilt(-0.8, -0.8, 14);
  const bottomRight = computeAirPressTilt(0.8, 0.8, 14);
  assert.ok(topLeft.rx > 0 && topLeft.ry < 0);
  assert.ok(bottomRight.rx < 0 && bottomRight.ry > 0);
  const clamped = computeAirPressTilt(5, -5, 14);
  assert.equal(clamped.rx, 14);
  assert.equal(clamped.ry, 14);
});

test('spatialLighting: normalizeGravityAcceleration maps phone tilt and clamps bounds', () => {
  const flat = normalizeGravityAcceleration(0, 6.2, 0, 6.2, 4.6);
  assert.equal(flat.tiltX, 0);
  assert.equal(flat.tiltY, 0);

  const rightTilt = normalizeGravityAcceleration(-5, 6.2, 0, 6.2, 4.6);
  assert.equal(rightTilt.tiltX, 1);

  const invalid = normalizeGravityAcceleration(Number.NaN, 3);
  assert.equal(invalid.tiltX, 0);
  assert.equal(invalid.tiltY, 0);
});

test('spatialLighting: shortestAngleDeltaDeg wraps seamlessly across 0/360 boundary', () => {
  assert.equal(shortestAngleDeltaDeg(2, 358), 4);
  assert.equal(shortestAngleDeltaDeg(358, 2), -4);
  assert.equal(shortestAngleDeltaDeg(90, 0), 90);
  assert.equal(shortestAngleDeltaDeg(Number.NaN, 10), 0);
});

test('spatialLighting: unwrapYawRadians supports continuous multi-turn 360° spins', () => {
  let yaw = 0;
  // Turn phone right (CW decreases alpha): 10 -> 280 -> 190 -> 100 -> 10 = full 360°
  yaw = unwrapYawRadians(yaw, 280, 10);
  yaw = unwrapYawRadians(yaw, 190, 280);
  yaw = unwrapYawRadians(yaw, 100, 190);
  yaw = unwrapYawRadians(yaw, 10, 100);
  assert.ok(Math.abs(yaw - Math.PI * 2) < 0.001);
});

test('spatialLighting: detectWalkImpulse fires gentle forward/back impulses with realistic cooldown', () => {
  const quiet = detectWalkImpulse({ ax: 0.4, ay: 0.6, az: 0.8, nowMs: 1000, lastStepMs: 0 });
  assert.equal(quiet.stepped, false);
  assert.equal(quiet.impulse, 0);

  const forwardStep = detectWalkImpulse({ ax: 0.6, ay: 2.1, az: 2.0, nowMs: 1000, lastStepMs: 0 });
  assert.equal(forwardStep.stepped, true);
  assert.ok(forwardStep.impulse > 0 && forwardStep.impulse <= 0.68);

  const tooSoon = detectWalkImpulse({ ax: 0.6, ay: 2.1, az: 2.0, nowMs: 1250, lastStepMs: 1000 });
  assert.equal(tooSoon.stepped, false);

  const backwardPull = detectWalkImpulse({ ax: 0.3, ay: 1.5, az: -2.6, nowMs: 1600, lastStepMs: 1000 });
  assert.equal(backwardPull.stepped, true);
  assert.ok(backwardPull.impulse < 0 && backwardPull.impulse >= -0.68);
});
