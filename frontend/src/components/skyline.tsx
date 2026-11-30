"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import { mineral } from "@/lib/format";
import { spring } from "@/lib/motion";
import type { Facet, LinkCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Favicon } from "./bits";

/*
  The library as a range of cairns: one cairn per category standing on a horizon, one stone per
  saved link (a stone holds several links only when a category is too tall to fit). Stones drop in
  and settle on springs, bottom first; a cairn leans a little toward the pointer; the stone under the
  pointer lifts and names its link, and a click opens it. Typing a query lights the matching stones.
  Canvas 2D, one loop that sleeps whenever nothing moves. The labels under the horizon are the
  accessible, keyboard-reachable way in; the canvas itself is decorative to assistive technology.
*/

interface Column { name: string; count: number; color: string; href: string; links: LinkCard[] }

interface Stone {
  key: string;
  col: number;
  i: number;
  links: LinkCard[];
  color: string;
  w: number; h: number;
  tx: number; ty: number; trot: number;
  x: number; y: number; vy: number;
  lift: number; vl: number;
  glow: number; dim: number;
  delay: number;
  r: number;
  /** stones in this stone's column */
  n: number;
}

const rand = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  return `rgb(${f(n >> 16)} ${f((n >> 8) & 255)} ${f(n & 255)})`;
}

function buildColumns(categories: Facet[], total: number, links: LinkCard[], k: number): Column[] {
  const byCat = new Map<string, LinkCard[]>();
  links.forEach((l) => {
    const key = l.category ?? "";
    byCat.set(key, [...(byCat.get(key) ?? []), l]);
  });
  const filed = categories.reduce((n, c) => n + c.count, 0);
  const unfiled = Math.max(0, total - filed);
  const fits = categories.length + (unfiled ? 1 : 0) <= k;
  const top = fits ? categories : categories.slice(0, k - 1);
  const cols: Column[] = top.map((c) => ({
    name: c.name, count: c.count, color: mineral(c.name), href: `/links?category=${encodeURIComponent(c.name)}`, links: byCat.get(c.name) ?? [],
  }));
  const shown = new Set(top.map((c) => c.name));
  const restCount = categories.filter((c) => !shown.has(c.name)).reduce((n, c) => n + c.count, 0) + unfiled;
  if (restCount > 0) {
    cols.push({
      name: fits ? "Unfiled" : "Everything else", count: restCount, color: "#8f918a", href: fits ? "/links" : "/categories",
      links: links.filter((l) => !l.category || !shown.has(l.category)),
    });
  }
  return cols;
}

export function Skyline({ categories, total, links, matches, className }: {
  categories: Facet[];
  total: number;
  links: LinkCard[];
  /** ids of links matching the live query; null when there is no query */
  matches: Set<string> | null;
  className?: string;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const { resolvedTheme } = useTheme();
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [outer, setOuter] = useState(0);
  const [focusCol, setFocusCol] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; stone: Stone } | null>(null);
  // Wide screens fit as many cairns as there is room for; phones give every category its own cairn
  // and let the range scroll sideways under the thumb.
  const narrow = outer > 0 && outer < 640;
  const unfiledCol = total > categories.reduce((n, c) => n + c.count, 0) ? 1 : 0;
  const k = !outer ? 0 : narrow ? Math.max(3, Math.min(12, categories.length + unfiledCol)) : Math.max(3, Math.min(12, Math.floor(outer / 104)));
  const width = narrow ? Math.max(outer, k * 86) : outer;
  const columns = useMemo(() => (k ? buildColumns(categories, total, links, k) : []), [categories, total, links, k]);
  // Tall enough for the tallest cairn at full stone size, never taller than 40% of the screen
  const fit = Math.max(170, Math.max(1, ...columns.map((c) => c.count)) * 17 + 40);

  // Everything the loop needs lives in one mutable scene
  const scene = useRef({
    stones: [] as Stone[], W: 0, H: 0, dpr: 1, t0: 0, last: 0, raf: 0,
    px: -1e4, py: -1e4, hover: null as Stone | null, lean: [] as number[], vlean: [] as number[],
    matches: null as Set<string> | null, focus: null as number | null, colors: { fg: "#000", blaze: "#f04400", bg: "#fff" },
    reduce: false, kick: () => {},
  });

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setOuter(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Colours follow the theme
  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    scene.current.colors = {
      fg: cs.getPropertyValue("--foreground").trim() || "#11120f",
      blaze: cs.getPropertyValue("--blaze").trim() || "#f04400",
      bg: cs.getPropertyValue("--background").trim() || "#f0eee7",
    };
    scene.current.kick();
  }, [resolvedTheme]);

  useEffect(() => {
    scene.current.matches = matches;
    scene.current.kick();
  }, [matches]);

  useEffect(() => {
    scene.current.focus = focusCol;
    scene.current.kick();
  }, [focusCol]);

  // Build stones and their resting places whenever the data or the size changes
  useEffect(() => {
    const s = scene.current;
    const canvas = canvasRef.current;
    if (!canvas || !width || !columns.length) return;
    s.reduce = !!reduce;
    const H = canvas.clientHeight;
    const W = width;
    s.W = W;
    s.H = H;
    s.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * s.dpr);
    canvas.height = Math.round(H * s.dpr);

    const ground = H - 1;
    const room = H - 34;
    const maxCount = Math.max(...columns.map((c) => c.count));
    const per = Math.max(1, Math.ceil(maxCount / Math.floor(room / 5))); // links per stone when a cairn would not fit
    const tallest = Math.ceil(maxCount / per);
    const pitch = Math.min(17, room / Math.max(1, tallest));
    const colW = W / columns.length;
    const base = Math.min(colW * 0.72, 138);

    const lighten = resolvedTheme === "dark" ? 0.16 : 0; // dark minerals (basalt, slate) would sink into a dark ground
    const old = new Map(s.stones.map((st) => [st.key, st]));
    const next: Stone[] = [];
    columns.forEach((c, ci) => {
      const n = Math.ceil(c.count / per);
      for (let i = 0; i < n; i++) {
        const group = c.links.slice(i * per, i * per + per);
        const key = `${c.name}:${i}`;
        const r = rand(key + (group[0]?.id ?? ""));
        const taper = 1 - 0.46 * Math.pow(i / Math.max(1, n - 1), 0.85);
        const w = Math.max(14, base * taper * (0.8 + 0.2 * r));
        const h = Math.max(4, pitch * 1.08);
        const tx = colW * (ci + 0.5) + (rand(key + "x") - 0.5) * w * 0.14;
        const ty = ground - pitch * (i + 0.5);
        const prev = old.get(key);
        const st: Stone = prev ?? {
          key, col: ci, i, links: group, color: "", w, h, tx, ty, trot: 0,
          x: tx, y: -h - 40 - r * 160, vy: 0, lift: 0, vl: 0, glow: 0, dim: 0,
          delay: 0.12 + ci * 0.07 + i * Math.min(0.03, 0.9 / n), r, n,
        };
        Object.assign(st, { col: ci, i, n, links: group, w, h, tx, ty, trot: (rand(key + "r") - 0.5) * 0.09, color: shade(c.color, (r - 0.5) * 0.22 + lighten) });
        if (s.reduce) { st.x = tx; st.y = ty; st.vy = 0; }
        next.push(st);
      }
    });
    s.stones = next;
    s.lean = columns.map((_, i) => s.lean[i] ?? 0);
    s.vlean = columns.map((_, i) => s.vlean[i] ?? 0);
    if (!s.t0) s.t0 = performance.now();
    s.kick();
  }, [columns, width, reduce, fit, resolvedTheme]);

  // The loop
  useEffect(() => {
    const s = scene.current;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) s.kick(); });
    io.observe(canvas);

    /** A flat river stone in profile: domed top, flatter base. Drawn in the stone's own frame. */
    function shape(st: Stone) {
      const rx = st.w / 2, ry = st.h / 2;
      ctx!.beginPath();
      ctx!.moveTo(-rx, ry * 0.15);
      ctx!.bezierCurveTo(-rx, -ry * 1.3, rx, -ry * 1.3, rx, ry * 0.1);
      ctx!.bezierCurveTo(rx, ry * 0.95, -rx, ry * 0.95, -rx, ry * 0.15);
      ctx!.closePath();
    }

    function frame(now: number) {
      s.raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(0.034, (now - (s.last || now)) / 1000) || 0.016;
      s.last = now;
      const t = (now - s.t0) / 1000;
      const { fg, blaze } = s.colors;
      let busy = false;

      // Which column is the pointer in, and how far across it?
      const colW = s.W / Math.max(1, s.lean.length);
      const inside = s.py > 0 && s.py < s.H + 40 && s.px > 0 && s.px < s.W;
      s.lean.forEach((v, ci) => {
        const target = !s.reduce && inside && Math.floor(s.px / colW) === ci ? Math.max(-1, Math.min(1, (s.px - colW * (ci + 0.5)) / (colW / 2))) : 0;
        s.vlean[ci] += ((target - v) * 160 - s.vlean[ci] * 18) * dt;
        s.lean[ci] += s.vlean[ci] * dt;
        if (Math.abs(target - s.lean[ci]) > 0.002 || Math.abs(s.vlean[ci]) > 0.002) busy = true;
      });

      ctx!.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      ctx!.clearRect(0, 0, s.W, s.H);

      for (const st of s.stones) {
        if (!s.reduce && t < st.delay) { busy = true; continue; }
        const matched = s.matches ? st.links.some((l) => s.matches!.has(l.id)) : false;
        const hovered = s.hover === st;
        const liftTarget = hovered ? -6 : matched ? -3 : 0;
        const dimTarget = (s.matches && !matched) || (s.focus !== null && s.focus !== st.col) ? 1 : 0;
        if (s.reduce) {
          st.y = st.ty; st.lift = liftTarget; st.dim = dimTarget; st.glow = matched ? 1 : 0;
        } else {
          st.vy += ((st.ty - st.y) * 170 - st.vy * 15) * dt;
          st.y += st.vy * dt;
          st.vl += ((liftTarget - st.lift) * 320 - st.vl * 22) * dt;
          st.lift += st.vl * dt;
          st.dim += (dimTarget - st.dim) * Math.min(1, dt * 10);
          st.glow += ((matched ? 1 : 0) - st.glow) * Math.min(1, dt * 9);
          if (Math.abs(st.ty - st.y) > 0.2 || Math.abs(st.vy) > 0.5 || Math.abs(liftTarget - st.lift) > 0.05 || Math.abs(st.vl) > 0.05
            || Math.abs(dimTarget - st.dim) > 0.01 || Math.abs((matched ? 1 : 0) - st.glow) > 0.01) busy = true;
        }
        const sway = s.lean[st.col] * Math.pow(st.i / Math.max(1, st.n - 1), 1.3) * 9;
        st.x = st.tx + sway;

        ctx!.save();
        ctx!.globalAlpha = 1 - st.dim * 0.8;
        ctx!.translate(st.x, st.y + st.lift);
        ctx!.rotate(st.trot);
        shape(st);
        ctx!.fillStyle = st.color;
        ctx!.fill();
        // a lit top edge gives each stone some weight
        ctx!.lineWidth = 1;
        ctx!.strokeStyle = "rgb(255 255 255 / 0.22)";
        ctx!.beginPath();
        ctx!.ellipse(0, -st.h * 0.05, st.w * 0.36, st.h * 0.42, 0, Math.PI * 1.15, Math.PI * 1.85);
        ctx!.stroke();
        if (st.glow > 0.01 || hovered) {
          shape(st);
          ctx!.lineWidth = 2;
          ctx!.strokeStyle = hovered ? fg : blaze;
          ctx!.globalAlpha = hovered ? 1 : st.glow;
          ctx!.stroke();
        }
        ctx!.restore();
      }
      ctx!.globalAlpha = 1;
      if (busy && !s.reduce) s.raf = requestAnimationFrame(frame);
      else s.last = 0;
    }

    s.kick = () => { if (!s.raf) s.raf = requestAnimationFrame(frame); };
    // a page opened in a background tab must still build its cairns once it is shown
    const onVisible = () => { if (!document.hidden) s.kick(); };
    document.addEventListener("visibilitychange", onVisible);
    s.kick();
    return () => {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      s.kick = () => {};
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function pick(px: number, py: number): Stone | null {
    const s = scene.current;
    for (let j = s.stones.length - 1; j >= 0; j--) {
      const st = s.stones[j];
      const ry = Math.max(st.h / 2, 5);
      const dx = (px - st.x) / (st.w / 2), dy = (py - (st.ty + st.lift)) / ry;
      if (dx * dx + dy * dy <= 1) return st;
    }
    return null;
  }

  function onMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const s = scene.current;
    s.px = e.clientX - r.left;
    s.py = e.clientY - r.top;
    const st = e.pointerType === "mouse" ? pick(s.px, s.py) : null;
    if (st !== s.hover) {
      s.hover = st;
      setTip(st ? { x: st.tx, y: st.ty - st.h / 2 - 8, stone: st } : null);
    }
    e.currentTarget.style.cursor = st?.links.length ? "pointer" : "";
    s.kick();
  }
  function onLeave() {
    const s = scene.current;
    s.px = s.py = -1e4;
    s.hover = null;
    setTip(null);
    s.kick();
  }

  const tipLink = tip?.stone.links[0];
  return (
    <div ref={wrap} className={cn(narrow && "-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-8 sm:px-8", className)}>
    <div className="relative" style={{ width: width || undefined }}>
      <canvas ref={canvasRef} aria-hidden="true" className="block w-full" style={{ height: `min(clamp(220px, 40vh, 420px), ${fit}px)` }}
        onPointerMove={onMove} onPointerLeave={onLeave}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const st = pick(e.clientX - r.left, e.clientY - r.top);
          if (st?.links[0]) router.push(`/links/${st.links[0].id}`);
          else if (st) router.push(columns[st.col].href);
        }} />
      <AnimatePresence>
        {tip && (
          <motion.div key={tip.stone.key} initial={{ opacity: 0, y: 6, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={spring.ui} aria-hidden="true"
            className="pointer-events-none absolute z-10 w-max max-w-64 -translate-x-1/2 -translate-y-full rounded-md bg-foreground px-3 py-2 text-background shadow-(--shadow-lift)"
            style={{ left: Math.max(120, Math.min(width - 120, tip.x)), top: tip.y }}>
            {tipLink ? (
              <span className="flex items-center gap-2">
                <Favicon link={tipLink} size={16} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{tipLink.name || tipLink.domain}</span>
                  <span className="plate block truncate opacity-70">{tipLink.domain}{tip.stone.links.length > 1 && ` +${tip.stone.links.length - 1} more`}</span>
                </span>
              </span>
            ) : (
              <span className="plate">{columns[tip.stone.col]?.name}</span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {/* The horizon and the ways in */}
      <div className="h-px bg-foreground/70" />
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))` }}>
        {columns.map((c, i) => (
          <li key={c.name} className="min-w-0">
            <Link href={c.href} transitionTypes={["nav-forward"]} onPointerEnter={() => setFocusCol(i)} onPointerLeave={() => setFocusCol(null)}
              onFocus={() => setFocusCol(i)} onBlur={() => setFocusCol(null)}
              className="group flex flex-col items-center px-1 pt-3 pb-1 text-center">
              <span className="plate text-foreground tabular-nums">{c.count}</span>
              <span className="mt-1 line-clamp-2 text-xs leading-tight text-muted-foreground transition-colors group-hover:text-foreground sm:text-[0.8125rem]">
                <span className="ink-link">{c.name}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
    </div>
  );
}
