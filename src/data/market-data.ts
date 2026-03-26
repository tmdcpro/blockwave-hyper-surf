import type { CandleData, NormalizedCandle } from '../types';

const BINANCE_API = 'https://api.binance.com/api/v3/klines';

/**
 * Fetch OHLCV candle data from Binance public API (no API key needed).
 */
export async function fetchCandles(
  symbol: string,
  interval: string,
  limit: number
): Promise<CandleData[]> {
  const url = `${BINANCE_API}?symbol=${symbol}&interval=${interval}&limit=${limit}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Binance API error: ${response.status} ${response.statusText}`);
  }

  const raw: unknown[][] = await response.json();

  return raw.map((k) => ({
    openTime: k[0] as number,
    open: parseFloat(k[1] as string),
    high: parseFloat(k[2] as string),
    low: parseFloat(k[3] as string),
    close: parseFloat(k[4] as string),
    volume: parseFloat(k[5] as string),
    closeTime: k[6] as number,
    numberOfTrades: k[8] as number,
  }));
}

/**
 * Normalize candle data for terrain generation.
 * Maps all prices to 0-1 range based on the dataset's min/max.
 */
export function normalizeCandles(candles: CandleData[]): NormalizedCandle[] {
  if (candles.length === 0) return [];

  // Find global price range across all candles
  let priceMin = Infinity;
  let priceMax = -Infinity;
  let volumeMax = 0;

  for (const c of candles) {
    priceMin = Math.min(priceMin, c.low);
    priceMax = Math.max(priceMax, c.high);
    volumeMax = Math.max(volumeMax, c.volume);
  }

  const priceRange = priceMax - priceMin || 1;

  return candles.map((c, i) => ({
    index: i,
    openTime: c.openTime,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume,
    numberOfTrades: c.numberOfTrades,
    normalizedOpen: (c.open - priceMin) / priceRange,
    normalizedHigh: (c.high - priceMin) / priceRange,
    normalizedLow: (c.low - priceMin) / priceRange,
    normalizedClose: (c.close - priceMin) / priceRange,
    normalizedVolume: volumeMax > 0 ? c.volume / volumeMax : 0,
    isBullish: c.close >= c.open,
  }));
}

/**
 * Estimate total liquidation value for a set of candles.
 * This is a rough simulation based on volume and price movement.
 */
export function estimateLiquidations(candles: CandleData[]): number {
  let total = 0;
  for (const c of candles) {
    // Large price drops with high volume imply more liquidations
    const priceDropPct = Math.max(0, (c.open - c.close) / c.open);
    const liquidationEstimate = c.volume * c.close * priceDropPct * 0.1; // ~10% of volume on drops
    total += liquidationEstimate;
  }
  return total;
}
