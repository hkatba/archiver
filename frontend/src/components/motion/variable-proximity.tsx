"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type Axes = { wght: number; wdth: number };
const EDGE = Math.exp(-2);

/**
 * Letters that swell as a mouse pointer comes near: each glyph eases between two points on Archivo's
 * weight and width axes by its distance to the pointer (adapted from React Bits "VariableProximity",
 * re-tuned for Archivo's wdth 62–125 range). Reads every rect first, then writes, once per frame, and
 * sleeps when nothing is moving. Fine pointers only; reduced motion keeps the resting shape.
 */
export function VariableProximity({ text, from = { wght: 800, wdth: 66 }, to = { wght: 900, wdth: 112 }, radius = 260, className }: {
  text: string;
  from?: Axes;
  to?: Axes;
  radius?: number;
  className?: string;
}) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const letters = [...el.querySelectorAll<HTMLElement>("[data-l]")];
    const level = letters.map(() => 0);
    let px = -1e5, py = -1e5, raf = 0;

    const tick = () => {
      const rects = letters.map((l) => l.getBoundingClientRect());
      let moving = false;
      letters.forEach((l, i) => {
        const r = rects[i];
        const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
        const target = d >= radius ? 0 : (Math.exp(-2 * (d / radius) ** 2) - EDGE) / (1 - EDGE);
        level[i] += (target - level[i]) * 0.16;
        if (Math.abs(target - level[i]) > 0.002) moving = true;
        const t = level[i];
        l.style.fontVariationSettings = `"wght" ${(from.wght + (to.wght - from.wght) * t).toFixed(1)}, "wdth" ${(from.wdth + (to.wdth - from.wdth) * t).toFixed(1)}`;
      });
      raf = moving ? requestAnimationFrame(tick) : 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      px = e.clientX;
      py = e.clientY;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const leave = () => {
      px = py = -1e5;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [from.wght, from.wdth, to.wght, to.wdth, radius]);

  const rest = `"wght" ${from.wght}, "wdth" ${from.wdth}`;
  return (
    <span ref={root} className={cn("inline-block whitespace-nowrap", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {[...text].map((ch, i) => (
          <span key={i} data-l className="inline-block" style={{ fontVariationSettings: rest }}>{ch === " " ? " " : ch}</span>
        ))}
      </span>
    </span>
  );
}
