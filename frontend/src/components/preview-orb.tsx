"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type * as T from "three";
import { mineral } from "@/lib/format";
import {
  ASPECT, GROW, MAX_CARDS, MAX_TILES, PHASE, RADIUS,
  clamp01, easeInOut, easeOut, fibonacciSphere, hash, rng, smooth, span,
} from "@/lib/orb-layout";
import { cn } from "@/lib/utils";

export interface OrbLink {
  id: string;
  name: string | null;
  domain: string;
  category: string | null;
  thumbnail: string | null;
  favicon: string | null;
}
/** A card picture's rect in stage pixels, with its place in the grid. */
export interface OrbSlot { x: number; y: number; w: number; h: number; row: number; col: number }
export interface OrbLayout {
  stageW: number;
  stageH: number;
  /** Orb centre and diameter, stage pixels. */
  orb: { x: number; y: number; d: number };
  cardW: number;
  /** One per card, in link order: the first links land here. Empty when there is nothing to land in. */
  slots: OrbSlot[];
  tiles: number;
}
export interface OrbApi {
  /** Scroll progress through the pinned section, 0–1. */
  setProgress(p: number): void;
  setLayout(l: OrbLayout): void;
}

// The intro (tiles stream in from depth and gather) plays once per page load, not on every revisit
let introPlayed = false;

const FOV = 35;
const SPIN = 0.16; // radians a second while gathered
const INTRO = 2.6; // seconds
const LABELS = 10;
// Every tile at 256×160 (8 × 12 cells in 2048²); the card links again at 512×320 (4 × 3 in 2048×1024),
// so a tile is still sharp at full card size when it hands over to the real picture
const ATLAS_A = { w: 2048, h: 2048, cw: 256, ch: 160, cols: 8 };
const ATLAS_B = { w: 2048, h: 1024, cw: 512, ch: 320, cols: 4 };
/** Fallback icon size as a share of the picture width (matches the card's fallback). */
export const ICON_SHARE = 0.14;

type Rgb = [number, number, number];

const BOX_SDF = /* glsl */ `
float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}`;

const TILE_VERT = /* glsl */ `
attribute vec4 aUv;
attribute float aAtlas;
attribute float aAlpha;
attribute float aFog;
varying vec2 vUv;
varying vec2 vTex;
varying float vAtlas;
varying float vAlpha;
varying float vFog;
void main() {
  vUv = uv;
  vTex = aUv.xy + uv * aUv.zw;
  vAtlas = aAtlas;
  vAlpha = aAlpha;
  vFog = aFog;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

// Colours stay in sRGB end to end (no decode, no tone mapping), so a tile shows the same pixels as
// the <img> that replaces it. Corners are the card frame's radius scaled with the tile; the inner
// 1px ring stands in for the frame's hairline.
const TILE_FRAG = /* glsl */ `
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uRadius;
uniform vec3 uInk;
uniform vec3 uBg;
varying vec2 vUv;
varying vec2 vTex;
varying float vAtlas;
varying float vAlpha;
varying float vFog;
${BOX_SDF}
void main() {
  vec2 p = (vUv - 0.5) * vec2(1.0, ${ASPECT.toFixed(4)});
  float d = box(p, vec2(0.5, ${(ASPECT / 2).toFixed(4)}), uRadius);
  float aa = max(fwidth(d), 1e-5);
  vec3 col = mix(texture2D(uA, vTex).rgb, texture2D(uB, vTex).rgb, vAtlas);
  float mask = clamp(0.5 - d / aa, 0.0, 1.0);
  float ring = clamp(1.0 + d / aa, 0.0, 1.0);
  col = mix(col, uInk, ring * 0.09);
  col = mix(col, uBg, vFog);
  float a = mask * vAlpha;
  if (a < 0.002) discard;
  gl_FragColor = vec4(col, a);
}`;

const SHADOW_VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const SHADOW_FRAG = /* glsl */ `
uniform vec3 uShadow;
varying vec2 vUv;
varying float vAlpha;
${BOX_SDF}
void main() {
  vec2 p = (vUv - 0.5) * vec2(1.0, ${ASPECT.toFixed(4)});
  float d = box(p, vec2(0.5, ${(ASPECT / 2).toFixed(4)}) * 0.8, 0.05);
  float a = (1.0 - smoothstep(-0.03, 0.09, d)) * vAlpha;
  if (a < 0.002) discard;
  gl_FragColor = vec4(uShadow, a);
}`;

const GLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// A soft sphere of light: a bright core, a halo that slowly swirls between two tones, a long falloff
const GLOW_FRAG = /* glsl */ `
uniform vec3 c0;
uniform vec3 c1;
uniform vec3 c2;
uniform float uAlpha;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float swirl = 0.5 + 0.5 * sin(a * 2.0 + r * 4.5 - uTime * 0.35);
  vec3 halo = mix(c1, c2, swirl);
  vec3 col = mix(c0, halo, smoothstep(0.08, 0.6, r));
  float fall = 1.0 - smoothstep(0.2, 1.0, r);
  float alpha = fall * fall * uAlpha;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(col, alpha);
}`;

/** A CSS colour (`var(--card)`, a hex, ...) as sRGB 0–1, resolved in the current theme. */
function cssRgb(value: string): Rgb {
  const probe = document.createElement("span");
  probe.style.color = value;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const m = getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
  probe.remove();
  return [m[0] / 255, m[1] / 255, m[2] / 255];
}
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: Rgb) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`;

function loadImage(src: string, timeout = 8000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), timeout);
    img.decoding = "async";
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Same crop as the card's `object-cover object-left-top` (a no-op for 16:10 thumbnails). */
function drawCover(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  g.drawImage(img, 0, 0, w / s, h / s, x, y, w, h);
}

/** No thumbnail: the card's fallback, a category tint with the favicon (or its letter) in the middle. */
function drawFallback(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  link: OrbLink, card: Rgb, icon: HTMLImageElement | null, serif: string) {
  const tone = cssRgb(mineral(link.category));
  g.fillStyle = css(mixRgb(card, tone, 0.16));
  g.fillRect(x, y, w, h);
  const s = Math.round(w * ICON_SHARE), cx = x + w / 2, cy = y + h / 2;
  g.save();
  g.beginPath();
  g.roundRect(cx - s / 2, cy - s / 2, s, s, s * 0.09);
  g.clip();
  if (icon) {
    g.drawImage(icon, cx - s / 2, cy - s / 2, s, s);
  } else {
    g.fillStyle = css(tone);
    g.fillRect(cx - s / 2, cy - s / 2, s, s);
    g.fillStyle = "#fff";
    g.font = `${Math.round(s * 0.68)}px ${serif}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText((link.name || link.domain || "?").replace(/^www\./, "").charAt(0).toUpperCase(), cx, cy + s * 0.04);
  }
  g.restore();
}

/** Paints every link into the two atlases and samples each thumbnail's average colour for the glow. */
async function paintAtlases(links: OrbLink[], card: Rgb, serif: string) {
  const a = canvas(ATLAS_A.w, ATLAS_A.h), b = canvas(ATLAS_B.w, ATLAS_B.h);
  const ga = a.getContext("2d")!, gb = b.getContext("2d")!;
  for (const g of [ga, gb]) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; }
  const probe = canvas(4, 4).getContext("2d", { willReadFrequently: true })!;
  const tones: Rgb[] = [];
  await Promise.all(links.slice(0, MAX_TILES).map(async (l, i) => {
    const img = l.thumbnail ? await loadImage(l.thumbnail) : null;
    const icon = !img && l.favicon ? await loadImage(l.favicon) : null;
    const paint = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) =>
      img ? drawCover(g, img, x, y, w, h) : drawFallback(g, x, y, w, h, l, card, icon, serif);
    paint(ga, (i % ATLAS_A.cols) * ATLAS_A.cw, Math.floor(i / ATLAS_A.cols) * ATLAS_A.ch, ATLAS_A.cw, ATLAS_A.ch);
    if (i < MAX_CARDS) paint(gb, (i % ATLAS_B.cols) * ATLAS_B.cw, Math.floor(i / ATLAS_B.cols) * ATLAS_B.ch, ATLAS_B.cw, ATLAS_B.ch);
    if (img) {
      probe.clearRect(0, 0, 4, 4);
      probe.drawImage(img, 0, 0, 4, 4);
      const px = probe.getImageData(0, 0, 4, 4).data;
      const t: Rgb = [0, 0, 0];
      for (let k = 0; k < 64; k += 4) { t[0] += px[k]; t[1] += px[k + 1]; t[2] += px[k + 2]; }
      tones.push([t[0] / 4080, t[1] / 4080, t[2] / 4080]);
    }
  }));
  return { a, b, tones };
}

/** The glow takes its colours from the library itself: a bright core and two halo tones. */
function palette(tones: Rgb[], bg: Rgb, dark: boolean, fallback: [Rgb, Rgb, Rgb]): [Rgb, Rgb, Rgb] {
  if (!tones.length) return fallback;
  const sat = (c: Rgb) => Math.max(...c) - Math.min(...c);
  const ranked = [...tones].sort((x, y) => sat(y) - sat(x));
  const sum = tones.reduce<Rgb>((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2]], [0, 0, 0]);
  const mean: Rgb = [sum[0] / tones.length, sum[1] / tones.length, sum[2] / tones.length];
  const s1 = ranked[0], s2 = ranked[Math.min(ranked.length - 1, Math.max(1, Math.floor(ranked.length / 4)))];
  if (dark) return [mixRgb(s1, [1, 1, 1], 0.25), mixRgb(mean, s1, 0.5), s2];
  // On paper the glow is mist: tones lifted towards white (dark screenshots would read as a shadow), then
  // pulled most of the way to the ground colour
  const lift = (c: Rgb, t: number) => mixRgb(c, [1, 1, 1], t);
  return [mixRgb(lift(s1, 0.35), bg, 0.3), mixRgb(lift(mean, 0.5), bg, 0.45), mixRgb(lift(s2, 0.4), bg, 0.5)];
}

interface Item {
  li: number;
  landing: boolean;
  slot: { x: number; y: number } | null;
  dir: [number, number, number];
  m: number;
  field: [number, number, number];
  rot: [number, number, number];
  dS: number; dL: number; dE: number; dI: number;
  toCamera: boolean;
  k: number;
  uv: [number, number, number, number];
  label: HTMLSpanElement | null;
}

function cellUv(atlas: typeof ATLAS_A, i: number): [number, number, number, number] {
  const cx = (i % atlas.cols) * atlas.cw, cy = Math.floor(i / atlas.cols) * atlas.ch;
  // A pixel of inset keeps neighbouring cells out of the filtered edge
  const ix = 1 / atlas.w, iy = 1 / atlas.h;
  return [cx / atlas.w + ix, 1 - (cy + atlas.ch) / atlas.h + iy, atlas.cw / atlas.w - 2 * ix, atlas.ch / atlas.h - 2 * iy];
}

/** A seeded shuffle of 0..n-1: which point on the sphere each tile takes. */
function shuffle(n: number, seed: number) {
  const r = rng(seed), out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/**
 * The overview's orb: the newest links as tiles on a slowly turning sphere. Scroll progress scatters
 * them into a field that drifts upward, then lands the first few exactly on their cards' pictures
 * (the camera maps the card plane 1:1 to CSS pixels) while the rest fly past or sink away.
 * Everything is a function of progress, so scrolling back retraces it. Loads three on demand; calls
 * onFail without WebGL. `still` (reduced motion) holds the gathered orb with no spin, swirl or intro.
 */
export function PreviewOrb({ links, dark, still, apiRef, onFrame, onFail, className }: {
  links: OrbLink[];
  dark: boolean;
  still: boolean;
  apiRef: React.RefObject<OrbApi | null>;
  /** Called every rendered frame with the eased progress, for DOM that has to move in step. */
  onFrame?: (p: number) => void;
  onFail: () => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const labelsHost = useRef<HTMLDivElement>(null);
  const cb = useRef({ onFrame, onFail });
  const input = useRef({ links, dark, still });
  const engine = useRef<{ refresh(): void } | null>(null);
  const signature = `${dark ? "d" : "l"}|${links.map((l) => `${l.id}:${l.thumbnail ?? ""}:${l.favicon ?? ""}`).join(",")}`;

  useEffect(() => { cb.current = { onFrame, onFail }; });
  useEffect(() => {
    input.current = { links, dark, still: input.current.still };
    engine.current?.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- repainted only when what the tiles show changes
  }, [signature]);
  useEffect(() => { input.current.still = still; }, [still]);

  // A layout effect, so `apiRef` is set before the page's own layout effects push the first layout
  useLayoutEffect(() => {
    const el = host.current, labelsEl = labelsHost.current;
    if (!el || !labelsEl) return;
    let disposed = false;
    let cleanup = () => {};
    // Calls from the page land here until three has loaded
    const early: { progress: number; layout: OrbLayout | null } = { progress: 0, layout: null };
    let live: OrbApi | null = null;
    apiRef.current = {
      setProgress: (v) => (live ? live.setProgress(v) : (early.progress = v)),
      setLayout: (l) => (live ? live.setLayout(l) : (early.layout = l)),
    };

    (async () => {
      const THREE = await import("three");
      if (disposed) return;
      let renderer: T.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
      } catch {
        cb.current.onFail();
        return;
      }
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = "block size-full";
      el.appendChild(renderer.domElement);
      const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 20000);
      const plane = new THREE.PlaneGeometry(1, 1);
      const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
      blank.needsUpdate = true;
      const vec3 = () => new THREE.Vector3();

      // Tiles: one instanced draw, back-to-front each frame so fades and overlaps blend correctly
      const tileGeo = plane.clone();
      const aUv = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES * 4), 4);
      const aAtlas = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES), 1);
      const aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES), 1);
      const aFog = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES), 1);
      for (const a of [aUv, aAtlas, aAlpha, aFog]) a.setUsage(THREE.DynamicDrawUsage);
      tileGeo.setAttribute("aUv", aUv);
      tileGeo.setAttribute("aAtlas", aAtlas);
      tileGeo.setAttribute("aAlpha", aAlpha);
      tileGeo.setAttribute("aFog", aFog);
      const tileMat = new THREE.ShaderMaterial({
        uniforms: { uA: { value: blank }, uB: { value: blank }, uRadius: { value: 0.03 }, uInk: { value: vec3() }, uBg: { value: vec3() } },
        vertexShader: TILE_VERT, fragmentShader: TILE_FRAG,
        transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      });
      const tiles = new THREE.InstancedMesh(tileGeo, tileMat, MAX_TILES);
      tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      tiles.count = 0;
      tiles.frustumCulled = false;
      tiles.renderOrder = 2;

      // Soft shadows under the tiles: depth on paper (light theme only); they lift off as tiles land
      const shadowGeo = plane.clone();
      const sAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES), 1);
      sAlpha.setUsage(THREE.DynamicDrawUsage);
      shadowGeo.setAttribute("aAlpha", sAlpha);
      const shadowMat = new THREE.ShaderMaterial({
        uniforms: { uShadow: { value: new THREE.Vector3(0.118, 0.102, 0.063) } },
        vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG,
        transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      });
      const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_TILES);
      shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      shadows.count = 0;
      shadows.frustumCulled = false;
      shadows.renderOrder = 1;

      const glowMat = new THREE.ShaderMaterial({
        uniforms: { c0: { value: vec3() }, c1: { value: vec3() }, c2: { value: vec3() }, uAlpha: { value: 0 }, uTime: { value: 0 } },
        vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, transparent: true, depthTest: false, depthWrite: false,
      });
      const glow = new THREE.Mesh(plane, glowMat);
      glow.renderOrder = 0;
      glow.frustumCulled = false;
      scene.add(glow, shadows, tiles);
      let glowMax = 0.9;

      // State
      let L: OrbLayout | null = null;
      let camD = 1000, orbR = 200;
      let shown: OrbLink[] = [];
      let items: Item[] = [];
      let ready = false, blankDrawn = false;
      let texA: T.Texture | null = null, texB: T.Texture | null = null;
      let p = early.progress, target = early.progress;
      let theta = 0.7, introStart = -1, introT = 1;
      const tilt = { x: 0, y: 0, tx: 0, ty: 0 };

      function buildItems() {
        labelsEl!.replaceChildren();
        items = [];
        if (!L || !shown.length) return;
        const W = L.stageW, H = L.stageH;
        const n = Math.min(L.tiles, MAX_TILES);
        const cards = Math.min(L.slots.length, shown.length, MAX_CARDS);
        const dirs = fibonacciSphere(n);
        const order = shuffle(n, 7);
        let labelled = 0;
        for (let i = 0; i < n; i++) {
          const li = i % shown.length;
          const link = shown[li];
          const r = rng(hash(link.id) + i * 7919);
          const s = i < cards ? L.slots[i] : null;
          const slot = s ? { x: s.x + s.w / 2 - W / 2, y: H / 2 - (s.y + s.h / 2) } : null;
          // Landing tiles wait in the field just below their own card, so their last move is short and upward
          const field: [number, number, number] = slot
            ? [slot.x + (r() - 0.5) * W * 0.24, slot.y - H * 0.45 + (r() - 0.5) * H * 0.16, -250 + r() * 370]
            : [(r() - 0.5) * W * 1.25, (r() - 0.5) * H * 1.1 - H * 0.22, -900 + r() * 1350];
          const near = clamp01((field[2] + 900) / 1350);
          const item: Item = {
            li, landing: !!slot, slot, dir: dirs[order[i]],
            m: slot ? 1 : 0.8 + r() * 0.5,
            field,
            rot: [(r() - 0.5) * 0.5, (r() - 0.5) * 0.7, (r() - 0.5) * 0.16],
            dS: r() * 0.1,
            dL: Math.min(0.14, (s ? s.row * 0.035 + s.col * 0.01 : 0) + r() * 0.02),
            dE: r() * 0.12,
            dI: r() * 0.8,
            toCamera: r() < 0.5,
            k: slot ? 1 : 0.55 + near * 0.9,
            uv: slot ? cellUv(ATLAS_B, i) : cellUv(ATLAS_A, li),
            label: null,
          };
          // A few fly-by tiles carry their name as a caption (first appearance of a link only)
          if (!slot && labelled < LABELS && link.name && i < shown.length) {
            const tag = document.createElement("span");
            tag.className = "absolute top-0 left-0 origin-top-left text-[13px] whitespace-nowrap text-foreground/75 will-change-transform";
            tag.textContent = `• ${link.name}`;
            tag.style.opacity = "0";
            tag.style.visibility = "hidden";
            labelsEl!.appendChild(tag);
            item.label = tag;
            labelled++;
          }
          items.push(item);
        }
        blankDrawn = false;
      }

      function setLayout(l: OrbLayout) {
        L = l;
        renderer.setSize(l.stageW, l.stageH, false);
        camera.aspect = l.stageW / l.stageH;
        camD = l.stageH / 2 / Math.tan((FOV * Math.PI) / 360);
        camera.position.set(0, 0, camD);
        camera.lookAt(0, 0, 0);
        camera.far = camD + 8000;
        camera.updateProjectionMatrix();
        // The sphere sits behind the card plane with its front face on it, so front tiles are drawn at
        // exactly their size; R is chosen so the silhouette still measures d across
        const D = l.orb.d;
        orbR = (D * D / 2 + Math.sqrt((D ** 4) / 4 + D * D * camD * camD)) / (2 * camD);
        tileMat.uniforms.uRadius.value = RADIUS / l.cardW;
        buildItems();
      }

      function setProgress(v: number) {
        target = v;
        if (!running) p = v; // offscreen: nothing to animate towards, so arrive at once
      }

      function texture(c: HTMLCanvasElement) {
        const t = new THREE.CanvasTexture(c);
        t.anisotropy = aniso;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        return t;
      }

      let paintId = 0;
      function refresh() {
        const id = ++paintId;
        // The theme class lands on <html> in the provider's effect, after ours: read colours a frame later
        requestAnimationFrame(async () => {
          if (disposed || id !== paintId) return;
          const { links: next, dark } = input.current;
          const card = cssRgb("var(--card)"), bg = cssRgb("var(--background)"), ink = cssRgb("var(--foreground)");
          const serif = getComputedStyle(document.documentElement).getPropertyValue("--font-instrument-serif").trim() || "Georgia, serif";
          const fallback: [Rgb, Rgb, Rgb] = [cssRgb("var(--orb-a)"), cssRgb("var(--orb-b)"), cssRgb("var(--orb-c)")];
          const painted = await paintAtlases(next, card, serif);
          if (disposed || id !== paintId) return;
          texA?.dispose();
          texB?.dispose();
          texA = texture(painted.a);
          texB = texture(painted.b);
          tileMat.uniforms.uA.value = texA;
          tileMat.uniforms.uB.value = texB;
          (tileMat.uniforms.uInk.value as T.Vector3).set(...ink);
          (tileMat.uniforms.uBg.value as T.Vector3).set(...bg);
          const [c0, c1, c2] = palette(painted.tones, bg, dark, fallback);
          (glowMat.uniforms.c0.value as T.Vector3).set(...c0);
          (glowMat.uniforms.c1.value as T.Vector3).set(...c1);
          (glowMat.uniforms.c2.value as T.Vector3).set(...c2);
          // Light: mist laid over the paper. Dark: light added to the night
          glowMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
          glowMax = dark ? 0.6 : 0.95;
          shadows.visible = !dark;
          shown = next;
          buildItems();
          ready = true;
          if (!introPlayed && next.length > 0 && !input.current.still && target < PHASE.scatter[0]) {
            introPlayed = true;
            introStart = timer.getElapsed();
            introT = 0;
          }
        });
      }

      // Pointer: the gathered orb leans a little towards a fine pointer
      const fine = matchMedia("(pointer: fine)").matches;
      function onPointer(e: PointerEvent) {
        const r = el!.getBoundingClientRect();
        tilt.tx = ((e.clientY - r.top) / r.height - 0.5) * 0.3;
        tilt.ty = ((e.clientX - r.left) / r.width - 0.5) * 0.45;
      }
      if (fine) window.addEventListener("pointermove", onPointer, { passive: true });

      // Per-frame scratch, allocated once
      const n3 = MAX_TILES;
      const px = new Float32Array(n3), py = new Float32Array(n3), pz = new Float32Array(n3);
      const pw = new Float32Array(n3), pa = new Float32Array(n3), pf = new Float32Array(n3), ps = new Float32Array(n3);
      const quats = Array.from({ length: n3 }, () => new THREE.Quaternion());
      const order: number[] = [];
      const I = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
      const qo = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
      const orbit = new THREE.Quaternion(), eul = new THREE.Euler(), dir = vec3(), pos = vec3(), scl = vec3();
      const m4 = new THREE.Matrix4();

      function draw(t: number, gS: number, isStill: boolean) {
        if (!L || !ready || !items.length) {
          if (!blankDrawn) { renderer.clear(); blankDrawn = true; }
          return;
        }
        const W = L.stageW, H = L.stageH, d = camD, R = orbR;
        const tileW = L.cardW / GROW;
        eul.set(0.22 + tilt.x * (1 - gS), theta + tilt.y * (1 - gS), 0);
        orbit.setFromEuler(eul);
        const ox = L.orb.x - W / 2, oy = H / 2 - L.orb.y;
        const drift = Math.max(0, p - PHASE.scatter[0]) * H * 0.55;
        const introOn = introT < 1;
        let any = false;

        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          const sI = introOn ? 1 - easeOut(span(introT * INTRO, it.dI, it.dI + 1.7)) : 0;
          const sc = Math.max(easeInOut(span(p, PHASE.scatter[0] + it.dS, PHASE.scatter[0] + it.dS + 0.25)), sI);

          // On the sphere, turned part-way to face the camera so the pictures stay readable
          dir.set(it.dir[0], it.dir[1], it.dir[2]).applyQuaternion(orbit);
          let x = ox + dir.x * R, y = oy + dir.y * R, z = -R + dir.z * R;
          qo.setFromUnitVectors(Z, dir);
          qa.copy(I).slerp(qo, 0.35);

          // Scattered: the field drifts up with the scroll, near tiles faster; the intro comes in from depth
          const fx = it.field[0], fy = it.field[1] + drift * it.k, fz = it.field[2] - 1500 * sI * sI;
          x += (fx - x) * sc; y += (fy - y) * sc; z += (fz - z) * sc;
          eul.set(it.rot[0], it.rot[1], it.rot[2]);
          qb.setFromEuler(eul);
          const q = quats[i].copy(qa).slerp(qb, sc);
          let w = tileW * it.m;
          w += (tileW * (it.landing ? 1.3 : 1.35 * it.m) - w) * sc;
          let alpha = 1 - sI * sI * sI;
          let lift = 1;

          if (it.slot) {
            // Land: square to the screen, flat on the card plane, exactly the card picture's size
            const la = easeInOut(span(p, PHASE.land[0] + it.dL, PHASE.land[0] + it.dL + 0.26));
            x += (it.slot.x - x) * la; y += (it.slot.y - y) * la; z -= z * la;
            q.slerp(I, la);
            w += (L.cardW - w) * la;
            lift = 1 - la;
            // The card picture is opaque over the tile by now; the tile can go
            if (p >= PHASE.handoff[1]) alpha = 0;
          } else {
            // Fly-bys leave: half rush past the camera, half sink into the distance; all gone before the hand-off
            const ex = span(p, PHASE.land[0] + it.dE, PHASE.land[0] + 0.28 + it.dE);
            const e = ex * ex;
            if (it.toCamera) { z += (d * 0.8 - z) * e; x *= 1 + 0.6 * e; y *= 1 + 0.6 * e; }
            else z -= 2200 * e;
            alpha *= 1 - smooth(span(ex, 0.45, 1));
          }

          px[i] = x; py[i] = y; pz[i] = z; pw[i] = w; pa[i] = alpha;
          pf[i] = 0.65 * smooth(span(-z, 0, 1100));
          ps[i] = 0.2 * alpha * (1 - pf[i]) * lift * (1 - sI);
          if (alpha > 0.001) any = true;

          const label = it.label;
          if (label) {
            const k = d / Math.max(1, d - z);
            const la = isStill ? 0 : smooth(span(sc, 0.65, 0.95)) * alpha * (d - z > 80 ? 1 : 0);
            if (la > 0.01) {
              const sx = W / 2 + (x + w / 2 + 10) * k, sy = H / 2 - (y + (w * ASPECT) / 2) * k;
              label.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(${Math.min(2.2, Math.max(0.75, k)).toFixed(3)})`;
              label.style.opacity = la.toFixed(3);
              label.style.visibility = "";
            } else if (label.style.visibility !== "hidden") {
              label.style.opacity = "0";
              label.style.visibility = "hidden";
            }
          }
        }

        // Back to front
        order.length = items.length;
        for (let i = 0; i < items.length; i++) order[i] = i;
        order.sort((a, b) => pz[a] - pz[b]);
        for (let j = 0; j < order.length; j++) {
          const i = order[j], it = items[i];
          pos.set(px[i], py[i], pz[i]);
          scl.set(pw[i], pw[i] * ASPECT, 1);
          m4.compose(pos, quats[i], scl);
          tiles.setMatrixAt(j, m4);
          aUv.setXYZW(j, it.uv[0], it.uv[1], it.uv[2], it.uv[3]);
          aAtlas.setX(j, it.landing ? 1 : 0);
          aAlpha.setX(j, pa[i]);
          aFog.setX(j, pf[i]);
          pos.y -= pw[i] * ASPECT * 0.1;
          pos.z -= 1;
          scl.set(pw[i] * 1.25, pw[i] * ASPECT * 1.3, 1);
          m4.compose(pos, quats[i], scl);
          shadows.setMatrixAt(j, m4);
          sAlpha.setX(j, ps[i]);
        }
        tiles.count = shadows.count = order.length;
        tiles.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true;
        aUv.needsUpdate = aAtlas.needsUpdate = aAlpha.needsUpdate = aFog.needsUpdate = sAlpha.needsUpdate = true;

        // Glow: fades in with the gathering orb, out as it scatters
        const intro = introOn ? easeOut(clamp01(introT * 1.3)) : 1;
        const ga = intro * (1 - smooth(span(p, 0.05, 0.32))) * glowMax;
        glowMat.uniforms.uAlpha.value = ga;
        if (!isStill) glowMat.uniforms.uTime.value = t;
        const gz = -R * 2.2;
        const gs = L.orb.d * 2.9 * (d - gz) / d;
        glow.position.set(ox, oy, gz);
        glow.scale.set(gs, gs, 1);
        if (ga > 0.001) any = true;

        if (any) { renderer.render(scene, camera); blankDrawn = false; }
        else if (!blankDrawn) { renderer.clear(); blankDrawn = true; }
      }

      const timer = new THREE.Timer();
      timer.connect(document);
      function frame() {
        timer.update();
        const dt = Math.min(timer.getDelta(), 0.1);
        const t = timer.getElapsed();
        const isStill = input.current.still;
        if (isStill) { p = target = 0; introT = 1; }
        else {
          p = THREE.MathUtils.damp(p, target, 7, dt);
          if (Math.abs(p - target) < 1e-4) p = target;
        }
        if (introStart >= 0 && introT < 1) introT = clamp01((t - introStart) / INTRO);
        const gS = easeInOut(span(p, PHASE.scatter[0], PHASE.scatter[1]));
        if (!isStill) theta += dt * SPIN * (1 - gS);
        tilt.x = THREE.MathUtils.damp(tilt.x, isStill ? 0 : tilt.tx, 3, dt);
        tilt.y = THREE.MathUtils.damp(tilt.y, isStill ? 0 : tilt.ty, 3, dt);
        cb.current.onFrame?.(p);
        draw(t, gS, isStill);
      }

      // Render only while on screen and in a visible tab
      let running = false, inView = false;
      const sync = () => {
        const on = inView && !document.hidden;
        if (on === running) return;
        if (on) p = target;
        renderer.setAnimationLoop(on ? frame : null);
        running = on;
      };
      const io = new IntersectionObserver(([en]) => { inView = en.isIntersecting; sync(); });
      io.observe(el);
      document.addEventListener("visibilitychange", sync);

      live = { setProgress, setLayout };
      if (early.layout) setLayout(early.layout);
      engine.current = { refresh };
      refresh();

      cleanup = () => {
        renderer.setAnimationLoop(null);
        io.disconnect();
        document.removeEventListener("visibilitychange", sync);
        if (fine) window.removeEventListener("pointermove", onPointer);
        timer.dispose();
        texA?.dispose();
        texB?.dispose();
        for (const x of [plane, tileGeo, shadowGeo, tileMat, shadowMat, glowMat, blank]) x.dispose();
        tiles.dispose();
        shadows.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
        labelsEl.replaceChildren();
      };
    })();

    return () => {
      disposed = true;
      cleanup();
      apiRef.current = null;
      engine.current = null;
    };
  }, [apiRef]);

  return (
    <div className={cn("pointer-events-none", className)} aria-hidden="true">
      <div ref={host} className="absolute inset-0" />
      <div ref={labelsHost} className="absolute inset-0 overflow-hidden" />
    </div>
  );
}
