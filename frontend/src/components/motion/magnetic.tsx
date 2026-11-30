"use client";

import { motion, useReducedMotion, useSpring } from "motion/react";
import { cn } from "@/lib/utils";

const SPRING = { stiffness: 260, damping: 18, mass: 0.6 };

/**
 * Pulls its child a few pixels toward a mouse pointer and springs back on leave (adapted from React
 * Bits "Magnet"). Mouse only: touch and pen get the plain element. Off for reduced motion.
 */
export function Magnetic({ children, pull = 0.28, max = 9, className }: {
  children: React.ReactNode;
  pull?: number;
  max?: number;
  className?: string;
}) {
  const x = useSpring(0, SPRING);
  const y = useSpring(0, SPRING);
  const reduce = useReducedMotion();
  if (reduce) return <span className={cn("inline-flex", className)}>{children}</span>;
  const clamp = (n: number) => Math.max(-max, Math.min(max, n));
  return (
    <motion.span className={cn("inline-flex", className)} style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set(clamp((e.clientX - r.left - r.width / 2) * pull));
        y.set(clamp((e.clientY - r.top - r.height / 2) * pull));
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}>
      {children}
    </motion.span>
  );
}
