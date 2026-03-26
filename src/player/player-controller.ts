import * as THREE from 'three';
import type { PlayerInput } from '../physics/surf-physics';

/**
 * Player controller: handles input, camera, and pointer lock.
 */
export class PlayerController {
  public yaw = 0;
  public pitch = 0;
  public input: PlayerInput;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLElement;
  private isLocked = false;
  private readonly mouseSensitivity = 0.002;
  private readonly keys = new Set<string>();

  // Camera smoothing
  private readonly targetPosition = new THREE.Vector3();
  private readonly smoothPosition = new THREE.Vector3();
  private readonly cameraOffset = new THREE.Vector3(0, 2, 0); // Eye height

  // FOV effects
  private readonly baseFOV = 90;
  private readonly maxFOV = 120;
  private currentFOV: number;

  constructor(camera: THREE.PerspectiveCamera, canvas: HTMLElement) {
    this.camera = camera;
    this.canvas = canvas;
    this.currentFOV = this.baseFOV;

    this.input = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      jump: false,
      yaw: 0,
      pitch: 0,
    };

    this.setupEventListeners();
  }

  private setupEventListeners(): void {
    // Keyboard
    document.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });
    document.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    // Mouse move (pointer lock)
    document.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      this.yaw -= e.movementX * this.mouseSensitivity;
      this.pitch -= e.movementY * this.mouseSensitivity;
      this.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.pitch));
    });

    // Pointer lock change
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.canvas;
    });
  }

  /**
   * Request pointer lock on the canvas.
   */
  requestPointerLock(): void {
    this.canvas.requestPointerLock();
  }

  /**
   * Release pointer lock.
   */
  releasePointerLock(): void {
    if (this.isLocked) {
      document.exitPointerLock();
    }
  }

  get pointerIsLocked(): boolean {
    return this.isLocked;
  }

  /**
   * Update input state from current keys and mouse.
   */
  updateInput(): void {
    this.input.forward = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    this.input.backward = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    this.input.left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    this.input.right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    this.input.jump = this.keys.has('Space');
    this.input.yaw = this.yaw;
    this.input.pitch = this.pitch;
  }

  /**
   * Update camera position and rotation to follow the player.
   */
  updateCamera(playerPosition: THREE.Vector3, playerSpeed: number, dt: number): void {
    // Target position (player pos + eye height)
    this.targetPosition.copy(playerPosition).add(this.cameraOffset);

    // Smooth interpolation for camera position
    const smoothFactor = 1.0 - Math.pow(0.001, dt);
    this.smoothPosition.lerp(this.targetPosition, smoothFactor);
    this.camera.position.copy(this.smoothPosition);

    // Set camera rotation from yaw/pitch
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    // Speed-based FOV effect
    const speedRatio = Math.min(playerSpeed / 1500, 1);
    const targetFOV = this.baseFOV + (this.maxFOV - this.baseFOV) * speedRatio * speedRatio;
    this.currentFOV += (targetFOV - this.currentFOV) * 0.05;
    this.camera.fov = this.currentFOV;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Set camera position directly (for initial spawn).
   */
  setPosition(pos: THREE.Vector3): void {
    this.smoothPosition.copy(pos).add(this.cameraOffset);
    this.targetPosition.copy(this.smoothPosition);
    this.camera.position.copy(this.smoothPosition);
    // Look forward (along +Z), slightly down to see terrain
    this.yaw = Math.PI;
    this.pitch = 0.15;
  }

  /**
   * Dispose event listeners.
   */
  dispose(): void {
    // Event listeners are on document, they'll be cleaned up on page unload
  }
}
