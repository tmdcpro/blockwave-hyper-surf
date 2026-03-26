import * as THREE from 'three';
import { GameState } from '../types';
import type { NormalizedCandle, RunStats } from '../types';
import { fetchCandles, normalizeCandles, estimateLiquidations } from '../data/market-data';
import { generateTerrain, DEFAULT_TERRAIN_CONFIG } from '../terrain/terrain-generator';
import type { TerrainData } from '../terrain/terrain-generator';
import { createTerrainMesh, createGroundPlane, createFloatingParticles } from '../terrain/terrain-mesh';
import { createPhysicsState, physicsTick, DEFAULT_PHYSICS_CONFIG } from '../physics/surf-physics';
import type { PhysicsState } from '../physics/surf-physics';
import { PlayerController } from '../player/player-controller';
import { createScene, setupLights, createSkybox } from '../rendering/scene-setup';
import { calculateAtmosphere, applyAtmosphere } from '../rendering/atmosphere';
import { HUD, showEndScreen } from '../ui/hud';

/**
 * Main game class. Orchestrates all systems.
 */
export class Game {
  // Three.js
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private ambientLight!: THREE.AmbientLight;
  private directionalLight!: THREE.DirectionalLight;
  private pointLight!: THREE.PointLight;

  // Game systems
  private playerController!: PlayerController;
  private physicsState!: PhysicsState;
  private hud!: HUD;

  // Data
  private candles: NormalizedCandle[] = [];
  private rawCandles: import('../types').CandleData[] = [];
  private terrainData!: TerrainData;
  private terrainMesh: THREE.InstancedMesh | null = null;
  private floatingParticles: THREE.InstancedMesh | null = null;

  // State
  private gameState: GameState = GameState.Menu;
  private elapsedTime = 0;
  private asset = '';
  private timeframe = '';
  private candleCount = 200;

  // Timing
  private lastFrameTime = 0;
  private physicsAccumulator = 0;
  private readonly physicsDt = 1 / 128; // 128Hz fixed timestep

  // Animation
  private animationFrameId = 0;
  private particleTime = 0;

  /**
   * Initialize the game engine (scene, renderer, etc.)
   */
  init(): void {
    const { scene, camera, renderer } = createScene();
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;

    // Add canvas to DOM
    const app = document.getElementById('app')!;
    app.insertBefore(renderer.domElement, app.firstChild);

    // Lights
    const lights = setupLights(scene);
    this.ambientLight = lights.ambientLight;
    this.directionalLight = lights.directionalLight;
    this.pointLight = lights.pointLight;

    // Skybox
    createSkybox(scene);

    // Ground plane
    scene.add(createGroundPlane());

    // HUD
    this.hud = new HUD();

    // Player controller
    this.playerController = new PlayerController(camera, renderer.domElement);

    // Setup menu interactions
    this.setupMenu();

    // Start render loop
    this.lastFrameTime = performance.now();
    this.renderLoop();
  }

  /**
   * Setup main menu event handlers.
   */
  private setupMenu(): void {
    const startBtn = document.getElementById('start-btn')!;
    const loadingText = document.getElementById('loading-text')!;

    startBtn.addEventListener('click', async () => {
      const assetSelect = document.getElementById('asset-select') as HTMLSelectElement;
      const timeframeSelect = document.getElementById('timeframe-select') as HTMLSelectElement;
      const candleCountSelect = document.getElementById('candle-count') as HTMLSelectElement;

      this.asset = assetSelect.value;
      this.timeframe = timeframeSelect.value;
      this.candleCount = parseInt(candleCountSelect.value);

      startBtn.setAttribute('disabled', 'true');
      loadingText.textContent = 'Fetching market data...';
      this.gameState = GameState.Loading;

      try {
        // Fetch market data
        loadingText.textContent = `Fetching ${this.candleCount} candles for ${this.asset}...`;
        this.rawCandles = await fetchCandles(this.asset, this.timeframe, this.candleCount);
        this.candles = normalizeCandles(this.rawCandles);

        // Generate terrain
        loadingText.textContent = 'Generating terrain from market data...';
        await this.delay(50); // Allow UI to update
        this.terrainData = generateTerrain(this.candles, DEFAULT_TERRAIN_CONFIG);

        // Create terrain mesh
        loadingText.textContent = `Building ${this.terrainData.blocks.length.toLocaleString()} blocks...`;
        await this.delay(50);

        if (this.terrainMesh) {
          this.scene.remove(this.terrainMesh);
          this.terrainMesh.dispose();
        }
        this.terrainMesh = createTerrainMesh(this.terrainData);
        this.scene.add(this.terrainMesh);

        // Create floating particles
        if (this.floatingParticles) {
          this.scene.remove(this.floatingParticles);
          this.floatingParticles.dispose();
        }
        this.floatingParticles = createFloatingParticles(this.terrainData, this.candleCount);
        this.scene.add(this.floatingParticles);

        // Initialize physics
        this.physicsState = createPhysicsState(this.terrainData.spawnPoint);

        // Position camera at spawn
        this.playerController.setPosition(this.terrainData.spawnPoint);

        // Hide menu, show click-to-start
        document.getElementById('menu-overlay')!.classList.add('hidden');
        document.getElementById('click-to-start')!.classList.remove('hidden');

        this.gameState = GameState.WaitingToStart;
        this.elapsedTime = 0;

        // Initialize HUD
        this.hud.init();

        // Persistent click handler for start and resume.
        // Uses the canvas element directly so pointer lock requests
        // come from a user gesture on the correct element.
        this.renderer.domElement.addEventListener('click', () => {
          if (this.gameState !== GameState.WaitingToStart) return;
          this.playerController.requestPointerLock();
          document.getElementById('click-to-start')!.classList.add('hidden');
          this.gameState = GameState.Playing;
          this.hud.showCrosshair(true);
        });

      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unknown error';
        loadingText.textContent = `Error: ${msg}. Try a different asset or timeframe.`;
        startBtn.removeAttribute('disabled');
        this.gameState = GameState.Menu;
      }
    });
  }

  /**
   * Main render/game loop.
   */
  private renderLoop(): void {
    this.animationFrameId = requestAnimationFrame(() => this.renderLoop());

    const now = performance.now();
    const frameDt = Math.min((now - this.lastFrameTime) / 1000, 0.1); // Cap at 100ms
    this.lastFrameTime = now;

    if (this.gameState === GameState.Playing) {
      // Update input
      this.playerController.updateInput();

      // Fixed timestep physics
      this.physicsAccumulator += frameDt;
      while (this.physicsAccumulator >= this.physicsDt) {
        physicsTick(
          this.physicsState,
          this.playerController.input,
          this.terrainData.heightMap,
          DEFAULT_TERRAIN_CONFIG.blockSize,
          this.physicsDt,
          DEFAULT_PHYSICS_CONFIG
        );
        this.physicsAccumulator -= this.physicsDt;
      }

      // Update camera
      this.playerController.updateCamera(
        this.physicsState.position,
        this.physicsState.speed,
        frameDt
      );

      // Move point light to follow player
      this.pointLight.position.copy(this.physicsState.position);
      this.pointLight.position.y += 5;

      // Update elapsed time
      this.elapsedTime += frameDt * 1000;

      // Calculate current candle index from Z position
      const currentCandleIndex = Math.min(
        Math.floor(this.physicsState.position.z / DEFAULT_TERRAIN_CONFIG.segmentLength),
        this.candles.length - 1
      );
      const progress = this.physicsState.position.z / this.terrainData.endZ;

      // Update atmosphere
      if (currentCandleIndex >= 0 && currentCandleIndex < this.candles.length) {
        const atmosphere = calculateAtmosphere(this.candles, currentCandleIndex);
        applyAtmosphere(this.scene, this.ambientLight, this.directionalLight, atmosphere);
      }

      // Update HUD
      this.hud.update(
        this.physicsState.speed,
        this.elapsedTime,
        progress,
        Math.max(0, currentCandleIndex),
        this.candles,
        this.asset,
        frameDt
      );

      // Animate floating particles
      this.particleTime += frameDt;
      if (this.floatingParticles) {
        this.floatingParticles.rotation.y = this.particleTime * 0.02;
      }

      // Check if run is complete
      if (this.physicsState.position.z >= this.terrainData.endZ) {
        this.endRun();
      }

      // Handle pointer lock loss (pause)
      if (!this.playerController.pointerIsLocked) {
        document.getElementById('click-to-start')!.classList.remove('hidden');
        document.getElementById('click-to-start')!.textContent = '[ CLICK TO RESUME ]';
        this.gameState = GameState.WaitingToStart;
      }
    }

    // Render
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * End the current run and show results.
   */
  private endRun(): void {
    this.gameState = GameState.Ended;
    this.playerController.releasePointerLock();
    this.hud.hide();

    const avgSpeed = this.physicsState.speedSampleCount > 0
      ? this.physicsState.totalSpeedAccumulator / this.physicsState.speedSampleCount
      : 0;

    const startPrice = this.rawCandles[0]?.open ?? 0;
    const endPrice = this.rawCandles[this.rawCandles.length - 1]?.close ?? 0;
    const priceChange = startPrice > 0 ? (endPrice - startPrice) / startPrice : 0;

    const stats: RunStats = {
      asset: this.asset,
      timeframe: this.timeframe,
      candleCount: this.candles.length,
      elapsedTime: this.elapsedTime,
      maxSpeed: this.physicsState.maxSpeedReached,
      avgSpeed,
      totalLiquidationValue: estimateLiquidations(this.rawCandles),
      startPrice,
      endPrice,
      priceChange,
    };

    showEndScreen(stats);
  }

  /**
   * Utility: async delay for UI updates.
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Cleanup.
   */
  dispose(): void {
    cancelAnimationFrame(this.animationFrameId);
    this.renderer.dispose();
    this.playerController.dispose();
  }
}
