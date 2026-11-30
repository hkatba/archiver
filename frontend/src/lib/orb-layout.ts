/*
  Geometry and timing for the overview's preview orb. Pure functions, no DOM: the card grid's CSS and
  the WebGL tiles are both laid out from these numbers, so a tile lands exactly on its card.

  Units are CSS pixels. Thumbnails are 640×400 (16:10) and so is every card picture, so nothing is
  cropped and a tile and its card show the same pixels.
*/

/** Card picture height ÷ width (the thumbnail's own 16:10). */
export const ASPECT = 0.625;
/** A landing tile grows by exactly this much, orb to card, at every screen size. */
export const GROW = 2.25;
/** The card frame's corner radius (`--radius-lg`). Tiles carry it scaled. */
export const RADIUS = 7;
/** Most tiles in the orb, and most cards (the first `MAX_CARDS` links become cards). */
export const MAX_TILES = 96;
export const MAX_CARDS = 12;

/** Scroll progress (0–1 across the pinned section) at which each beat starts and ends. */
export const PHASE = {
  scatter: [0.05, 0.4],
  land: [0.4, 0.8],
  /** Card pictures fade in over their tiles; the tiles drop out once the pictures are opaque. */
  handoff: [0.8, 0.86],
  /** Card names and domains rise in; then the cards take clicks. */
  text: [0.84, 0.92],
} as const;

export interface Grid {
  cols: number;
  rows: number;
  /** Number of cards: cols × rows. */
  count: number;
  gap: number;
  cardW: number;
  imageH: number;
  /** Fixed height of the name + domain block under the picture. */
  textH: number;
  cardH: number;
  /** Two columns: tighter type under the picture. */
  compact: boolean;
}

/**
 * The card grid for a content width and the height left for it on one screen.
 * 4 columns from 900px of content, 3 from 600px, else 2; gaps 32/24/16. As many rows as fit
 * (at most 3, or 4 on two columns), so every card is on screen when the tiles land.
 */
export function gridFor(content: number, avail: number): Grid {
  const cols = content >= 900 ? 4 : content >= 600 ? 3 : 2;
  const gap = content >= 900 ? 32 : content >= 600 ? 24 : 16;
  const compact = cols === 2;
  const cardW = (content - (cols - 1) * gap) / cols;
  const imageH = cardW * ASPECT;
  const textH = compact ? 46 : 54;
  const cardH = imageH + textH;
  const maxRows = compact ? 4 : 3;
  const rows = Math.max(2, Math.min(maxRows, Math.floor((avail + gap) / (cardH + gap))));
  return { cols, rows, count: cols * rows, gap, cardW, imageH, textH, cardH, compact };
}

/** Picture rect of card `i`, relative to the grid's top-left corner. */
export function slotFor(i: number, g: Grid) {
  const c = i % g.cols, r = Math.floor(i / g.cols);
  return { x: c * (g.cardW + g.gap), y: r * (g.cardH + g.gap), w: g.cardW, h: g.imageH, col: c, row: r };
}

/** Orb diameter from the box it sits in (the cairn's old column, or the space under the hero on phones). */
export function orbDiameter(box: { w: number; h: number }, stageH: number, wide: boolean) {
  return Math.max(120, Math.min(box.w * (wide ? 1 : 0.82), box.h * 0.86, stageH * 0.62));
}

/** Tiles needed to cover the orb's front face about 1.7× over (they overlap, like the reference). */
export function tileCount(diameter: number, tileW: number) {
  const r = diameter / 2;
  const n = Math.round((2 * 1.7 * Math.PI * r * r) / (ASPECT * tileW * tileW));
  return Math.max(40, Math.min(MAX_TILES, n));
}

/** Evenly spread unit vectors on a sphere (golden-angle spiral). */
export function fibonacciSphere(n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * golden;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}

/** Small, fast, seedable PRNG (mulberry32): the same link always scatters to the same place. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a string hash. */
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Progress of `v` through [a, b], clamped. */
export const span = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
