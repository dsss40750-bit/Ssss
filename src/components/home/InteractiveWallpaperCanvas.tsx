import React, { useEffect, useRef } from 'react';
import coralReefPhoto from '../../assets/images/coral_reef_realistic_1798218722262.jpg';
import spacePhoto from '../../assets/images/milky_way_deep_space_1798221305920.jpg';
import aboveCloudsPhoto from '../../assets/images/above_clouds_realistic_1798220625471.jpg';
import {
  emitWorldLightFlash,
  getSpatialMotionState,
  resetWorldLightPalette,
  setWorldLightPalette,
  speedToMultiplier,
  subscribeSpatialPulse,
  type SpatialGlowSpeed,
} from '../../core/spatialLighting.ts';
import { createCrystalSwarmWorld } from './worlds/crystalSwarmWorld.ts';

export type InteractiveWallpaperKind =
  | 'anim_aurora'
  | 'anim_nebula'
  | 'anim_ocean'
  | 'anim_fireflies'
  | 'anim_geometry';

interface InteractiveWallpaperCanvasProps {
  kind: InteractiveWallpaperKind;
  isDark: boolean;
  animated: boolean;
  speed: SpatialGlowSpeed;
  className?: string;
}

const VERT_SRC = /* glsl */ `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 1. REAL 360° INFINITE CORAL REEF (calm, serene cinematic pace)
// ---------------------------------------------------------------------------
const FRAG_PHOTOREAL_CORAL = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamAngles; // x=yaw, y=pitch, z=roll
uniform vec2 uWalk;      // x=strafeX, y=walkDepth
uniform vec2 uPulsePos;
uniform float uPulse;
uniform float uDark;

const float PI = 3.14159265359;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

vec3 sampleNonMirrored2D(vec2 p, float vMin, float vMax) {
  vec2 a = fract(p);
  vec2 b = fract(p + 0.5);
  vec2 wa = sin(a * PI);
  vec2 wb = sin(b * PI);
  wa *= wa;
  wb *= wb;
  float mx = wb.x / max(0.0001, wa.x + wb.x);
  float my = wb.y / max(0.0001, wa.y + wb.y);
  vec2 uv00 = vec2(mix(0.04, 0.96, a.x), mix(vMin, vMax, a.y));
  vec2 uv10 = vec2(mix(0.04, 0.96, b.x), mix(vMin, vMax, a.y));
  vec2 uv01 = vec2(mix(0.04, 0.96, a.x), mix(vMin, vMax, b.y));
  vec2 uv11 = vec2(mix(0.04, 0.96, b.x), mix(vMin, vMax, b.y));
  vec3 row0 = mix(texture2D(uTex, uv00).rgb, texture2D(uTex, uv10).rgb, mx);
  vec3 row1 = mix(texture2D(uTex, uv01).rgb, texture2D(uTex, uv11).rgb, mx);
  return mix(row0, row1, my);
}

vec3 sampleCanopy(float u, float v) {
  float vSafe = clamp(v, 0.54, 0.86);
  float a = fract(u);
  float b = fract(u + 0.5);
  float wa = sin(a * PI);
  float wb = sin(b * PI);
  wa *= wa;
  wb *= wb;
  float mx = wb / max(0.0001, wa + wb);
  vec3 c1 = texture2D(uTex, vec2(mix(0.04, 0.96, a), vSafe)).rgb;
  vec3 c2 = texture2D(uTex, vec2(mix(0.04, 0.96, b), vSafe)).rgb;
  return mix(c1, c2, mx);
}

float caustics(vec2 uv, float t) {
  vec2 p = uv * 5.8;
  float a = sin(p.x * 1.15 + t * 0.45 + sin(p.y * 0.9 - t * 0.34));
  float b = cos(p.y * 1.35 - t * 0.38 + cos(p.x * 1.05 + t * 0.30));
  float c = sin((p.x + p.y) * 0.85 + t * 0.36);
  return pow(max(0.0, (a + b + c) * 0.333 + 0.55), 3.2);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 ndc = uv * 2.0 - 1.0;

  vec3 rd = normalize(vec3(ndc.x * aspect * 0.82, ndc.y * 1.05, 1.0));
  rd.xy = rot2(uCamAngles.z) * rd.xy;
  rd.yz = rot2(-uCamAngles.y) * rd.yz;
  rd.xz = rot2(-uCamAngles.x) * rd.xz;

  float rippleGlint = 0.0;
  if (uPulse > 0.01) {
    vec2 dp = (uv - (uPulsePos * 0.5 + 0.5)) * vec2(aspect, 1.0);
    float d = length(dp);
    float waveR = (1.0 - uPulse) * 0.72;
    float ring = sin((d - waveR) * 40.0) * exp(-abs(d - waveR) * 10.5) * uPulse;
    vec2 dir = d > 0.0001 ? dp / d : vec2(0.0);
    rd.xy += dir * ring * 0.016;
    rd = normalize(rd);
    rippleGlint = exp(-abs(d - waveR) * 32.0) * uPulse;
  }

  float lon = atan(rd.x, rd.z);
  float lat = asin(clamp(rd.y, -1.0, 1.0));
  float uDome = (lon / PI) * 0.95;

  float vSurf = mix(0.55, 0.85, smoothstep(-0.18, 0.52, lat));
  float w1 = sin(vSurf * 16.0 + uTime * 0.48 + sin(uDome * 9.0 - uTime * 0.28)) * 0.003;
  float w2 = cos(uDome * 12.0 - uTime * 0.42 + cos(vSurf * 10.0 + uTime * 0.25)) * 0.0025;
  vec3 domeCol = sampleCanopy(uDome * 0.5 + 0.5 + w1 + uWalk.x * 0.012, vSurf + w2 + uWalk.y * 0.002);

  vec3 surfZenith = mix(vec3(0.42, 0.78, 0.92), vec3(0.14, 0.38, 0.56), uDark);
  domeCol = mix(domeCol, surfZenith, smoothstep(0.32, 0.76, rd.y) * 0.72);

  vec3 midWater = mix(vec3(0.05, 0.44, 0.68), vec3(0.02, 0.17, 0.30), uDark);
  float midFade = smoothstep(-0.08, 0.34, rd.y);
  domeCol = mix(midWater, domeCol, 0.35 + midFade * 0.65);

  float floorMask = smoothstep(0.06, -0.24, rd.y);
  vec3 worldCol = domeCol;

  if (floorMask > 0.002) {
    float dist = 1.0 / max(0.075, -rd.y);
    // Calm, natural swimming pace over the reef floor
    vec2 floorPos = rd.xz * dist * 0.38 + vec2(0.5 + uWalk.x * 0.12, 0.5 + uWalk.y * 0.20);
    floorPos += vec2(
      sin(floorPos.y * 12.0 + uTime * 0.42) * 0.003,
      cos(floorPos.x * 10.0 - uTime * 0.36) * 0.003
    );

    vec3 reefCol = sampleNonMirrored2D(floorPos, 0.05, 0.47);
    reefCol = clamp((reefCol - 0.5) * 1.14 + 0.52, 0.0, 1.0);

    float cVal = caustics(floorPos * 2.2, uTime);
    reefCol += vec3(0.32, 0.90, 0.94) * cVal * mix(0.20, 0.14, uDark);

    float fog = exp(-dist * 0.145);
    vec3 fogColor = mix(vec3(0.07, 0.48, 0.70), vec3(0.025, 0.18, 0.30), uDark);
    vec3 seabed = mix(fogColor, reefCol, clamp(fog, 0.0, 1.0));
    worldCol = mix(domeCol, seabed, floorMask);
  }

  float beamAng = lon * 2.0 + sin(uTime * 0.08) * 0.08;
  float rayA = pow(max(0.0, sin(beamAng * 4.5 + uTime * 0.16) * 0.5 + 0.5), 5.0);
  float rayB = pow(max(0.0, sin(beamAng * 7.5 - uTime * 0.12 + 1.3) * 0.5 + 0.5), 6.0);
  float rayFade = smoothstep(-0.32, 0.72, rd.y) * (0.72 + 0.28 * sin(uTime * 0.28));
  worldCol += vec3(0.62, 0.92, 0.98) * (rayA * 0.12 + rayB * 0.07) * rayFade;
  worldCol += vec3(0.75, 0.96, 1.0) * rippleGlint * 0.22;

  vec3 darkGrade = worldCol * vec3(0.68, 0.80, 0.92);
  vec3 lightGrade = mix(worldCol, worldCol * vec3(1.04, 1.05, 1.04) + vec3(0.025, 0.045, 0.055), 0.42);
  gl_FragColor = vec4(mix(lightGrade, darkGrade, uDark), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 2. REAL 360° INFINITE DEEP SPACE & MILKY WAY (الفضاء والمجرات)
//   - Full-screen photorealistic Milky Way core straight ahead at rest
//   - Seamless non-mirrored 360° cosmos sphere + deep twinkling star parallax
//   - Calm infinite forward glide + delicate cosmic touch ripple
// ---------------------------------------------------------------------------
const FRAG_PHOTOREAL_SPACE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamAngles;
uniform vec2 uWalk;
uniform vec2 uPulsePos;
uniform float uPulse;
uniform float uDark;

const float PI = 3.14159265359;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// Seamless non-mirrored periodic crossfade so rotating 360° shows zero seams or butterfly mirroring
vec3 sampleSeamlessSpace(vec2 p) {
  vec2 a = fract(p);
  vec2 b = fract(p + 0.5);
  vec2 wa = sin(a * PI);
  vec2 wb = sin(b * PI);
  wa *= wa;
  wb *= wb;
  float mx = wb.x / max(0.0001, wa.x + wb.x);
  float my = wb.y / max(0.0001, wa.y + wb.y);
  vec2 uv00 = mix(vec2(0.02), vec2(0.98), a);
  vec2 uv10 = mix(vec2(0.02), vec2(0.98), vec2(b.x, a.y));
  vec2 uv01 = mix(vec2(0.02), vec2(0.98), vec2(a.x, b.y));
  vec2 uv11 = mix(vec2(0.02), vec2(0.98), b);
  vec3 row0 = mix(texture2D(uTex, uv00).rgb, texture2D(uTex, uv10).rgb, mx);
  vec3 row1 = mix(texture2D(uTex, uv01).rgb, texture2D(uTex, uv11).rgb, mx);
  return mix(row0, row1, my);
}

float starHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 deepStarLayer(vec2 uv, float scale, float t, float seed) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale) + seed;
  float h = starHash(id);
  if (h < 0.90) return vec3(0.0);
  vec2 offset = vec2(fract(h * 17.3) - 0.5, fract(h * 31.7) - 0.5) * 0.58;
  float d = length(gv - offset);
  float twinkle = 0.72 + 0.28 * sin(t * (1.2 + fract(h * 7.1) * 1.8) + h * 42.0);
  float core = exp(-d * d * 190.0) * twinkle;
  float halo = exp(-d * 22.0) * 0.20 * twinkle;
  float temp = fract(h * 13.7);
  vec3 tint = temp < 0.36
    ? vec3(0.76, 0.88, 1.0)
    : temp < 0.74
      ? vec3(1.0, 0.98, 0.94)
      : vec3(1.0, 0.86, 0.64);
  return tint * (core + halo);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 ndc = uv * 2.0 - 1.0;

  vec3 rd = normalize(vec3(ndc.x * aspect * 0.78, ndc.y * 0.92, 1.0));
  rd.xy = rot2(uCamAngles.z) * rd.xy;
  rd.yz = rot2(-uCamAngles.y) * rd.yz;
  rd.xz = rot2(-uCamAngles.x) * rd.xz;

  // Delicate cosmic ripple glint on touch
  float pulseGlow = 0.0;
  if (uPulse > 0.01) {
    vec2 dp = (uv - (uPulsePos * 0.5 + 0.5)) * vec2(aspect, 1.0);
    float d = length(dp);
    float waveR = (1.0 - uPulse) * 0.72;
    float ring = sin((d - waveR) * 34.0) * exp(-abs(d - waveR) * 10.0) * uPulse;
    vec2 dir = d > 0.0001 ? dp / d : vec2(0.0);
    rd.xy += dir * ring * 0.010;
    rd = normalize(rd);
    pulseGlow = exp(-abs(d - waveR) * 26.0) * uPulse;
  }

  // Spherical coordinates centered directly on the Milky Way galactic core at rest
  float lon = atan(rd.x, rd.z);
  float lat = asin(clamp(rd.y, -1.0, 1.0));

  // Calm gentle breathing zoom when walking forward/backward
  float walkZoom = clamp(1.0 - sin(uWalk.y * 0.22) * 0.06, 0.90, 1.04);

  // Full 9:16 portrait framing straight ahead (shows sweeping golden Milky Way core flanked by dark starry cosmos!)
  float uFront = lon / (PI * 0.23 * walkZoom) + 0.5 + uWalk.x * 0.015 + uTime * 0.0008;
  float vFront = lat / (PI * 0.49 * walkZoom) + 0.5 + sin(uTime * 0.02) * 0.003;

  // Needle-sharp direct sample on the front hemisphere; seamlessly crossfade when rotating 360° around
  vec3 frontCol = texture2D(uTex, clamp(vec2(uFront, vFront), vec2(0.005), vec2(0.995))).rgb;
  vec2 wrapUv = vec2(uFront * 0.52 + 0.24, vFront * 0.52 + 0.24);
  vec3 wrapCol = sampleSeamlessSpace(wrapUv);
  float frontDist = max(abs(uFront - 0.5), abs(vFront - 0.5));
  float wrapBlend = smoothstep(0.46, 0.58, frontDist);
  vec3 col = mix(frontCol, wrapCol, wrapBlend);

  // Rich true-black deep-space contrast so Milky Way gold dust lanes & pinpoint stars sparkle crisply
  col = pow(max(col, vec3(0.0)), vec3(1.18)) * 1.15;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col * vec3(0.86, 0.92, 1.05), col, smoothstep(0.05, 0.35, luma));

  // Subtle deep-space twinkling pinpoint stars anchored in 3D sphere directions
  vec2 starSph = vec2(lon / PI, lat / PI);
  col += deepStarLayer(starSph + vec2(uTime * 0.0008, uWalk.y * 0.004), 46.0, uTime, 1.3) * 0.50;
  col += deepStarLayer(starSph + vec2(-uTime * 0.0006, uWalk.y * 0.009), 78.0, uTime * 1.15, 7.9) * 0.38;

  // Delicate starlight shimmer on touch
  col += vec3(0.70, 0.88, 1.0) * pulseGlow * 0.20;

  // Dark mode: true velvet-black NASA cosmos; Light mode: crisp deep sapphire twilight so frosted glass shines
  vec3 darkGrade = col * vec3(0.96, 0.98, 1.02);
  vec3 lightGrade = mix(col, col * vec3(1.06, 1.08, 1.14) + vec3(0.02, 0.04, 0.10), 0.35);
  gl_FragColor = vec4(clamp(mix(lightGrade, darkGrade, uDark), 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 3. REAL 360° INFINITE ABOVE THE CLOUDS (فوق السحاب)
//   - High-altitude serene sky dome with warm golden sun azimuth
//   - Endless sunlit cumulus cloud sea gliding gently underneath in true 3D
//   - Soft wispy upper cirrus veil + calm moonlight twilight in dark mode
// ---------------------------------------------------------------------------
const FRAG_PHOTOREAL_CLOUDS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamAngles;
uniform vec2 uWalk;
uniform vec2 uPulsePos;
uniform float uPulse;
uniform float uDark;

const float PI = 3.14159265359;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

vec3 sampleCloudTile(vec2 p, float vMin, float vMax) {
  vec2 a = fract(p);
  vec2 b = fract(p + 0.5);
  vec2 wa = sin(a * PI);
  vec2 wb = sin(b * PI);
  wa *= wa;
  wb *= wb;
  float mx = wb.x / max(0.0001, wa.x + wb.x);
  float my = wb.y / max(0.0001, wa.y + wb.y);
  vec2 uv00 = vec2(mix(0.05, 0.95, a.x), mix(vMin, vMax, a.y));
  vec2 uv10 = vec2(mix(0.05, 0.95, b.x), mix(vMin, vMax, a.y));
  vec2 uv01 = vec2(mix(0.05, 0.95, a.x), mix(vMin, vMax, b.y));
  vec2 uv11 = vec2(mix(0.05, 0.95, b.x), mix(vMin, vMax, b.y));
  vec3 row0 = mix(texture2D(uTex, uv00).rgb, texture2D(uTex, uv10).rgb, mx);
  vec3 row1 = mix(texture2D(uTex, uv01).rgb, texture2D(uTex, uv11).rgb, mx);
  return mix(row0, row1, my);
}

vec3 sampleSkyBand(float u, float v) {
  float vSafe = clamp(v, 0.56, 0.94);
  float a = fract(u);
  float b = fract(u + 0.5);
  float wa = sin(a * PI);
  float wb = sin(b * PI);
  wa *= wa;
  wb *= wb;
  float mx = wb / max(0.0001, wa + wb);
  vec3 c1 = texture2D(uTex, vec2(mix(0.05, 0.95, a), vSafe)).rgb;
  vec3 c2 = texture2D(uTex, vec2(mix(0.05, 0.95, b), vSafe)).rgb;
  return mix(c1, c2, mx);
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(1.0, uRes.y);
  vec2 ndc = uv * 2.0 - 1.0;

  vec3 rd = normalize(vec3(ndc.x * aspect * 0.84, ndc.y * 0.96 - 0.10, 1.0));
  rd.xy = rot2(uCamAngles.z) * rd.xy;
  rd.yz = rot2(-uCamAngles.y) * rd.yz;
  rd.xz = rot2(-uCamAngles.x) * rd.xz;

  // Gentle air ripple if user touches the sky
  float pulseGlow = 0.0;
  if (uPulse > 0.01) {
    vec2 dp = (uv - (uPulsePos * 0.5 + 0.5)) * vec2(aspect, 1.0);
    float d = length(dp);
    float waveR = (1.0 - uPulse) * 0.65;
    pulseGlow = exp(-abs(d - waveR) * 28.0) * uPulse;
  }

  float lon = atan(rd.x, rd.z);
  vec3 sunDir = normalize(vec3(-0.34, 0.18, 0.92));
  float sunDot = max(0.0, dot(rd, sunDir));

  // Seamless 360° high-altitude sky dome using real sky photography + clean zenith blend
  float uSky = lon / (2.0 * PI) + 0.5 + uTime * 0.0025;
  float vSky = mix(0.57, 0.92, smoothstep(-0.02, 0.55, rd.y));
  vec3 skyCol = sampleSkyBand(uSky, vSky);
  vec3 zenithDay = vec3(0.09, 0.36, 0.64);
  vec3 zenithNight = vec3(0.03, 0.07, 0.16);
  vec3 skyNight = mix(vec3(0.18, 0.28, 0.44), zenithNight, smoothstep(0.0, 0.52, max(0.0, rd.y)));
  skyCol = mix(skyCol, mix(zenithDay, zenithNight, uDark), smoothstep(0.28, 0.78, rd.y) * 0.65);
  skyCol = mix(skyCol, skyNight, uDark * 0.78);

  // Soft golden sun glow (day) / serene cool moonlight halo (night)
  vec3 sunColor = mix(vec3(1.0, 0.91, 0.74), vec3(0.76, 0.85, 1.0), uDark);
  skyCol += sunColor * pow(sunDot, 7.0) * mix(0.45, 0.28, uDark);

  vec3 col = skyCol;

  // Infinite 3D ray-cast sea of sculptural cumulus clouds stretching to the 360° horizon!
  if (rd.y < 0.035) {
    float dist = 1.0 / max(0.036, -rd.y);
    // Serene floating-over-clouds forward/backward glide
    vec2 cloudPos = rd.xz * dist * 0.26 + vec2(0.5 + uWalk.x * 0.10, 0.5 + uWalk.y * 0.18);

    // Primary rich sunlit cloud deck + gentle wispy upper parallax layer
    vec2 driftA = cloudPos + vec2(uTime * 0.004, -uTime * 0.011);
    vec2 driftB = cloudPos * 0.58 + vec2(-uTime * 0.0025, -uTime * 0.007) + vec2(0.32, 0.21);

    vec3 cloudsA = sampleCloudTile(driftA, 0.05, 0.47);
    vec3 cloudsB = sampleCloudTile(driftB, 0.08, 0.46);
    vec3 cloudCol = mix(cloudsA, cloudsB, 0.28);

    // Natural silver-blue moonlit clouds in dark mode vs warm creamy golden sunlit clouds in day mode
    vec3 cDark = cloudCol * vec3(0.44, 0.55, 0.72) + vec3(0.02, 0.04, 0.08);
    vec3 cLight = clamp(cloudCol * vec3(1.03, 1.01, 0.99), 0.0, 1.0);
    cloudCol = mix(cLight, cDark, uDark);

    // Gentle forward-scattered sunlight glow across distant cloud tops facing the sun
    float rim = pow(max(0.0, dot(normalize(vec2(rd.x, rd.z) + vec2(0.0001)), normalize(sunDir.xz))), 4.0);
    cloudCol += sunColor * rim * smoothstep(-0.38, -0.02, rd.y) * mix(0.24, 0.14, uDark);

    // Soft atmospheric horizon mist uniting cloud sea smoothly with 360° sky
    float fog = exp(-dist * 0.095);
    vec3 mistColor = mix(vec3(0.95, 0.93, 0.89), vec3(0.16, 0.25, 0.39), uDark);
    cloudCol = mix(mistColor, cloudCol, clamp(fog, 0.0, 1.0));

    float cloudBlend = smoothstep(0.035, -0.045, rd.y);
    col = mix(skyCol, cloudCol, cloudBlend);
  }

  col += mix(vec3(1.0, 0.97, 0.90), vec3(0.82, 0.90, 1.0), uDark) * pulseGlow * 0.14;
  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

interface WorldParticle3D {
  x: number;
  y: number;
  z: number;
  r: number;
  speed: number;
  phase: number;
}

function wrapRange(v: number, min: number, max: number): number {
  const span = max - min;
  return ((((v - min) % span) + span) % span) + min;
}

function getWorldConfig(kind: InteractiveWallpaperKind): {
  mode: 'coral' | 'space' | 'clouds' | 'crystal';
  img?: string;
  rgb1: string;
  rgb2: string;
  fallbackDark: string;
  fallbackLight: string;
} {
  if (kind === 'anim_ocean') {
    return {
      mode: 'space',
      img: spacePhoto,
      rgb1: '125, 211, 252',
      rgb2: '251, 191, 36',
      fallbackDark: `url(${spacePhoto}) center/cover no-repeat, #04060f`,
      fallbackLight: `url(${spacePhoto}) center/cover no-repeat, #16233d`,
    };
  }
  if (kind === 'anim_aurora') {
    return {
      mode: 'clouds',
      img: aboveCloudsPhoto,
      rgb1: '186, 230, 253',
      rgb2: '253, 230, 138',
      fallbackDark: `url(${aboveCloudsPhoto}) center/cover no-repeat, #0b1628`,
      fallbackLight: `url(${aboveCloudsPhoto}) center/cover no-repeat, #7dd3fc`,
    };
  }
  if (kind === 'anim_nebula') {
    return {
      mode: 'crystal',
      rgb1: '56, 189, 248',
      rgb2: '217, 70, 239',
      fallbackDark: 'linear-gradient(135deg, #040818 0%, #090b24 48%, #130824 100%)',
      fallbackLight: 'linear-gradient(135deg, #d8e8ff 0%, #e6e4ff 52%, #f3e1fb 100%)',
    };
  }
  return {
    mode: 'coral',
    img: coralReefPhoto,
    rgb1: '45, 212, 191',
    rgb2: '56, 189, 248',
    fallbackDark: `url(${coralReefPhoto}) center/cover no-repeat, #042742`,
    fallbackLight: `url(${coralReefPhoto}) center/cover no-repeat, #0ea5e9`,
  };
}

export const InteractiveWallpaperCanvas: React.FC<InteractiveWallpaperCanvasProps> = ({
  kind,
  isDark,
  animated,
  speed,
  className = '',
}) => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ isDark, animated, speed });
  propsRef.current = { isDark, animated, speed };

  const spec = getWorldConfig(kind);

  useEffect(() => {
    setWorldLightPalette(spec.rgb1, spec.rgb2);

    if (spec.mode === 'crystal') {
      const fxCanvas = fxCanvasRef.current;
      if (!fxCanvas) return;
      const ctx = fxCanvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const world = createCrystalSwarmWorld(false);
      let disposed = false;
      let rafId: number | null = null;
      let lastTs = 0;
      let elapsed = 0;
      let width = 1;
      let height = 1;

      const resize = () => {
        if (disposed || !fxCanvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        width = Math.max(1, fxCanvas.clientWidth || window.innerWidth);
        height = Math.max(1, fxCanvas.clientHeight || window.innerHeight);
        fxCanvas.width = Math.max(1, Math.floor(width * dpr));
        fxCanvas.height = Math.max(1, Math.floor(height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(fxCanvas);
      const unsub = subscribeSpatialPulse((nx, ny) => world.onPulse(nx, ny, width, height));

      const draw = (ts: number) => {
        rafId = null;
        if (disposed) return;
        if (!lastTs) lastTs = ts;
        const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
        lastTs = ts;
        const { isDark: d, animated: a, speed: s } = propsRef.current;
        if (a) elapsed += dt * speedToMultiplier(s) * 0.65;
        const flash = world.updateAndDraw(ctx, width, height, dt, elapsed, getSpatialMotionState(), d, a);
        if (flash > 0.02) emitWorldLightFlash(flash);
        if (!document.hidden) rafId = requestAnimationFrame(draw);
      };
      draw(performance.now());
      return () => {
        disposed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        ro.disconnect();
        unsub();
        resetWorldLightPalette();
      };
    }

    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas || !spec.img) return;

    const gl = glCanvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    const fxCtx = fxCanvas.getContext('2d', { alpha: true });

    let disposed = false;
    let rafId: number | null = null;
    let lastTs = 0;
    let elapsed = 0;
    let width = 1;
    let height = 1;
    let texReady = false;
    let pulseVal = 0;
    let pulseX = 0;
    let pulseY = 0;
    let lastDragAt = 0;

    const isCoral = spec.mode === 'coral';
    const isSpace = spec.mode === 'space';
    const isClouds = spec.mode === 'clouds';
    const BOX_HALF_XZ = isSpace ? 7.2 : 5.5;
    const BOX_HALF_Y = isSpace ? 5.2 : 3.6;
    const particleCount = isCoral ? 58 : isSpace ? 108 : isClouds ? 30 : 34;
    const particles: WorldParticle3D[] = Array.from({ length: particleCount }, (_, i) => ({
      x: (((i * 73) % 100) / 100 - 0.5) * BOX_HALF_XZ * 2,
      y: (((i * 41) % 100) / 100 - 0.5) * BOX_HALF_Y * 2,
      z: (((i * 59) % 100) / 100 - 0.5) * BOX_HALF_XZ * 2,
      r: isCoral
        ? 0.8 + ((i * 13) % 24) / 10
        : isSpace
          ? 0.45 + ((i * 19) % 15) / 10
          : isClouds
            ? 0.7 + ((i * 9) % 16) / 10
            : 0.7 + ((i * 11) % 16) / 10,
      speed: isCoral ? 0.14 + ((i * 23) % 24) / 100 : isSpace ? 0.06 + ((i * 17) % 14) / 100 : 0.10 + ((i * 17) % 18) / 100,
      phase: i * 1.17,
    }));

    const unsub = subscribeSpatialPulse((nx, ny) => {
      pulseVal = 0.85;
      pulseX = nx;
      pulseY = -ny;
    });

    let prog: WebGLProgram | null = null;
    let vs: WebGLShader | null = null;
    let fs: WebGLShader | null = null;
    let buf: WebGLBuffer | null = null;
    let tex: WebGLTexture | null = null;

    let uRes: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uCamAngles: WebGLUniformLocation | null = null;
    let uWalk: WebGLUniformLocation | null = null;
    let uPulsePos: WebGLUniformLocation | null = null;
    let uPulse: WebGLUniformLocation | null = null;
    let uDark: WebGLUniformLocation | null = null;

    if (gl) {
      vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fragSrc = isCoral
        ? FRAG_PHOTOREAL_CORAL
        : isClouds
          ? FRAG_PHOTOREAL_CLOUDS
          : FRAG_PHOTOREAL_SPACE;
      fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
      if (vs && fs) {
        prog = gl.createProgram();
        if (prog) {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            gl.useProgram(prog);
            buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
              gl.STATIC_DRAW
            );
            const loc = gl.getAttribLocation(prog, 'aPos');
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

            uRes = gl.getUniformLocation(prog, 'uRes');
            uTime = gl.getUniformLocation(prog, 'uTime');
            uCamAngles = gl.getUniformLocation(prog, 'uCamAngles');
            uWalk = gl.getUniformLocation(prog, 'uWalk');
            uPulsePos = gl.getUniformLocation(prog, 'uPulsePos');
            uPulse = gl.getUniformLocation(prog, 'uPulse');
            uDark = gl.getUniformLocation(prog, 'uDark');

            tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.RGBA,
              1,
              1,
              0,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              new Uint8Array([14, 38, 62, 255])
            );

            const image = new Image();
            image.decoding = 'async';
            image.onload = () => {
              if (disposed || !gl || !tex) return;
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
              texReady = true;
            };
            image.src = spec.img;
          }
        }
      }
    }

    const resize = () => {
      if (disposed) return;
      const dpr = Math.min(window.devicePixelRatio || 1, isSpace ? 2.0 : 1.35);
      width = Math.max(1, glCanvas.clientWidth || window.innerWidth);
      height = Math.max(1, glCanvas.clientHeight || window.innerHeight);
      const pw = Math.max(1, Math.floor(width * dpr));
      const ph = Math.max(1, Math.floor(height * dpr));
      if (glCanvas.width !== pw || glCanvas.height !== ph) {
        glCanvas.width = pw;
        glCanvas.height = ph;
        if (gl) gl.viewport(0, 0, pw, ph);
      }
      if (fxCanvas.width !== pw || fxCanvas.height !== ph) {
        fxCanvas.width = pw;
        fxCanvas.height = ph;
        if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(glCanvas);

    const drawFrame = (ts: number) => {
      rafId = null;
      if (disposed) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const { isDark: dark, animated: anim, speed: spd } = propsRef.current;
      const reduce =
        document.documentElement.classList.contains('reduce-motion') ||
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      const activeAnim = anim && !reduce;

      if (activeAnim) {
        // Serene cinematic real-world pacing (never rushed!)
        elapsed += dt * speedToMultiplier(spd) * 0.72;
      }

      const motion = getSpatialMotionState();
      if (motion.pointerDown && ts - lastDragAt > 95) {
        lastDragAt = ts;
        pulseX = motion.pointerX;
        pulseY = -motion.pointerY;
        pulseVal = Math.max(pulseVal, 0.35);
      }
      pulseVal = Math.max(0, pulseVal * Math.exp(-dt * 1.35));

      const yaw = motion.yawRad;
      const pitch = motion.pitchRad;
      const roll = motion.rollRad;
      // Serene slow ambient drift + calm natural forward/backward locomotion
      const walkZ = motion.walkDepth + (activeAnim ? elapsed * 0.032 : 0);
      const strafeX = motion.strafeX;

      if (gl && prog && texReady) {
        if (uRes) gl.uniform2f(uRes, glCanvas.width, glCanvas.height);
        if (uTime) gl.uniform1f(uTime, elapsed);
        if (uCamAngles) gl.uniform3f(uCamAngles, yaw, pitch, roll);
        if (uWalk) gl.uniform2f(uWalk, strafeX, walkZ);
        if (uPulsePos) gl.uniform2f(uPulsePos, pulseX, pulseY);
        if (uPulse) gl.uniform1f(uPulse, pulseVal);
        if (uDark) gl.uniform1f(uDark, dark ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      if (fxCtx) {
        fxCtx.clearRect(0, 0, width, height);
        const safeDt = activeAnim ? dt : 0;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const cosP = Math.cos(pitch);
        const sinP = Math.sin(pitch);
        const fov = Math.min(width, height) * 0.92;
        const cx = width * 0.5;
        const cy = height * 0.5;

        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          if (isCoral) {
            p.y += p.speed * safeDt;
            p.x += Math.sin(elapsed * 0.65 + p.phase) * 0.035 * safeDt;
          } else {
            p.x += p.speed * 0.14 * safeDt;
            p.y += Math.sin(elapsed * 0.42 + p.phase) * 0.025 * safeDt;
          }

          const rx0 = wrapRange(p.x - strafeX * 0.45, -BOX_HALF_XZ, BOX_HALF_XZ);
          const ry0 = wrapRange(p.y, -BOX_HALF_Y, BOX_HALF_Y);
          const rz0 = wrapRange(p.z - walkZ * 0.65, -BOX_HALF_XZ, BOX_HALF_XZ);

          const rx = rx0 * cosY - rz0 * sinY;
          const rz1 = rx0 * sinY + rz0 * cosY;
          const ry = ry0 * cosP - rz1 * sinP;
          const rz = ry0 * sinP + rz1 * cosP;

          if (rz <= 0.45 || rz > BOX_HALF_XZ * 1.45) continue;

          const invZ = fov / rz;
          const sx = cx + rx * invZ;
          const sy = cy - ry * invZ;
          if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;

          const depthFade = Math.max(0.08, Math.min(1, 1 - rz / (BOX_HALF_XZ * 1.4)));
          const br = Math.max(0.5, p.r * (1.9 / rz));

          if (isCoral) {
            fxCtx.strokeStyle = `rgba(220, 250, 255, ${(0.16 + depthFade * 0.30).toFixed(2)})`;
            fxCtx.lineWidth = 0.65;
            fxCtx.beginPath();
            fxCtx.arc(sx, sy, br, 0, Math.PI * 2);
            fxCtx.stroke();

            fxCtx.fillStyle = `rgba(255, 255, 255, ${(0.28 + depthFade * 0.34).toFixed(2)})`;
            fxCtx.beginPath();
            fxCtx.arc(sx - br * 0.3, sy - br * 0.3, Math.max(0.3, br * 0.24), 0, Math.PI * 2);
            fxCtx.fill();
          } else if (isSpace) {
            // Crisp pinpoint 3D twinkling stars (white, sapphire-blue, warm Milky Way gold)
            const twinkle = 0.62 + 0.38 * Math.sin(elapsed * (1.2 + (i % 5) * 0.35) + p.phase);
            const alpha = Math.min(0.96, (0.28 + depthFade * 0.68) * twinkle * (dark ? 1.0 : 0.85));
            const colorIdx = i % 5;
            const rgb =
              colorIdx === 0
                ? '186, 230, 253'
                : colorIdx === 1
                  ? '253, 230, 138'
                  : colorIdx === 2
                    ? '216, 180, 254'
                    : '255, 255, 255';
            const sr = Math.max(0.55, Math.min(2.2, p.r * (1.55 / Math.max(1.1, rz))));
            if (sr > 1.3) {
              fxCtx.fillStyle = `rgba(${rgb}, ${(alpha * 0.24).toFixed(2)})`;
              fxCtx.beginPath();
              fxCtx.arc(sx, sy, sr * 2.4, 0, Math.PI * 2);
              fxCtx.fill();
            }
            fxCtx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
            fxCtx.beginPath();
            fxCtx.arc(sx, sy, sr, 0, Math.PI * 2);
            fxCtx.fill();
          } else if (isClouds) {
            const alpha = (0.12 + depthFade * 0.18) * (dark ? 0.55 : 0.72);
            fxCtx.fillStyle = `rgba(255, 250, 240, ${alpha.toFixed(2)})`;
            fxCtx.beginPath();
            fxCtx.arc(sx, sy, br * 1.15, 0, Math.PI * 2);
            fxCtx.fill();
          } else {
            const alpha = (0.10 + depthFade * 0.18) * (dark ? 0.60 : 0.90);
            fxCtx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
            fxCtx.beginPath();
            fxCtx.arc(sx, sy, br, 0, Math.PI * 2);
            fxCtx.fill();
          }
        }
      }

      emitWorldLightFlash((Math.sin(elapsed * 0.65) * 0.5 + 0.5) * 0.12 + pulseVal * 0.28);

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const onVisibility = () => {
      if (disposed) return;
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (rafId === null) {
        lastTs = 0;
        rafId = requestAnimationFrame(drawFrame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    drawFrame(performance.now());

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      unsub();
      if (gl) {
        if (tex) gl.deleteTexture(tex);
        if (buf) gl.deleteBuffer(buf);
        if (prog) gl.deleteProgram(prog);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
      }
      resetWorldLightPalette();
    };
  }, [kind, spec.mode, spec.img, spec.rgb1, spec.rgb2]);

  return (
    <div
      className={`absolute inset-0 w-full h-full overflow-hidden ${className}`}
      style={{ background: isDark ? spec.fallbackDark : spec.fallbackLight }}
      aria-hidden="true"
    >
      {spec.mode !== 'crystal' && (
        <canvas
          ref={glCanvasRef}
          className="absolute inset-0 w-full h-full block"
          style={{ pointerEvents: 'none' }}
        />
      )}
      <canvas
        ref={fxCanvasRef}
        className="absolute inset-0 w-full h-full block"
        style={{ pointerEvents: 'none' }}
      />
    </div>
  );
};
