import { Game } from './core/game';

// Initialize and start the game
const game = new Game();
game.init();

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
  game.dispose();
});
