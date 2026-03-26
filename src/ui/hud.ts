import type { NormalizedCandle, MonologueLine, RunStats } from '../types';
import { formatTime, formatPrice, formatUSD } from '../utils/math';

/** The Liquidator's monologue lines */
const MONOLOGUE_LINES: MonologueLine[] = [
  { text: '"Inefficiency detected. Correcting."', triggerProgress: 0.05, bearishOnly: true },
  { text: '"The market doesn\'t care. Neither do I."', triggerProgress: 0.15, bearishOnly: true },
  { text: '"Someone\'s leverage is my velocity."', triggerProgress: 0.25, bearishOnly: true },
  { text: '"Every red candle is a liquidation event. Every liquidation is speed."', triggerProgress: 0.35, bearishOnly: true },
  { text: '"I am the immune system of this market."', triggerProgress: 0.45, bearishOnly: false },
  { text: '"Without me, the system collapses entirely."', triggerProgress: 0.55, bearishOnly: false },
  { text: '"Margin call. Insufficient collateral. Position closed."', triggerProgress: 0.65, bearishOnly: true },
  { text: '"I don\'t create the destruction. I optimize it."', triggerProgress: 0.75, bearishOnly: true },
  { text: '"The protocol is indifferent. I am the protocol."', triggerProgress: 0.85, bearishOnly: false },
  { text: '"Run complete. Processing results..."', triggerProgress: 0.95, bearishOnly: false },
];

/** Generate random liquidation messages */
function generateLiquidationMessage(): string {
  const amounts = [
    '$12,847', '$247,000', '$1,423,000', '$89,231', '$34,500',
    '$567,800', '$2,100,000', '$45,678', '$891,234', '$156,789',
    '$23,456', '$678,901', '$3,456,789', '$78,123', '$234,567',
  ];
  const types = [
    'Position liquidated:',
    'Margin call:',
    'Forced closure:',
    'Cascade liquidation:',
    'Stop loss triggered:',
  ];
  const amount = amounts[Math.floor(Math.random() * amounts.length)];
  const type = types[Math.floor(Math.random() * types.length)];
  return `${type} ${amount}`;
}

/**
 * HUD manager: updates all in-game UI elements.
 */
export class HUD {
  private readonly hudElement: HTMLElement;
  private speedElement: HTMLElement | null = null;
  private priceElement: HTMLElement | null = null;
  private timerElement: HTMLElement | null = null;
  private progressBar: HTMLElement | null = null;
  private liquidationElement: HTMLElement | null = null;
  private monologueElement: HTMLElement | null = null;
  private crosshairElement: HTMLElement | null = null;

  private liquidationTimer = 0;
  private liquidationInterval = 3000; // ms between liquidation messages
  private monologueShown = new Set<number>();

  constructor() {
    this.hudElement = document.getElementById('hud')!;
  }

  /**
   * Initialize HUD elements.
   */
  init(): void {
    this.hudElement.innerHTML = `
      <div class="hud-crosshair"></div>
      <div class="hud-timer">
        <div class="label">ELAPSED</div>
        <div class="timer-value">00:00.00</div>
      </div>
      <div class="hud-speed">
        <span class="speed-value">0</span>
        <span class="unit">u/s</span>
      </div>
      <div class="hud-price">
        <div class="asset-name"></div>
        <div class="price-value">$0.00</div>
      </div>
      <div class="hud-progress">
        <div class="hud-progress-bar" style="width: 0%"></div>
      </div>
      <div class="hud-liquidation" style="opacity: 0"></div>
      <div class="hud-monologue" style="opacity: 0"></div>
    `;

    this.speedElement = this.hudElement.querySelector('.speed-value');
    this.priceElement = this.hudElement.querySelector('.hud-price');
    this.timerElement = this.hudElement.querySelector('.timer-value');
    this.progressBar = this.hudElement.querySelector('.hud-progress-bar');
    this.liquidationElement = this.hudElement.querySelector('.hud-liquidation');
    this.monologueElement = this.hudElement.querySelector('.hud-monologue');
    this.crosshairElement = this.hudElement.querySelector('.hud-crosshair');
  }

  /**
   * Update all HUD elements.
   */
  update(
    speed: number,
    elapsedTime: number,
    progress: number,
    currentCandleIndex: number,
    candles: NormalizedCandle[],
    asset: string,
    deltaTime: number
  ): void {
    if (!this.speedElement) return;

    // Speed
    this.speedElement.textContent = Math.floor(speed).toString();

    // Timer
    if (this.timerElement) {
      this.timerElement.textContent = formatTime(elapsedTime);
    }

    // Progress bar
    if (this.progressBar) {
      this.progressBar.style.width = `${Math.min(100, progress * 100)}%`;
    }

    // Price display
    if (this.priceElement && currentCandleIndex < candles.length) {
      const candle = candles[currentCandleIndex];
      const priceClass = candle.isBullish ? 'bullish' : 'bearish';
      this.priceElement.innerHTML = `
        <div class="asset-name">${asset}</div>
        <div class="price-value ${priceClass}">${formatPrice(candle.close)}</div>
      `;
    }

    // Liquidation messages (show during bearish sections)
    this.liquidationTimer += deltaTime * 1000;
    if (this.liquidationTimer >= this.liquidationInterval && this.liquidationElement) {
      this.liquidationTimer = 0;

      if (currentCandleIndex < candles.length && !candles[currentCandleIndex].isBullish) {
        const msg = generateLiquidationMessage();
        this.liquidationElement.textContent = msg;
        this.liquidationElement.style.opacity = '1';
        
        // Randomize position slightly
        const offsetX = (Math.random() - 0.5) * 40;
        const offsetY = (Math.random() - 0.5) * 20;
        this.liquidationElement.style.transform = `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;

        // Fade out
        setTimeout(() => {
          if (this.liquidationElement) {
            this.liquidationElement.style.opacity = '0';
          }
        }, 2000);
      }
    }

    // Monologue lines (triggered by progress)
    if (this.monologueElement) {
      for (const line of MONOLOGUE_LINES) {
        if (progress >= line.triggerProgress && !this.monologueShown.has(MONOLOGUE_LINES.indexOf(line))) {
          if (!line.bearishOnly || (currentCandleIndex < candles.length && !candles[currentCandleIndex].isBullish)) {
            this.monologueShown.add(MONOLOGUE_LINES.indexOf(line));
            this.monologueElement.textContent = line.text;
            this.monologueElement.style.opacity = '1';

            setTimeout(() => {
              if (this.monologueElement) {
                this.monologueElement.style.opacity = '0';
              }
            }, 4000);
            break;
          }
        }
      }
    }
  }

  /**
   * Show/hide crosshair.
   */
  showCrosshair(visible: boolean): void {
    if (this.crosshairElement) {
      this.crosshairElement.style.display = visible ? 'block' : 'none';
    }
  }

  /**
   * Hide the HUD.
   */
  hide(): void {
    this.hudElement.innerHTML = '';
  }

  /**
   * Reset HUD state for a new run.
   */
  reset(): void {
    this.liquidationTimer = 0;
    this.monologueShown.clear();
  }
}

/**
 * Show the end-of-run screen with stats and liquidation total.
 */
export function showEndScreen(stats: RunStats): void {
  const endScreen = document.getElementById('end-screen')!;
  endScreen.classList.remove('hidden');

  const priceChangeSign = stats.priceChange >= 0 ? '+' : '';
  const priceChangeColor = stats.priceChange >= 0 ? '#0f0' : '#f00';

  endScreen.innerHTML = `
    <h2>RUN COMPLETE</h2>
    <div class="end-stat">Time: <span class="value">${formatTime(stats.elapsedTime)}</span></div>
    <div class="end-stat">Max Speed: <span class="value">${Math.floor(stats.maxSpeed)} u/s</span></div>
    <div class="end-stat">Avg Speed: <span class="value">${Math.floor(stats.avgSpeed)} u/s</span></div>
    <div class="end-stat">Asset: <span class="value">${stats.asset}</span></div>
    <div class="end-stat">
      Price: <span class="value">${formatPrice(stats.startPrice)}</span>
      → <span class="value" style="color: ${priceChangeColor}">${formatPrice(stats.endPrice)} (${priceChangeSign}${(stats.priceChange * 100).toFixed(2)}%)</span>
    </div>
    <div class="end-stat">Candles Surfed: <span class="value">${stats.candleCount}</span></div>
    <div class="end-liquidation-total">
      Total estimated liquidation value during this period:
      <span class="amount">${formatUSD(stats.totalLiquidationValue)}</span>
    </div>
    <button id="restart-btn">SURF AGAIN</button>
  `;

  document.getElementById('restart-btn')!.addEventListener('click', () => {
    endScreen.classList.add('hidden');
    // Reload the page to restart
    window.location.reload();
  });
}
