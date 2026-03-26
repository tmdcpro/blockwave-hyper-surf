import * as THREE from 'three';
import type { NormalizedCandle, TerrainConfig } from '../types';
import { lerp, clamp } from '../utils/math';

/** Default terrain generation config */
export const DEFAULT_TERRAIN_CONFIG: TerrainConfig = {
  segmentLength: 24,
  maxHeight: 60,
  minWidth: 8,
  maxWidth: 20,
  blockSize: 1.0,
  rampAngle: 50,
};

/** Color palette for blocks */
const BULL_COLOR = new THREE.Color(0x00ff44);
const BEAR_COLOR = new THREE.Color(0xff2222);
const BULL_COLOR_DARK = new THREE.Color(0x004411);
const BEAR_COLOR_DARK = new THREE.Color(0x440808);
const GOLD_COLOR = new THREE.Color(0xffd700);
const NEUTRAL_COLOR = new THREE.Color(0x333333);

/** A single block in the terrain */
interface TerrainBlock {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
  decay: number; // 0 = pristine, 1 = fully decayed
}

/** Result of terrain generation */
export interface TerrainData {
  blocks: TerrainBlock[];
  /** Height at each Z position (for collision) */
  heightMap: Map<string, number>;
  /** Total Z length of the terrain */
  totalLength: number;
  /** Spawn position */
  spawnPoint: THREE.Vector3;
  /** End position Z */
  endZ: number;
}

/**
 * Generate surfable terrain from normalized candle data.
 * 
 * The terrain forms a series of ramps that go up and down
 * following the price action. The player surfs along these ramps.
 */
export function generateTerrain(
  candles: NormalizedCandle[],
  config: TerrainConfig = DEFAULT_TERRAIN_CONFIG
): TerrainData {
  const blocks: TerrainBlock[] = [];
  const heightMap = new Map<string, number>();
  const { segmentLength, maxHeight, minWidth, maxWidth, blockSize } = config;

  // Build height profile from candle data
  const heightProfile = buildHeightProfile(candles, segmentLength, maxHeight, blockSize);
  
  // Find the all-time high candle index
  let athIndex = 0;
  let athPrice = 0;
  for (const c of candles) {
    if (c.normalizedHigh > athPrice) {
      athPrice = c.normalizedHigh;
      athIndex = c.index;
    }
  }

  // Calculate rolling bearishness for atmospheric decay
  const bearishness = calculateBearishness(candles);

  // Generate blocks for each candle segment
  for (let ci = 0; ci < candles.length; ci++) {
    const candle = candles[ci];
    const segmentStartZ = ci * segmentLength;
    const width = lerp(minWidth, maxWidth, candle.normalizedVolume);
    const halfWidth = Math.floor(width / (2 * blockSize));
    const isATH = ci === athIndex;
    const decay = bearishness[ci];

    // Generate blocks along this segment
    for (let dz = 0; dz < segmentLength; dz += blockSize) {
      const z = segmentStartZ + dz;
      const profileIndex = Math.floor(z / blockSize);
      
      if (profileIndex >= heightProfile.length) break;
      
      const surfaceHeight = heightProfile[profileIndex];

      for (let dx = -halfWidth; dx <= halfWidth; dx++) {
        const x = dx * blockSize;
        
        // Surface block: half-pipe / channel shape for surfing
        // Center is LOW (floor), edges are HIGH (ramp walls)
        const distFromCenter = Math.abs(dx) / halfWidth;
        const wallHeight = 12; // How tall the ramp walls are
        const floorDip = 4; // How much lower the center is than the base height
        // Parabolic channel: low at center, high at edges
        const rampOffset = distFromCenter * distFromCenter * wallHeight - floorDip * (1 - distFromCenter);
        const blockY = Math.max(0, surfaceHeight + rampOffset);

        // Determine block color
        let color: THREE.Color;
        if (isATH && dz < blockSize * 3) {
          color = GOLD_COLOR.clone();
        } else if (candle.isBullish) {
          color = lerpColor(BULL_COLOR_DARK, BULL_COLOR, 1 - distFromCenter);
        } else {
          color = lerpColor(BEAR_COLOR_DARK, BEAR_COLOR, 1 - distFromCenter);
        }

        // Apply atmospheric decay (desaturation toward grey)
        if (decay > 0.3) {
          const grey = NEUTRAL_COLOR.clone();
          color = lerpColor(color, grey, (decay - 0.3) * 0.8);
        }

        blocks.push({
          x,
          y: blockY,
          z,
          color,
          decay,
        });

        // Also add blocks below the surface for depth (2-3 layers)
        const depthLayers = Math.min(3, Math.floor(blockY / blockSize));
        for (let layer = 1; layer <= depthLayers; layer++) {
          const subY = blockY - layer * blockSize;
          if (subY < 0) break;
          const subColor = color.clone().multiplyScalar(0.5 - layer * 0.1);
          blocks.push({
            x,
            y: subY,
            z,
            color: subColor,
            decay,
          });
        }

        // Store height for collision
        const key = heightKey(x, z, blockSize);
        const existingHeight = heightMap.get(key);
        if (existingHeight === undefined || blockY > existingHeight) {
          heightMap.set(key, blockY);
        }
      }
    }
  }

  const totalLength = candles.length * segmentLength;
  // Spawn at the channel floor level (surfaceHeight - floorDip) + small offset
  const spawnHeight = heightProfile.length > 0 ? heightProfile[0] - 2 : 10;

  return {
    blocks,
    heightMap,
    totalLength,
    spawnPoint: new THREE.Vector3(0, spawnHeight, 2),
    endZ: totalLength,
  };
}

/**
 * Build a smooth height profile from candle data.
 * Each candle traces: open -> high/low -> low/high -> close
 */
function buildHeightProfile(
  candles: NormalizedCandle[],
  segmentLength: number,
  maxHeight: number,
  blockSize: number
): number[] {
  const profile: number[] = [];
  const stepsPerSegment = Math.floor(segmentLength / blockSize);

  for (let ci = 0; ci < candles.length; ci++) {
    const c = candles[ci];
    
    // Key heights for this candle
    const openH = c.normalizedOpen * maxHeight;
    const highH = c.normalizedHigh * maxHeight;
    const lowH = c.normalizedLow * maxHeight;
    const closeH = c.normalizedClose * maxHeight;

    for (let step = 0; step < stepsPerSegment; step++) {
      const t = step / stepsPerSegment;
      let height: number;

      if (c.isBullish) {
        // Bullish: open -> low -> high -> close
        if (t < 0.25) {
          height = lerp(openH, lowH, t * 4);
        } else if (t < 0.75) {
          height = lerp(lowH, highH, (t - 0.25) * 2);
        } else {
          height = lerp(highH, closeH, (t - 0.75) * 4);
        }
      } else {
        // Bearish: open -> high -> low -> close
        if (t < 0.25) {
          height = lerp(openH, highH, t * 4);
        } else if (t < 0.75) {
          height = lerp(highH, lowH, (t - 0.25) * 2);
        } else {
          height = lerp(lowH, closeH, (t - 0.75) * 4);
        }
      }

      // Smooth transition between candles using cubic interpolation
      if (ci > 0 && step < 3) {
        const prevClose = candles[ci - 1].normalizedClose * maxHeight;
        const blendT = step / 3;
        height = lerp(prevClose, height, blendT * blendT);
      }

      profile.push(Math.max(1, height));
    }
  }

  return profile;
}

/**
 * Calculate bearishness score for each candle (rolling window).
 * Used for atmospheric decay.
 * 0 = bullish, 1 = extremely bearish.
 */
function calculateBearishness(candles: NormalizedCandle[]): number[] {
  const window = 10;
  const result: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - window);
    let bearCount = 0;
    let totalDrop = 0;

    for (let j = start; j <= i; j++) {
      if (!candles[j].isBullish) {
        bearCount++;
        totalDrop += (candles[j].open - candles[j].close) / candles[j].open;
      }
    }

    const bearRatio = bearCount / (i - start + 1);
    const avgDrop = totalDrop / (i - start + 1);
    
    // Combine ratio and magnitude
    result.push(clamp(bearRatio * 0.6 + avgDrop * 10, 0, 1));
  }

  return result;
}

/** Generate a height map key for collision lookup (uses floor to match bilinear lookup) */
function heightKey(x: number, z: number, blockSize: number): string {
  const gx = Math.floor(x / blockSize + 0.5);
  const gz = Math.floor(z / blockSize + 0.5);
  return `${gx},${gz}`;
}

/** Lerp between two THREE.Colors */
function lerpColor(a: THREE.Color, b: THREE.Color, t: number): THREE.Color {
  return new THREE.Color(
    lerp(a.r, b.r, t),
    lerp(a.g, b.g, t),
    lerp(a.b, b.b, t)
  );
}

/**
 * Get terrain height at a world position (for collision).
 * Uses bilinear interpolation between nearby grid cells for smooth collision.
 */
export function getTerrainHeight(
  heightMap: Map<string, number>,
  worldX: number,
  worldZ: number,
  blockSize: number
): number {
  const gx = worldX / blockSize;
  const gz = worldZ / blockSize;
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const fx = gx - x0;
  const fz = gz - z0;

  // Sample 4 corners
  const h00 = heightMap.get(`${x0},${z0}`) ?? -100;
  const h10 = heightMap.get(`${x0 + 1},${z0}`) ?? -100;
  const h01 = heightMap.get(`${x0},${z0 + 1}`) ?? -100;
  const h11 = heightMap.get(`${x0 + 1},${z0 + 1}`) ?? -100;

  // If all corners are missing, no terrain here
  if (h00 < -50 && h10 < -50 && h01 < -50 && h11 < -50) return -100;

  // Replace missing corners with the average of valid ones
  const valid = [h00, h10, h01, h11].filter(h => h > -50);
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  const s00 = h00 > -50 ? h00 : avg;
  const s10 = h10 > -50 ? h10 : avg;
  const s01 = h01 > -50 ? h01 : avg;
  const s11 = h11 > -50 ? h11 : avg;

  // Bilinear interpolation
  const top = s00 * (1 - fx) + s10 * fx;
  const bottom = s01 * (1 - fx) + s11 * fx;
  return top * (1 - fz) + bottom * fz;
}

/**
 * Get terrain surface normal at a position (approximate).
 * Used for ramp detection.
 */
export function getTerrainNormal(
  heightMap: Map<string, number>,
  worldX: number,
  worldZ: number,
  blockSize: number
): THREE.Vector3 {
  const h = getTerrainHeight(heightMap, worldX, worldZ, blockSize);
  const hPx = getTerrainHeight(heightMap, worldX + blockSize, worldZ, blockSize);
  const hNx = getTerrainHeight(heightMap, worldX - blockSize, worldZ, blockSize);
  const hPz = getTerrainHeight(heightMap, worldX, worldZ + blockSize, blockSize);
  const hNz = getTerrainHeight(heightMap, worldX, worldZ - blockSize, blockSize);

  // Central differences for gradient
  const dx = (hPx - hNx) / (2 * blockSize);
  const dz = (hPz - hNz) / (2 * blockSize);

  // Normal from gradient
  const normal = new THREE.Vector3(-dx, 1, -dz).normalize();
  
  // If we got a degenerate normal (all neighbors are -100), return up
  if (h < -50) return new THREE.Vector3(0, 1, 0);
  
  return normal;
}
