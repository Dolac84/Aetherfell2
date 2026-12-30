// The game's own mouse pointer: a chunky pixel-art arrow drawn at start from the HUD colours, used over the whole page.
import type { HudTheme } from '../../types';

/** Pixel rows of the arrow: X outline, + bright edge, o metal, - shadow. Each pixel is drawn 2x2. */
const ARROW: readonly string[] = [
  'X...........',
  'XX..........',
  'X+X.........',
  'X+oX........',
  'X+ooX.......',
  'X+oooX......',
  'X+ooooX.....',
  'X+oooooX....',
  'X+ooooooX...',
  'X+oooooo-X..',
  'X+ooo-XXXXX.',
  'X+o-Xo-X....',
  'X+-XXo-X....',
  'XX..Xo--X...',
  'X....Xo-X...',
  '.....XXXX...',
];

function arrowUrl(metal: string, edge: string, shadow: string): string {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (!g) return '';
  const col: Record<string, string> = { X: '#000', '+': edge, o: metal, '-': shadow };
  ARROW.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const f = col[ch];
      if (!f) return;
      g.fillStyle = f;
      g.fillRect(x * 2, y * 2, 2, 2);
    }),
  );
  return c.toDataURL();
}

/**
 * CSS that swaps the system pointer for the game's: brass normally, bright gold over anything you
 * can click or pick up (buttons, items, loose things in the world when `.grabbable`).
 */
export function cursorCss(t: HudTheme): string {
  const plain = `url(${arrowUrl(t.brass, t.gold, t.ink)}) 0 0, default`;
  const lit = `url(${arrowUrl(t.gold, '#fff8dc', t.brass)}) 0 0, pointer`;
  return `
html, body, canvas, #ui * { cursor: ${plain} !important; }
#ui button, #ui select, #ui label, #ui input, #ui summary, #ui .bag-item, #ui .doll-slot.full, #ui .bag-title, #ui .doll-title, canvas.grabbable { cursor: ${lit} !important; }
/* The hand in the view does the pointing. */
canvas.in-hand, #ui .held-bag, #ui .held-bag * { cursor: none !important; }
#ui input[type=text], #ui input[type=search], #ui textarea { cursor: text !important; }
#ui .at-corner, #ui .at-corner * { cursor: nwse-resize !important; }
`;
}
