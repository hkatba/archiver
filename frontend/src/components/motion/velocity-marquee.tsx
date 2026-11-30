"use client";

import {
  motion,
  useAnimationFrame,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
  wrap,
} from "motion/react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * A row that drifts sideways on its own and speeds up (or turns round) with the page's scroll
 * velocity (adapted from React Bits "ScrollVelocity"). It holds still while hovered or focused, when
 * offscreen, and under reduced motion (then it simply wraps). The second copy is inert.
 */
export function VelocityMarquee({ children, speed = 2.2, className }: {
  children: React.ReactNode;
  /** percent of one copy's width per second; negative runs the other way */
  speed?: number;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const visible = useInView(root);
  const reduce = useReducedMotion();
  const [held, setHeld] = useState(false);
  const base = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(velocity, [0, 1000], [0, 4], { clamp: false });
  const dir = useRef(1);
  const x = useTransform(base, (v) => `${wrap(-50, 0, v)}%`);

  useAnimationFrame((_, delta) => {
    if (reduce || held || !visible) return;
    const b = boost.get();
    if (b < 0) dir.current = -1;
    else if (b > 0) dir.current = 1;
    const move = dir.current * speed * (delta / 1000) * (1 + Math.abs(b)) * 0.5;
    base.set(base.get() - move);
  });

  if (reduce) {
    return <div ref={root} className={cn("flex flex-wrap", className)}>{children}</div>;
  }
  return (
    <div ref={root} className="overflow-hidden"
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <motion.div className="flex w-max" style={{ x }}>
        <div className={cn("flex shrink-0", className)}>{children}</div>
        <div className={cn("flex shrink-0", className)} inert aria-hidden="true">{children}</div>
      </motion.div>
    </div>
  );
}
