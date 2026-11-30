"use client";

import { motion, useInView } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/utils";

const DIGITS = "0123456789".split("");

/** One odometer wheel: the column of digits rolls to `d` with a spring. */
function Wheel({ d }: { d: number }) {
  return (
    <span className="relative inline-block h-[1em] overflow-hidden">
      {/* sizer keeps the wheel exactly one digit wide */}
      <span className="invisible">0</span>
      <motion.span className="absolute inset-x-0 top-0 flex flex-col"
        initial={false} animate={{ y: `${-d}em` }}
        transition={{ type: "spring", visualDuration: 0.9, bounce: 0.18 }}>
        {DIGITS.map((n) => <span key={n} className="block h-[1em] leading-none">{n}</span>)}
      </motion.span>
    </span>
  );
}

/**
 * A number shown as odometer wheels (adapted from React Bits "Counter"). It rolls up from zero the
 * first time it scrolls into view, then rolls between values as they change (live counts).
 * Wheels are keyed from the right, so units stay put when the number gains a digit.
 */
export function RollingNumber({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -5% 0px" });
  const chars = value.toLocaleString("en").split("");
  return (
    <span ref={ref} className={cn("inline-flex leading-none tabular-nums", className)}>
      <span className="sr-only">{value.toLocaleString("en")}</span>
      <span aria-hidden="true" className="inline-flex">
        {chars.map((c, i) => {
          const key = chars.length - i;
          return /\d/.test(c)
            ? <Wheel key={key} d={seen ? Number(c) : 0} />
            : <span key={key} className="inline-block h-[1em]">{c}</span>;
        })}
      </span>
    </span>
  );
}
