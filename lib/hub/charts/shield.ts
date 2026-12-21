// The dark ellipse a page's art keeps behind its words: the burns page's fire (fireShader.ts uSh) and the gamma page's
// core (gammaShader.ts uSh). On its own, so neither page loads the other's shader.

/** A box in CSS px (a DOMRect has these). */
export type FireBox = { left: number; top: number; width: number; height: number };

/**
 * The shield ellipse (uSh) for the fire canvas's box and the text block's box (both in the same CSS px space): its
 * centre in the canvas's 0 to 1 space (y up, so above the canvas is over 1), and its radii, half the text's size plus
 * 30 px, at least 0.12 and 0.1 of the canvas.
 */
export function fireShield(fire: FireBox, text: FireBox): [number, number, number, number] {
  if (!(fire.width > 0) || !(fire.height > 0) || !(text.width > 0) || !(text.height > 0)) return [0.5, 1.2, 0.35, 0.3];
  const cx = text.left + text.width / 2;
  const cy = text.top + text.height / 2;
  return [
    (cx - fire.left) / fire.width,
    1 - (cy - fire.top) / fire.height,
    Math.max(0.12, (text.width / 2 + 30) / fire.width),
    Math.max(0.1, (text.height / 2 + 30) / fire.height),
  ];
}
