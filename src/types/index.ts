/** Raw candle data from Binance API */
export interface CandleData {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  numberOfTrades: number;
}

/** Normalized candle for terrain generation */
export interface NormalizedCandle {
  index: number;
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  numberOfTrades: number;
  /** Normalized height values (0-1 range) */
  normalizedOpen: number;
  normalizedHigh: number;
  normalizedLow: number;
  normalizedClose: number;
  /** Normalized volume (0-1 range) */
  normalizedVolume: number;
  /** Is this a bullish candle? */
  isBullish: boolean;
}

/** Player state machine states */
export enum PlayerState {
  OnGround = 'OnGround',
  InAir = 'InAir',
  OnRamp = 'OnRamp',
}

/** Game state */
export enum GameState {
  Menu = 'Menu',
  Loading = 'Loading',
  WaitingToStart = 'WaitingToStart',
  Playing = 'Playing',
  Paused = 'Paused',
  Ended = 'Ended',
}

/** Surf physics configuration */
export interface SurfPhysicsConfig {
  gravity: number;
  airAcceleration: number;
  airSpeedCap: number;
  groundAcceleration: number;
  groundSpeedLimit: number;
  groundFriction: number;
  jumpImpulse: number;
  maxVelocity: number;
  /** Minimum ramp angle in radians (surfaces steeper than this are surfable) */
  minRampAngle: number;
}

/** Terrain generation configuration */
export interface TerrainConfig {
  /** Units along Z-axis per candle */
  segmentLength: number;
  /** Max terrain height in world units */
  maxHeight: number;
  /** Min terrain width */
  minWidth: number;
  /** Max terrain width */
  maxWidth: number;
  /** Size of each voxel block */
  blockSize: number;
  /** Ramp angle for surfable surfaces (degrees) */
  rampAngle: number;
}

/** Atmospheric state driven by market data */
export interface AtmosphereState {
  /** 0 = full bear/crash, 1 = full bull */
  marketMood: number;
  /** Fog density (higher = more fog) */
  fogDensity: number;
  /** Color saturation (0-1) */
  saturation: number;
  /** Ambient light intensity */
  ambientIntensity: number;
}

/** Run statistics for end screen */
export interface RunStats {
  asset: string;
  timeframe: string;
  candleCount: number;
  elapsedTime: number;
  maxSpeed: number;
  avgSpeed: number;
  /** Simulated total liquidation value for the period */
  totalLiquidationValue: number;
  startPrice: number;
  endPrice: number;
  priceChange: number;
}

/** Liquidation message for narrative */
export interface LiquidationMessage {
  text: string;
  timestamp: number;
  fadeStart: number;
}

/** Monologue line for The Liquidator */
export interface MonologueLine {
  text: string;
  /** Trigger condition: percentage through the run */
  triggerProgress: number;
  /** Only show during bearish sections? */
  bearishOnly: boolean;
}
