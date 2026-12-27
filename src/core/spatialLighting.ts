export type SpatialGlowSpeed = 'calm' | 'dynamic' | 'normal' | 'vivid';

export type MotionSensorStatus =
  | 'unsupported'
  | 'needs-permission'
  | 'listening'
  | 'active'
  | 'denied';

export interface SpatialMotionState {
  /** Smoothed tilt / pointer horizontal position in [-1, 1]. */
  x: number;
  /** Smoothed tilt / pointer vertical position in [-1, 1]. */
  y: number;
  /** Raw pointer horizontal position in [-1, 1]. */
  pointerX: number;
  /** Raw pointer vertical position in [-1, 1]. */
  pointerY: number;
  /** Whether the user is actively pressing or dragging. */
  pointerDown: boolean;
  /** Smoothed living light X in [-1, 1]. */
  lightX: number;
  /** Smoothed living light Y in [-1, 1]. */
  lightY: number;
  /** Touch/tap intensity fading from 1 to 0. */
  pulse: number;
  /** Last touch pulse origin in [-1, 1]. */
  pulseX: number;
  pulseY: number;
  /** Whether gyroscope or accelerometer readings have been received. */
  hasGyro: boolean;
  /** Gyroscope / accelerometer normalized X in [-1, 1]. */
  gyroX: number;
  /** Gyroscope / accelerometer normalized Y in [-1, 1]. */
  gyroY: number;
  /** Smoothed horizontal angular/tilt velocity for slosh & fluid momentum. */
  velX: number;
  /** Smoothed vertical angular/tilt velocity for slosh & fluid momentum. */
  velY: number;
  /** Dynamic flash / caustic pulse intensity emitted by live 3D world. */
  worldFlash: number;
  /** Unbounded continuous 360-degree camera yaw in radians (supports infinite full spins). */
  yawRad: number;
  /** Vertical camera look angle in radians (clamped smoothly to avoid flipping). */
  pitchRad: number;
  /** Subtle horizon banking roll angle in radians. */
  rollRad: number;
  /** Unbounded infinite forward/backward travel coordinate in world units. */
  walkDepth: number;
  /** Smoothed instantaneous forward/backward travel velocity (positive = forward, negative = back). */
  walkSpeed: number;
  /** Normalized lateral strafe offset in world units from turning/stepping. */
  strafeX: number;
  /** Whether compass/alpha 360-degree orientation data has been received. */
  hasCompass: boolean;
}

export interface LivingLightVectorInput {
  /** Active input horizontal offset in [-1, 1]. */
  x: number;
  /** Active input vertical offset in [-1, 1]. */
  y: number;
  /** Ambient elapsed time in seconds. */
  elapsedSec: number;
  /** Whether ambient motion is enabled. */
  animated: boolean;
  /** Speed profile. */
  speed: SpatialGlowSpeed;
  /** Press / tap boost in [0, 1]. */
  pressBoost?: number;
}

export interface LivingLightVector {
  lightX: number;
  lightY: number;
  lightPctX: number;
  lightPctY: number;
  lightAngleDeg: number;
  specX: number;
  specY: number;
  shadowX: number;
  shadowY: number;
  tiltDegX: number;
  tiltDegY: number;
  sheenAlpha: number;
}

export function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

/** Frame-rate independent exponential smoothing. */
export function dampValue(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  if (!Number.isFinite(current) || !Number.isFinite(target)) return target || 0;
  const safeDt = clampValue(dt, 0, 0.1);
  if (safeDt <= 0 || lambda <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-lambda * safeDt));
}

export function speedToMultiplier(speed: SpatialGlowSpeed): number {
  if (speed === 'vivid') return 1.45;
  if (speed === 'dynamic') return 1.28;
  if (speed === 'normal') return 1.0;
  return 0.68;
}

/**
 * Normalizes phone DeviceOrientation angles relative to the user's resting
 * holding angle, with a subtle deadzone so micro-tremors never jitter the UI.
 */
export function normalizeDeviceOrientation(
  beta: number | null | undefined,
  gamma: number | null | undefined,
  baselineBeta = 42,
  baselineGamma = 0,
  deadzoneDeg = 0.55,
  maxRangeDeg = 16
): { tiltX: number; tiltY: number } {
  const b = typeof beta === 'number' && Number.isFinite(beta) ? beta : baselineBeta;
  const g = typeof gamma === 'number' && Number.isFinite(gamma) ? gamma : baselineGamma;

  const rawX = g - baselineGamma;
  const rawY = b - baselineBeta;

  const applyDeadzone = (delta: number): number => {
    const abs = Math.abs(delta);
    if (abs <= deadzoneDeg) return 0;
    const adjusted = (abs - deadzoneDeg) / Math.max(1, maxRangeDeg - deadzoneDeg);
    return clampValue(adjusted, 0, 1) * (delta < 0 ? -1 : 1);
  };

  return {
    tiltX: applyDeadzone(rawX),
    tiltY: applyDeadzone(rawY),
  };
}

/**
 * Fallback accelerometer tilt normalization using accelerationIncludingGravity
 * for mobile devices/WebViews where DeviceOrientation stays silent.
 */
export function normalizeGravityAcceleration(
  ax: number | null | undefined,
  ay: number | null | undefined,
  baseX = 0,
  baseY = 6.2,
  maxRange = 4.6
): { tiltX: number; tiltY: number } {
  if (typeof ax !== 'number' || typeof ay !== 'number') {
    return { tiltX: 0, tiltY: 0 };
  }
  if (!Number.isFinite(ax) || !Number.isFinite(ay)) {
    return { tiltX: 0, tiltY: 0 };
  }
  // Right tilt on portrait phone makes ax negative on standard Android/iOS axes.
  const tiltX = clampValue(-(ax - baseX) / Math.max(0.5, maxRange), -1, 1);
  const tiltY = clampValue(-(ay - baseY) / Math.max(0.5, maxRange), -1, 1);
  return {
    tiltX: Math.abs(tiltX) < 0.04 ? 0 : Number(tiltX.toFixed(3)),
    tiltY: Math.abs(tiltY) < 0.04 ? 0 : Number(tiltY.toFixed(3)),
  };
}

/**
 * Computes the shortest signed angular difference from prevDeg to nextDeg
 * wrapped cleanly inside (-180, 180], preventing any snap across 0° / 360°.
 */
export function shortestAngleDeltaDeg(nextDeg: number, prevDeg: number): number {
  if (!Number.isFinite(nextDeg) || !Number.isFinite(prevDeg)) return 0;
  const wrapped = ((((nextDeg - prevDeg) % 360) + 540) % 360) - 180;
  return wrapped;
}

/**
 * Unwraps a compass alpha reading into continuous unbounded yaw radians so
 * rotating the phone 360° (or multiple full turns) spins seamlessly.
 * Negates alpha delta because W3C alpha increases CCW while looking right is CW.
 */
export function unwrapYawRadians(
  currentYawRad: number,
  nextAlphaDeg: number,
  prevAlphaDeg: number,
  deadzoneDeg = 0.45
): number {
  if (!Number.isFinite(currentYawRad)) return 0;
  const deltaDeg = shortestAngleDeltaDeg(nextAlphaDeg, prevAlphaDeg);
  if (Math.abs(deltaDeg) <= deadzoneDeg) return currentYawRad;
  return currentYawRad - (deltaDeg * Math.PI) / 180;
}

/**
 * Detects natural walking strides from phone linear acceleration magnitude and
 * returns a gentle, calmed forward/backward velocity impulse for smooth world travel.
 */
export function detectWalkImpulse(input: {
  ax: number;
  ay: number;
  az: number;
  nowMs: number;
  lastStepMs: number;
  threshold?: number;
  minIntervalMs?: number;
}): { impulse: number; stepped: boolean; magnitude: number } {
  const ax = Number.isFinite(input.ax) ? input.ax : 0;
  const ay = Number.isFinite(input.ay) ? input.ay : 0;
  const az = Number.isFinite(input.az) ? input.az : 0;
  const magnitude = Math.hypot(ax, ay, az);
  const threshold = input.threshold ?? 2.35;
  const minIntervalMs = input.minIntervalMs ?? 420;

  if (magnitude < threshold || input.nowMs - input.lastStepMs < minIntervalMs) {
    return { impulse: 0, stepped: false, magnitude };
  }

  // Gentle forward glide on real walking steps; clear rearward pull eases backward.
  const dirSign = az < -1.8 ? -1 : 1;
  const impulse = clampValue(magnitude * 0.16, 0.22, 0.68) * dirSign;
  return { impulse, stepped: true, magnitude };
}

/**
 * Computes the living light source position, specular rim highlight offset,
 * opposite-side cast shadow vector, and subtle 3D tilt angles.
 */
export function computeLivingLightVector(
  input: LivingLightVectorInput
): LivingLightVector {
  const mult = speedToMultiplier(input.speed);
  const t = input.animated ? input.elapsedSec * mult : 0;

  // Smooth orbit drift keeps colored reflections alive even when phone rests.
  const driftX = input.animated ? Math.sin(t * 0.48) * 0.34 + Math.cos(t * 0.21) * 0.14 : -0.2;
  const driftY = input.animated ? Math.cos(t * 0.37) * 0.26 + Math.sin(t * 0.17) * 0.1 - 0.14 : -0.28;

  const inputX = clampValue(input.x, -1, 1);
  const inputY = clampValue(input.y, -1, 1);

  const lightX = clampValue(inputX * 0.85 + driftX * 0.48, -1, 1);
  const lightY = clampValue(inputY * 0.8 + driftY * 0.48, -1, 1);

  const lightPctX = clampValue(50 + lightX * 45, 5, 95);
  const lightPctY = clampValue(46 + lightY * 42, 6, 92);

  // Angle pointing from panel center toward the light source (0deg = top, 90deg = right).
  const rad = Math.atan2(lightX, -lightY);
  const lightAngleDeg = ((rad * 180) / Math.PI + 360) % 360;

  // Specular highlight slides toward light; cast shadow shifts strongly opposite.
  const specX = Number((lightX * 2.2).toFixed(2));
  const specY = Number((lightY * 2.2).toFixed(2));
  const shadowX = Number((-lightX * 14).toFixed(2));
  const shadowY = Number((clampValue(-lightY * 11 + 10, -10, 22)).toFixed(2));

  // Crisp spatial panel tilt responsive to phone/finger movement.
  const tiltDegX = Number((-inputY * 4.5).toFixed(2));
  const tiltDegY = Number((inputX * 5.2).toFixed(2));

  const press = clampValue(input.pressBoost ?? 0, 0, 1);
  const sheenAlpha = Number(clampValue(0.28 + press * 0.22 + Math.abs(lightX) * 0.08, 0.22, 0.58).toFixed(3));

  return {
    lightX,
    lightY,
    lightPctX: Number(lightPctX.toFixed(1)),
    lightPctY: Number(lightPctY.toFixed(1)),
    lightAngleDeg: Number(lightAngleDeg.toFixed(1)),
    specX,
    specY,
    shadowX,
    shadowY,
    tiltDegX,
    tiltDegY,
    sheenAlpha,
  };
}

/** Computes physical air-press tilt angles from pointer coordinates inside a button. */
export function computeAirPressTilt(
  normX: number,
  normY: number,
  maxDeg = 14
): { rx: number; ry: number } {
  const x = clampValue(normX, -1, 1);
  const y = clampValue(normY, -1, 1);
  return {
    rx: Number((-y * maxDeg).toFixed(1)),
    ry: Number((x * maxDeg).toFixed(1)),
  };
}

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function supportsDeviceOrientationPermission(): boolean {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    return false;
  }
  const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
  return typeof ctor?.requestPermission === 'function';
}

// ---------------------------------------------------------------------------
// World-Synced Colored Ambient Lighting (couples live 3D shader colors to UI)
// ---------------------------------------------------------------------------

let lastRgb1 = '56, 189, 248';
let lastRgb2 = '192, 132, 252';
let lastFlash = 0;

export function setWorldLightPalette(rgb1: string, rgb2: string): void {
  if (rgb1 === lastRgb1 && rgb2 === lastRgb2) return;
  lastRgb1 = rgb1;
  lastRgb2 = rgb2;
  if (typeof document === 'undefined') return;
  const s = document.documentElement.style;
  s.setProperty('--smax-world-rgb1', rgb1);
  s.setProperty('--smax-world-rgb2', rgb2);
  s.setProperty('--smax-world-c1', `rgba(${rgb1}, 0.52)`);
  s.setProperty('--smax-world-c2', `rgba(${rgb2}, 0.44)`);
  s.setProperty('--smax-world-rim', `rgba(${rgb1}, 0.72)`);
}

export function emitWorldLightFlash(intensity: number): void {
  const v = clampValue(intensity, 0, 1);
  motionState.worldFlash = Math.max(motionState.worldFlash, v);
  if (typeof document === 'undefined') return;
  if (Math.abs(v - lastFlash) > 0.02 || v === 0) {
    lastFlash = v;
    document.documentElement.style.setProperty('--smax-world-flash', v.toFixed(3));
  }
}

export function resetWorldLightPalette(): void {
  lastRgb1 = '';
  lastRgb2 = '';
  lastFlash = 0;
  motionState.worldFlash = 0;
  if (typeof document === 'undefined') return;
  const s = document.documentElement.style;
  s.removeProperty('--smax-world-rgb1');
  s.removeProperty('--smax-world-rgb2');
  s.removeProperty('--smax-world-c1');
  s.removeProperty('--smax-world-c2');
  s.removeProperty('--smax-world-rim');
  s.setProperty('--smax-world-flash', '0');
}

// ---------------------------------------------------------------------------
// Singleton Runtime Engine (Zero React Re-renders)
// ---------------------------------------------------------------------------

const motionState: SpatialMotionState = {
  x: 0,
  y: -0.06,
  pointerX: 0,
  pointerY: -0.06,
  pointerDown: false,
  lightX: -0.2,
  lightY: -0.28,
  pulse: 0,
  pulseX: 0,
  pulseY: 0,
  hasGyro: false,
  gyroX: 0,
  gyroY: 0,
  velX: 0,
  velY: 0,
  worldFlash: 0,
  yawRad: 0,
  pitchRad: 0,
  rollRad: 0,
  walkDepth: 0,
  walkSpeed: 0,
  strafeX: 0,
  hasCompass: false,
};

let engineRefCount = 0;
let rafId: number | null = null;
let lastTs = 0;
let startTs = 0;
let pointerActiveUntil = 0;
let engineAnimated = true;
let engineSpeed: SpatialGlowSpeed = 'calm';
let baselineBeta: number | null = null;
let baselineGamma: number | null = null;
let baseAccX: number | null = null;
let baseAccY: number | null = null;
let lastAlphaDeg: number | null = null;
let dragYawOffset = 0;
let sensorYawOffset = 0;
let targetYawRad = 0;
let targetPitchRad = 0;
let targetRollRad = 0;
let targetWalkSpeed = 0;
let lastStepMs = 0;
let gravFilterX = 0;
let gravFilterY = 0;
let gravFilterZ = 0;
let gravFilterInit = false;
let isDraggingBg = false;
let lastDragX = 0;
let lastDragY = 0;
let lastOrientationTs = 0;
let orientationAttached = false;
let motionAttached = false;
let sensorStatus: MotionSensorStatus = 'unsupported';
const statusListeners = new Set<(status: MotionSensorStatus) => void>();
const pulseListeners = new Set<(nx: number, ny: number) => void>();

function setStatus(next: MotionSensorStatus): void {
  if (sensorStatus === next) return;
  sensorStatus = next;
  statusListeners.forEach((cb) => cb(next));
}

export function getSensorStatus(): MotionSensorStatus {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    return 'unsupported';
  }
  return sensorStatus;
}

export function subscribeSensorStatus(
  cb: (status: MotionSensorStatus) => void
): () => void {
  statusListeners.add(cb);
  cb(getSensorStatus());
  return () => {
    statusListeners.delete(cb);
  };
}

export function subscribeSpatialPulse(
  cb: (nx: number, ny: number) => void
): () => void {
  pulseListeners.add(cb);
  return () => {
    pulseListeners.delete(cb);
  };
}

export function emitSpatialPulse(nx: number, ny: number): void {
  const cx = clampValue(nx, -1, 1);
  const cy = clampValue(ny, -1, 1);
  motionState.pulse = 1;
  motionState.pulseX = cx;
  motionState.pulseY = cy;
  motionState.worldFlash = Math.max(motionState.worldFlash, 0.72);
  pulseListeners.forEach((cb) => cb(cx, cy));
}

export function getSpatialMotionState(): Readonly<SpatialMotionState> {
  return motionState;
}

export function recalibrateOrientation(): void {
  baselineBeta = null;
  baselineGamma = null;
  baseAccX = null;
  baseAccY = null;
  lastAlphaDeg = null;
  sensorYawOffset = 0;
  gravFilterInit = false;
}

function handleDeviceOrientation(e: DeviceOrientationEvent): void {
  const hasAlpha = typeof e.alpha === 'number' && Number.isFinite(e.alpha);
  const hasBeta = typeof e.beta === 'number' && Number.isFinite(e.beta);
  const hasGamma = typeof e.gamma === 'number' && Number.isFinite(e.gamma);
  if (!hasBeta && !hasGamma && !hasAlpha) return;

  lastOrientationTs = performance.now();

  // Calmed continuous 360° compass yaw unwrapping (filtered to ignore hand tremor!)
  if (hasAlpha) {
    if (lastAlphaDeg === null) {
      lastAlphaDeg = e.alpha as number;
    } else {
      const nextRaw = unwrapYawRadians(sensorYawOffset, e.alpha as number, lastAlphaDeg, 0.5);
      // Soft circular low-pass smoothing on alpha to kill compass jitter
      const stepDelta = shortestAngleDeltaDeg(e.alpha as number, lastAlphaDeg);
      if (Math.abs(stepDelta) > 0.5 && Math.abs(stepDelta) < 75) {
        sensorYawOffset = nextRaw;
        lastAlphaDeg = e.alpha as number;
      } else if (Math.abs(stepDelta) >= 75) {
        lastAlphaDeg = e.alpha as number;
      }
    }
    motionState.hasCompass = true;
  }

  if (hasBeta && hasGamma) {
    const beta = e.beta as number;
    const gamma = e.gamma as number;
    if (baselineBeta === null || baselineGamma === null) {
      baselineBeta = clampValue(beta, -15, 85);
      baselineGamma = clampValue(gamma, -45, 45);
    } else {
      // Gentle adaptive resting re-center so natural posture shifts settle calmly
      baselineBeta += (clampValue(beta, -15, 85) - baselineBeta) * 0.002;
      baselineGamma += (clampValue(gamma, -45, 45) - baselineGamma) * 0.002;
    }

    const { tiltX, tiltY } = normalizeDeviceOrientation(
      beta,
      gamma,
      baselineBeta,
      baselineGamma,
      1.1,
      24
    );
    motionState.gyroX = tiltX;
    motionState.gyroY = tiltY;
    motionState.hasGyro = true;

    // Gentle bounded vertical look angle (never whips or flips)
    targetPitchRad = clampValue(((beta - baselineBeta) * Math.PI) / 185, -0.38, 0.38);
    // Subtle calm horizon banking
    targetRollRad = clampValue(((gamma - baselineGamma) * Math.PI) / 520, -0.09, 0.09);

    // Without compass alpha, map tilt to a calm BOUNDED pan (never runaway spinning!)
    if (!hasAlpha) {
      sensorYawOffset = clampValue(tiltX * 0.34, -0.38, 0.38);
    }
  }

  targetYawRad = sensorYawOffset + dragYawOffset;
  setStatus('active');
}

function handleDeviceMotion(e: DeviceMotionEvent): void {
  const now = performance.now();

  // Real calm pedometer step detection (strict thresholds so holding the phone NEVER drifts!)
  const lin = e.acceleration;
  const g = e.accelerationIncludingGravity;
  let lax = 0;
  let lay = 0;
  let laz = 0;
  let hasLinear = false;

  if (
    lin &&
    typeof lin.x === 'number' &&
    typeof lin.y === 'number' &&
    typeof lin.z === 'number' &&
    Number.isFinite(lin.x) &&
    Number.isFinite(lin.y) &&
    Number.isFinite(lin.z)
  ) {
    lax = lin.x;
    lay = lin.y;
    laz = lin.z;
    hasLinear = true;
  } else if (
    g &&
    typeof g.x === 'number' &&
    typeof g.y === 'number' &&
    typeof g.z === 'number' &&
    Number.isFinite(g.x) &&
    Number.isFinite(g.y) &&
    Number.isFinite(g.z)
  ) {
    if (!gravFilterInit) {
      gravFilterX = g.x;
      gravFilterY = g.y;
      gravFilterZ = g.z;
      gravFilterInit = true;
    } else {
      gravFilterX = gravFilterX * 0.90 + g.x * 0.10;
      gravFilterY = gravFilterY * 0.90 + g.y * 0.10;
      gravFilterZ = gravFilterZ * 0.90 + g.z * 0.10;
      lax = g.x - gravFilterX;
      lay = g.y - gravFilterY;
      laz = g.z - gravFilterZ;
      hasLinear = true;
    }
  }

  if (hasLinear) {
    const step = detectWalkImpulse({
      ax: lax,
      ay: lay,
      az: laz,
      nowMs: now,
      lastStepMs,
      threshold: lin && typeof lin.x === 'number' ? 2.35 : 2.85,
      minIntervalMs: 420,
    });
    if (step.stepped) {
      lastStepMs = now;
      targetWalkSpeed = clampValue(targetWalkSpeed + step.impulse, -0.85, 0.95);
    }
  }

  // Fallback gentle gravity tilt ONLY when deviceorientation stays completely silent
  if (now - lastOrientationTs < 500) return;
  if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') return;
  if (!Number.isFinite(g.x) || !Number.isFinite(g.y)) return;

  if (baseAccX === null || baseAccY === null) {
    baseAccX = g.x;
    baseAccY = g.y;
  } else {
    baseAccX += (g.x - baseAccX) * 0.002;
    baseAccY += (g.y - baseAccY) * 0.002;
  }

  const { tiltX, tiltY } = normalizeGravityAcceleration(g.x, g.y, baseAccX, baseAccY, 6.0);
  motionState.gyroX = tiltX;
  motionState.gyroY = tiltY;
  motionState.hasGyro = true;
  targetPitchRad = clampValue(-tiltY * 0.24, -0.34, 0.34);
  targetRollRad = clampValue(tiltX * 0.06, -0.09, 0.09);
  // Bounded calm horizontal pan (NO runaway continuous spinning!)
  sensorYawOffset = clampValue(tiltX * 0.32, -0.36, 0.36);
  targetYawRad = sensorYawOffset + dragYawOffset;
  setStatus('active');
}

function attachOrientationListener(): void {
  if (typeof window === 'undefined') return;
  const hasOri = 'DeviceOrientationEvent' in window;
  const hasMot = 'DeviceMotionEvent' in window;
  if (!hasOri && !hasMot) {
    setStatus('unsupported');
    return;
  }
  if (hasOri && !orientationAttached) {
    window.addEventListener('deviceorientation', handleDeviceOrientation, {
      passive: true,
    });
    orientationAttached = true;
  }
  if (hasMot && !motionAttached) {
    window.addEventListener('devicemotion', handleDeviceMotion, {
      passive: true,
    });
    motionAttached = true;
  }
  setStatus(motionState.hasGyro ? 'active' : 'listening');
}

function detachOrientationListener(): void {
  if (typeof window === 'undefined') return;
  if (orientationAttached) {
    window.removeEventListener('deviceorientation', handleDeviceOrientation);
    orientationAttached = false;
  }
  if (motionAttached) {
    window.removeEventListener('devicemotion', handleDeviceMotion);
    motionAttached = false;
  }
}

export async function requestDeviceMotionPermission(): Promise<MotionSensorStatus> {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    setStatus('unsupported');
    return 'unsupported';
  }
  const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
  if (typeof ctor?.requestPermission === 'function') {
    try {
      const res = await ctor.requestPermission();
      if (res === 'granted') {
        recalibrateOrientation();
        attachOrientationListener();
        return getSensorStatus();
      }
      setStatus('denied');
      return 'denied';
    } catch {
      setStatus('denied');
      return 'denied';
    }
  }
  recalibrateOrientation();
  attachOrientationListener();
  return getSensorStatus();
}

export function setSpatialLightingOptions(opts: {
  animated: boolean;
  speed: SpatialGlowSpeed;
}): void {
  engineAnimated = opts.animated;
  engineSpeed = opts.speed;
}

/** Applies exact local 3D air-press tilt directly onto any pressed icon/button element. */
function applyLocalAirPress(target: EventTarget | null, clientX: number, clientY: number): void {
  if (!(target instanceof Element)) return;
  const el = target.closest(
    '.smax-air-press, button, [role="button"]'
  ) as HTMLElement | null;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (rect.width < 12 || rect.height < 12 || rect.width > 240) return;
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
  const { rx, ry } = computeAirPressTilt(nx, ny, 10);
  el.style.setProperty('--press-rx', `${rx}deg`);
  el.style.setProperty('--press-ry', `${ry}deg`);
  el.style.setProperty('--press-px', `${clampValue(((clientX - rect.left) / rect.width) * 100, 0, 100).toFixed(0)}%`);
  el.style.setProperty('--press-py', `${clampValue(((clientY - rect.top) / rect.height) * 100, 0, 100).toFixed(0)}%`);
  el.setAttribute('data-air-pressed', 'true');
  activePressedEl = el;
}

let activePressedEl: HTMLElement | null = null;

function releaseLocalAirPress(): void {
  if (!activePressedEl) return;
  const el = activePressedEl;
  activePressedEl = null;
  el.removeAttribute('data-air-pressed');
  el.style.removeProperty('--press-rx');
  el.style.removeProperty('--press-ry');
}

function updatePointerCoords(clientX: number, clientY: number): { nx: number; ny: number } {
  const vw = Math.max(1, window.innerWidth || 1);
  const vh = Math.max(1, window.innerHeight || 1);
  const nx = clampValue((clientX / vw) * 2 - 1, -1, 1);
  const ny = clampValue((clientY / vh) * 2 - 1, -1, 1);
  motionState.pointerX = nx;
  motionState.pointerY = ny;
  // Hand control swiftly back to the phone motion sensor after a touch when active.
  pointerActiveUntil = performance.now() + (motionState.hasGyro ? 750 : 2800);
  return { nx, ny };
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, a, input, textarea, select, [role="button"], [data-smax-sheet="true"], [data-radix-popper-content-wrapper]'
    )
  );
}

function onPointerMove(e: PointerEvent): void {
  const { nx, ny } = updatePointerCoords(e.clientX, e.clientY);
  if (motionState.pointerDown) {
    motionState.pulseX = nx;
    motionState.pulseY = ny;
  }
  // Smooth, weighted 360° look-around only while actively dragging empty backdrop
  if (isDraggingBg) {
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    dragYawOffset -= dx * 0.0032;
    targetYawRad = sensorYawOffset + dragYawOffset;
    targetPitchRad = clampValue(targetPitchRad + dy * 0.0022, -0.38, 0.38);
  }
}

function onPointerDown(e: PointerEvent): void {
  const { nx, ny } = updatePointerCoords(e.clientX, e.clientY);
  motionState.pointerDown = true;
  applyLocalAirPress(e.target, e.clientX, e.clientY);
  if (!isInteractiveTarget(e.target)) {
    isDraggingBg = true;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  }
  emitSpatialPulse(nx, ny);
}

function onPointerUp(): void {
  motionState.pointerDown = false;
  isDraggingBg = false;
  if (motionState.hasGyro) {
    pointerActiveUntil = performance.now() + 450;
  }
  releaseLocalAirPress();
}

function onPointerLeave(): void {
  motionState.pointerDown = false;
  isDraggingBg = false;
  pointerActiveUntil = 0;
  releaseLocalAirPress();
}

function onWheel(e: WheelEvent): void {
  const el = e.target instanceof Element ? e.target : null;
  if (el && el.closest('[data-smax-sheet="true"], textarea, select, pre, code')) {
    return;
  }
  // Calm, smooth forward/backward glide on wheel scroll
  const impulse = clampValue(-e.deltaY * 0.0022, -0.85, 0.85);
  targetWalkSpeed = clampValue(targetWalkSpeed + impulse, -0.95, 1.05);
}

function applyCssVars(vec: LivingLightVector, pulse: number, flash: number): void {
  const root = document.documentElement;
  if (!root) return;
  const s = root.style;
  s.setProperty('--smax-light-x', vec.lightX.toFixed(3));
  s.setProperty('--smax-light-y', vec.lightY.toFixed(3));
  s.setProperty('--smax-light-pct-x', `${vec.lightPctX}%`);
  s.setProperty('--smax-light-pct-y', `${vec.lightPctY}%`);
  s.setProperty('--smax-light-angle', `${vec.lightAngleDeg}deg`);
  s.setProperty('--smax-spec-x', `${vec.specX}px`);
  s.setProperty('--smax-spec-y', `${vec.specY}px`);
  s.setProperty('--smax-shadow-x', `${vec.shadowX}px`);
  s.setProperty('--smax-shadow-y', `${vec.shadowY}px`);
  s.setProperty('--smax-tilt-x', `${vec.tiltDegX}deg`);
  s.setProperty('--smax-tilt-y', `${vec.tiltDegY}deg`);
  s.setProperty('--smax-sheen-alpha', String(vec.sheenAlpha));
  s.setProperty('--smax-press-glow', pulse.toFixed(3));
  s.setProperty('--smax-world-flash', flash.toFixed(3));
}

function stepFrame(ts: number): void {
  rafId = null;
  if (engineRefCount <= 0) return;

  if (!startTs) startTs = ts;
  if (!lastTs) lastTs = ts;
  const dt = clampValue((ts - lastTs) / 1000, 0.001, 0.08);
  lastTs = ts;

  const prefersReduced =
    document.documentElement.classList.contains('reduce-motion') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const isAnimated = engineAnimated && !prefersReduced;

  const pointerActive = ts < pointerActiveUntil || motionState.pointerDown;
  const targetX = pointerActive
    ? motionState.pointerX
    : motionState.hasGyro
      ? motionState.gyroX
      : 0;
  const targetY = pointerActive
    ? motionState.pointerY
    : motionState.hasGyro
      ? motionState.gyroY
      : -0.06;

  const dampRate = pointerActive ? 9.5 : 5.2;
  const prevX = motionState.x;
  const prevY = motionState.y;
  motionState.x = dampValue(motionState.x, targetX, dampRate, dt);
  motionState.y = dampValue(motionState.y, targetY, dampRate, dt);
  const rawVx = clampValue((motionState.x - prevX) / Math.max(0.008, dt), -6, 6);
  const rawVy = clampValue((motionState.y - prevY) / Math.max(0.008, dt), -6, 6);
  motionState.velX = dampValue(motionState.velX, rawVx, 7.5, dt);
  motionState.velY = dampValue(motionState.velY, rawVy, 7.5, dt);
  motionState.pulse = dampValue(motionState.pulse, 0, 2.0, dt);
  motionState.worldFlash = dampValue(motionState.worldFlash, 0, 2.8, dt);

  // Calm, velvety cinematic damping for 360° camera rotation & forward/backward glide
  motionState.yawRad = dampValue(motionState.yawRad, targetYawRad, 2.8, dt);
  motionState.pitchRad = dampValue(motionState.pitchRad, targetPitchRad, 2.6, dt);
  motionState.rollRad = dampValue(motionState.rollRad, targetRollRad, 2.5, dt);

  // Smooth inertial glide decay back to rest (zero jitter or runaway sliding!)
  targetWalkSpeed = dampValue(targetWalkSpeed, 0, 1.35, dt);
  motionState.walkSpeed = dampValue(motionState.walkSpeed, targetWalkSpeed, 2.6, dt);
  motionState.walkDepth += motionState.walkSpeed * dt;
  motionState.strafeX += Math.sin(motionState.yawRad) * motionState.walkSpeed * dt * 0.08;

  const vec = computeLivingLightVector({
    x: motionState.x,
    y: motionState.y,
    elapsedSec: (ts - startTs) / 1000,
    animated: isAnimated,
    speed: engineSpeed,
    pressBoost: Math.max(motionState.pulse, motionState.worldFlash * 0.8),
  });

  motionState.lightX = vec.lightX;
  motionState.lightY = vec.lightY;
  applyCssVars(vec, motionState.pulse, motionState.worldFlash);

  rafId = window.requestAnimationFrame(stepFrame);
}

export function installSpatialLightingEngine(): () => void {
  if (typeof window === 'undefined') return () => {};
  engineRefCount += 1;
  if (engineRefCount === 1) {
    if (!('DeviceOrientationEvent' in window)) {
      setStatus('unsupported');
    } else if (supportsDeviceOrientationPermission()) {
      setStatus('needs-permission');
    } else {
      attachOrientationListener();
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave, { passive: true });

    startTs = performance.now();
    lastTs = startTs;
    rafId = window.requestAnimationFrame(stepFrame);
  }

  return () => {
    engineRefCount = Math.max(0, engineRefCount - 1);
    if (engineRefCount === 0) {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      detachOrientationListener();
      releaseLocalAirPress();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerleave', onPointerLeave);
    }
  };
}
