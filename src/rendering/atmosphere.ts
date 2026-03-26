import * as THREE from 'three';
import type { AtmosphereState } from '../types';
import type { NormalizedCandle } from '../types';
import { clamp, lerp } from '../utils/math';

/** Bull market colors */
const BULL_BG = new THREE.Color(0x010108);
const BULL_FOG = new THREE.Color(0x010108);

/** Bear market colors */
const BEAR_BG = new THREE.Color(0x050202);
const BEAR_FOG = new THREE.Color(0x080303);

/** Crash colors */
const CRASH_BG = new THREE.Color(0x0a0000);
const CRASH_FOG = new THREE.Color(0x100000);

/**
 * Calculate atmosphere state from current candle index.
 */
export function calculateAtmosphere(
  candles: NormalizedCandle[],
  currentIndex: number
): AtmosphereState {
  const window = 10;
  const start = Math.max(0, currentIndex - window);
  const end = Math.min(candles.length - 1, currentIndex);

  let bullCount = 0;
  let totalPriceChange = 0;

  for (let i = start; i <= end; i++) {
    if (candles[i].isBullish) bullCount++;
    if (i > start) {
      totalPriceChange += (candles[i].normalizedClose - candles[i - 1].normalizedClose);
    }
  }

  const range = end - start + 1;
  const bullRatio = bullCount / range;
  const avgChange = totalPriceChange / Math.max(1, range - 1);

  // Market mood: 0 = crash, 0.5 = neutral, 1 = bull
  const mood = clamp(bullRatio * 0.6 + (avgChange * 5 + 0.5) * 0.4, 0, 1);

  // Fog gets thicker during bear markets
  const fogDensity = lerp(0.008, 0.002, mood);

  // Saturation drops during bear markets
  const saturation = lerp(0.2, 1.0, mood);

  // Ambient light dims during bear markets
  const ambientIntensity = lerp(0.3, 0.7, mood);

  return { marketMood: mood, fogDensity, saturation, ambientIntensity };
}

/**
 * Apply atmosphere state to the scene.
 */
export function applyAtmosphere(
  scene: THREE.Scene,
  ambientLight: THREE.AmbientLight,
  directionalLight: THREE.DirectionalLight,
  atmosphere: AtmosphereState
): void {
  const { marketMood, fogDensity, ambientIntensity } = atmosphere;

  // Interpolate background color
  let bgColor: THREE.Color;
  let fogColor: THREE.Color;

  if (marketMood > 0.5) {
    const t = (marketMood - 0.5) * 2; // 0-1 for bull range
    bgColor = BEAR_BG.clone().lerp(BULL_BG, t);
    fogColor = BEAR_FOG.clone().lerp(BULL_FOG, t);
  } else {
    const t = marketMood * 2; // 0-1 for bear range
    bgColor = CRASH_BG.clone().lerp(BEAR_BG, t);
    fogColor = CRASH_FOG.clone().lerp(BEAR_FOG, t);
  }

  scene.background = bgColor;
  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.copy(fogColor);
    scene.fog.density = fogDensity;
  }

  // Adjust lighting
  ambientLight.intensity = ambientIntensity;

  // Directional light gets redder during crashes
  if (marketMood < 0.3) {
    directionalLight.color.setRGB(1, 0.3, 0.2);
    directionalLight.intensity = 0.5;
  } else {
    directionalLight.color.setRGB(1, 1, 1);
    directionalLight.intensity = lerp(0.5, 0.8, marketMood);
  }
}
