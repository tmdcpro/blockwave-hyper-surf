import * as THREE from 'three';
import { PlayerState } from '../types';
import type { SurfPhysicsConfig } from '../types';
import { clamp } from '../utils/math';
import { getTerrainHeight, getTerrainNormal } from '../terrain/terrain-generator';

/** Default physics config tuned for CS-like surf feel */
export const DEFAULT_PHYSICS_CONFIG: SurfPhysicsConfig = {
  gravity: 350,
  airAcceleration: 1000,
  airSpeedCap: 30,
  groundAcceleration: 80,
  groundSpeedLimit: 320,
  groundFriction: 2,
  jumpImpulse: 200,
  maxVelocity: 3500,
  minRampAngle: Math.PI / 6, // 30 degrees - detect ramps earlier
};

/** Minimum forward speed so player always progresses through terrain */
const MIN_FORWARD_SPEED = 40;

/** Input state from the player */
export interface PlayerInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  /** Yaw angle in radians (from mouse look) */
  yaw: number;
  /** Pitch angle in radians */
  pitch: number;
}

/** Physics state of the player */
export interface PhysicsState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  playerState: PlayerState;
  isOnGround: boolean;
  surfaceNormal: THREE.Vector3;
  speed: number;
  maxSpeedReached: number;
  totalSpeedAccumulator: number;
  speedSampleCount: number;
}

/**
 * Create initial physics state at a spawn point.
 */
export function createPhysicsState(spawnPoint: THREE.Vector3): PhysicsState {
  return {
    position: spawnPoint.clone(),
    velocity: new THREE.Vector3(0, 0, 80), // Initial forward velocity
    playerState: PlayerState.InAir,
    isOnGround: false,
    surfaceNormal: new THREE.Vector3(0, 1, 0),
    speed: 0,
    maxSpeedReached: 0,
    totalSpeedAccumulator: 0,
    speedSampleCount: 0,
  };
}

/**
 * Run a single physics tick.
 * Fixed timestep simulation (called at 128Hz).
 */
export function physicsTick(
  state: PhysicsState,
  input: PlayerInput,
  heightMap: Map<string, number>,
  blockSize: number,
  dt: number,
  config: SurfPhysicsConfig = DEFAULT_PHYSICS_CONFIG
): void {
  // Get forward and right vectors from yaw
  const forward = new THREE.Vector3(
    -Math.sin(input.yaw),
    0,
    -Math.cos(input.yaw)
  );
  const right = new THREE.Vector3(
    Math.cos(input.yaw),
    0,
    -Math.sin(input.yaw)
  );

  // Build wish direction from input
  const wishDir = new THREE.Vector3(0, 0, 0);
  if (input.forward) wishDir.add(forward);
  if (input.backward) wishDir.sub(forward);
  if (input.right) wishDir.add(right);
  if (input.left) wishDir.sub(right);
  if (wishDir.lengthSq() > 0) wishDir.normalize();

  // Get terrain info at current position
  const terrainHeight = getTerrainHeight(heightMap, state.position.x, state.position.z, blockSize);
  const terrainNormal = getTerrainNormal(heightMap, state.position.x, state.position.z, blockSize);
  
  // Check if surface is a ramp (angle from vertical > minRampAngle)
  const upDot = terrainNormal.dot(new THREE.Vector3(0, 1, 0));
  const surfaceAngle = Math.acos(clamp(upDot, -1, 1));
  const isRamp = surfaceAngle > config.minRampAngle * 0.5 && surfaceAngle < Math.PI * 0.45;

  // Determine player state based on position relative to terrain
  const feetHeight = state.position.y;
  const groundThreshold = terrainHeight + 1.2; // Player height offset

  if (feetHeight <= groundThreshold && terrainHeight > -50) {
    if (isRamp) {
      state.playerState = PlayerState.OnRamp;
      state.isOnGround = false;
    } else {
      state.playerState = PlayerState.OnGround;
      state.isOnGround = true;
    }
    state.surfaceNormal = terrainNormal;
  } else {
    state.playerState = PlayerState.InAir;
    state.isOnGround = false;
  }

  // Apply physics based on state
  switch (state.playerState) {
    case PlayerState.OnGround:
      applyGroundMovement(state, wishDir, input, dt, config);
      break;
    case PlayerState.InAir:
      applyAirMovement(state, wishDir, dt, config);
      break;
    case PlayerState.OnRamp:
      applyRampMovement(state, wishDir, terrainNormal, dt, config);
      break;
  }

  // Apply gravity (always, but modified on ramps)
  if (state.playerState !== PlayerState.OnGround) {
    if (state.playerState === PlayerState.OnRamp) {
      // On ramp: gravity projects along the surface
      const gravityVec = new THREE.Vector3(0, -config.gravity * dt, 0);
      const normalComponent = terrainNormal.clone().multiplyScalar(gravityVec.dot(terrainNormal));
      const slideGravity = gravityVec.clone().sub(normalComponent);
      state.velocity.add(slideGravity);
    } else {
      state.velocity.y -= config.gravity * dt;
    }
  }

  // Clamp velocity
  const horizontalSpeed = Math.sqrt(state.velocity.x ** 2 + state.velocity.z ** 2);
  if (horizontalSpeed > config.maxVelocity) {
    const scale = config.maxVelocity / horizontalSpeed;
    state.velocity.x *= scale;
    state.velocity.z *= scale;
  }

  // Move position
  state.position.add(state.velocity.clone().multiplyScalar(dt));

  // Ground collision: snap to surface if below
  if (state.position.y < groundThreshold && terrainHeight > -50) {
    state.position.y = groundThreshold;
    
    if (state.playerState === PlayerState.OnGround && state.velocity.y < 0) {
      state.velocity.y = 0;
    }
  }

  // Void death: respawn if fallen too far below terrain
  if (state.position.y < -50) {
    // Respawn above terrain at current Z
    const respawnHeight = getTerrainHeight(heightMap, 0, state.position.z + 10, blockSize);
    state.position.x = 0;
    state.position.y = (respawnHeight > -50 ? respawnHeight : 10) + 10;
    state.velocity.set(0, 0, 80);
  }

  // Keep player from going backwards
  if (state.position.z < 0) {
    state.position.z = 0;
  }

  // Ensure minimum forward speed so player always progresses
  if (state.velocity.z < MIN_FORWARD_SPEED) {
    state.velocity.z = MIN_FORWARD_SPEED;
  }

  // Update speed tracking
  state.speed = state.velocity.length();
  state.maxSpeedReached = Math.max(state.maxSpeedReached, state.speed);
  state.totalSpeedAccumulator += state.speed;
  state.speedSampleCount++;
}

/**
 * Ground movement: acceleration with friction.
 */
function applyGroundMovement(
  state: PhysicsState,
  wishDir: THREE.Vector3,
  input: PlayerInput,
  dt: number,
  config: SurfPhysicsConfig
): void {
  // Apply friction
  const speed = state.velocity.length();
  if (speed > 0) {
    const drop = speed * config.groundFriction * dt;
    const newSpeed = Math.max(0, speed - drop);
    state.velocity.multiplyScalar(newSpeed / speed);
  }

  // Apply acceleration
  if (wishDir.lengthSq() > 0) {
    const currentSpeed = state.velocity.dot(wishDir);
    const addSpeed = config.groundSpeedLimit - currentSpeed;
    if (addSpeed > 0) {
      const accelSpeed = Math.min(config.groundAcceleration * dt * config.groundSpeedLimit, addSpeed);
      state.velocity.add(wishDir.clone().multiplyScalar(accelSpeed));
    }
  }

  // Jump
  if (input.jump) {
    state.velocity.y = config.jumpImpulse;
    state.playerState = PlayerState.InAir;
    state.isOnGround = false;
  }
}

/**
 * Air movement: air-strafing (the core of surf physics).
 * Only accelerate along wish direction, capped to airSpeedCap.
 * This allows building speed by curving mouse + strafing.
 */
function applyAirMovement(
  state: PhysicsState,
  wishDir: THREE.Vector3,
  dt: number,
  config: SurfPhysicsConfig
): void {
  if (wishDir.lengthSq() === 0) return;

  // Project current velocity onto wish direction
  const currentSpeed = state.velocity.dot(wishDir);
  
  // Only accelerate up to airSpeedCap in the wish direction
  const addSpeed = config.airSpeedCap - currentSpeed;
  if (addSpeed <= 0) return;

  const accelSpeed = Math.min(config.airAcceleration * dt, addSpeed);
  state.velocity.add(wishDir.clone().multiplyScalar(accelSpeed));
}

/**
 * Ramp movement: slide along surface with minimal friction.
 * This is what makes surfing work.
 */
function applyRampMovement(
  state: PhysicsState,
  wishDir: THREE.Vector3,
  surfaceNormal: THREE.Vector3,
  dt: number,
  config: SurfPhysicsConfig
): void {
  // Project velocity onto the ramp plane (remove normal component)
  const normalSpeed = state.velocity.dot(surfaceNormal);
  if (normalSpeed < 0) {
    // Moving into the ramp: remove the into-ramp component
    state.velocity.sub(surfaceNormal.clone().multiplyScalar(normalSpeed));
  }

  // Apply air-style strafing on ramps (this is how you steer while surfing)
  if (wishDir.lengthSq() > 0) {
    // Project wish direction onto ramp plane
    const wishOnPlane = wishDir.clone()
      .sub(surfaceNormal.clone().multiplyScalar(wishDir.dot(surfaceNormal)))
      .normalize();

    if (wishOnPlane.lengthSq() > 0) {
      const currentSpeed = state.velocity.dot(wishOnPlane);
      const addSpeed = config.airSpeedCap - currentSpeed;
      if (addSpeed > 0) {
        const accelSpeed = Math.min(config.airAcceleration * dt, addSpeed);
        state.velocity.add(wishOnPlane.multiplyScalar(accelSpeed));
      }
    }
  }

  // Minimal friction on ramps (much less than ground)
  const rampFriction = 0.2;
  const speed = state.velocity.length();
  if (speed > 0) {
    const drop = speed * rampFriction * dt;
    const newSpeed = Math.max(0, speed - drop);
    state.velocity.multiplyScalar(newSpeed / speed);
  }
}
