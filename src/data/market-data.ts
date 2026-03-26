import type { CandleData, NormalizedCandle } from '../types';

/** API endpoints to try in order (Binance US, then Binance global) */
const BINANCE_ENDPOINTS = [
  'https://api.binance.us/api/v3/klines',
  'https://api.binance.com/api/v3/klines',
];

/**
 * Try fetching from a single Binance-compatible endpoint.
 */
async function fetchFromBinance(
  baseUrl: string,
  symbol: string,
  interval: string,
  limit: number
): Promise<CandleData[]> {
  const url = `${baseUrl}?symbol=${symbol}&interval=${interval}&limit=${limit}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    // Check for geo-restriction error
    if (data && typeof data === 'object' && 'code' in data && 'msg' in data) {
      throw new Error(String(data.msg));
    }
    const raw = data as unknown[][];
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
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Generate synthetic candle data that mimics a realistic crypto price series.
 * Used as fallback when all API endpoints are unavailable.
 */
function generateSyntheticCandles(symbol: string, interval: string, limit: number): CandleData[] {
  // Base prices for different symbols
  const basePrices: Record<string, number> = {
    BTCUSDT: 70000, ETHUSDT: 3500, SOLUSDT: 150, DOGEUSDT: 0.15,
    ADAUSDT: 0.45, XRPUSDT: 0.55, AVAXUSDT: 35, DOTUSDT: 7,
    LINKUSDT: 15, MATICUSDT: 0.70,
  };
  const basePrice = basePrices[symbol] ?? 100;

  // Interval to milliseconds
  const intervalMs: Record<string, number> = {
    '1m': 60000, '5m': 300000, '15m': 900000,
    '1h': 3600000, '4h': 14400000, '1d': 86400000,
  };
  const ms = intervalMs[interval] ?? 3600000;

  const candles: CandleData[] = [];
  let price = basePrice;
  const now = Date.now();
  const startTime = now - limit * ms;

  // Use a seeded random based on symbol for deterministic results
  let seed = 0;
  for (let i = 0; i < symbol.length; i++) seed += symbol.charCodeAt(i);
  const random = () => {
    seed = (seed * 16807 + 0) % 2147483647;
    return seed / 2147483647;
  };

  for (let i = 0; i < limit; i++) {
    const volatility = 0.02 + random() * 0.03; // 2-5% per candle
    const trend = random() > 0.5 ? 1 : -1;
    const change = price * volatility * trend;

    const open = price;
    const close = price + change;
    const high = Math.max(open, close) * (1 + random() * 0.01);
    const low = Math.min(open, close) * (1 - random() * 0.01);
    const volume = (random() * 1000 + 100) * (basePrice / 100);

    candles.push({
      openTime: startTime + i * ms,
      open,
      high,
      low,
      close,
      volume,
      closeTime: startTime + (i + 1) * ms - 1,
      numberOfTrades: Math.floor(random() * 5000 + 500),
    });

    price = close;
    // Mean reversion: pull price back toward base
    price += (basePrice - price) * 0.02;
  }

  return candles;
}

/**
 * Fetch OHLCV candle data. Tries multiple Binance endpoints,
 * falls back to synthetic data generation if all fail.
 */
export async function fetchCandles(
  symbol: string,
  interval: string,
  limit: number
): Promise<CandleData[]> {
  const errors: string[] = [];

  // Try each Binance endpoint
  for (const endpoint of BINANCE_ENDPOINTS) {
    try {
      const candles = await fetchFromBinance(endpoint, symbol, interval, limit);
      if (candles.length > 0) {
        console.log(`[MarketData] Fetched ${candles.length} candles from ${endpoint}`);
        return candles;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${endpoint}: ${msg}`);
      console.warn(`[MarketData] ${endpoint} failed: ${msg}`);
    }
  }

  // All endpoints failed - use synthetic data
  console.warn(
    `[MarketData] All API endpoints failed (${errors.join('; ')}). Using synthetic data.`
  );
  return generateSyntheticCandles(symbol, interval, limit);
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
