# Testing Blockwave Hyper Surf

## Quick Start
```bash
npm install
npm run dev
# Opens on http://localhost:5173 (or next available port)
```

## Build & Typecheck
```bash
npm run typecheck  # TypeScript compilation check
npm run build      # Vite production build
```

## Manual Testing Flow
1. Open the dev server URL in browser
2. Select asset (e.g. BTC/USDT), timeframe (1h), and candle count (100 for quick test)
3. Click **INITIALIZE** - watch loading text progress through:
   - "Fetching X candles for SYMBOL..."
   - "Generating terrain from market data..."
   - "Building X blocks..."
4. When "[ CLICK TO SURF ]" appears, click to start
5. Surf with A/D keys + mouse look, Space to jump
6. Verify: green/red terrain blocks, HUD (speed, timer, price, progress bar), atmosphere changes
7. Reach end of terrain to see end-of-run stats screen

## API Data Sources
The game tries multiple endpoints in order:
1. **Binance US** (`api.binance.us`) - works in most regions
2. **Binance Global** (`api.binance.com`) - may be geo-restricted
3. **Synthetic data** - deterministic fallback if all APIs fail

Binance global API might be restricted from certain server environments. If you see "Failed to fetch" errors, the fallback chain should handle it. Check browser console for `[MarketData]` logs to see which source was used.

## Known Automated Testing Limitations
- **Pointer lock**: The game uses `requestPointerLock()` for mouse control. Automated screenshot/screen recording tools break pointer lock every time they capture, causing the game to pause with "CLICK TO RESUME". This makes sustained gameplay testing impossible with automated tools.
- **Workaround**: Verify game state during paused state (terrain rendering, HUD values, etc.). For gameplay feel testing, manual human testing is required.
- **Browser console**: The `browser_console` tool may report "Chrome is not in the foreground" when the game has focus. Use DevTools (Ctrl+Shift+J) manually or verify via visual screenshots instead.

## What to Verify
- [ ] Menu renders with all dropdowns and INITIALIZE button
- [ ] Data fetch succeeds (check console for `[MarketData] Fetched X candles from...`)
- [ ] Terrain generates with green (bullish) and red (bearish) blocks
- [ ] HUD shows: speed (u/s), timer, price ($), progress bar
- [ ] Pause/resume works (Escape → "CLICK TO RESUME" → click to resume)
- [ ] End-of-run screen shows stats when reaching terrain end
- [ ] No JS errors in console during gameplay

## Tech Stack
- Vite + Three.js + TypeScript
- No backend - pure frontend, fetches from public Binance API
- Physics: Custom 128Hz fixed-timestep (no external physics engine)

## Devin Secrets Needed
None - uses public Binance API endpoints that require no authentication.
