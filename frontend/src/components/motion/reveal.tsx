"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { cn } from "@/lib/utils";
import { fade, inView, mask, rise } from "@/lib/motion";

/** Content that rises in once as it scrolls into view (or on mount with `now`). `i` staggers siblings. */
export function Reveal({ i = 0, now = false, quiet = false, className, children, ...rest }: {
  i?: number;
  now?: boolean;
  quiet?: boolean;
} & Omit<HTMLMotionProps<"div">, "custom">) {
  return (
    <motion.div variants={quiet ? fade : rise} custom={i} initial="hidden"
      {...(now ? { animate: "show" } : { whileInView: "show", viewport: inView })}
      className={className} {...rest}>
      {children}
    </motion.div>
  );
}

/**
 * Big type that rises word by word out of its own baseline. Screen readers get the plain text once.
 */
export function MaskText({ text, className, delay = 0, as: Tag = "span", onView = false }: {
  text: string;
  className?: string;
  delay?: number;
  as?: "span" | "h1" | "h2" | "p";
  onView?: boolean;
}) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <Tag className={className}>
      <span className="sr-only">{text}</span>
      <motion.span aria-hidden="true" initial="hidden" className="inline"
        {...(onView ? { whileInView: "show", viewport: inView } : { animate: "show" })}>
        {words.map((w, i) => (
          <span key={i} className="inline-block overflow-clip pb-[0.12em] -mb-[0.12em] align-bottom">
            <motion.span variants={mask} custom={delay + i * 0.06} className="inline-block">{w}</motion.span>
            {i < words.length - 1 && <span className="inline-block w-[0.24em]" />}
          </span>
        ))}
      </motion.span>
    </Tag>
  );
}

export function Hairline({ className, delay = 0.1 }: { className?: string; delay?: number }) {
  return (
    <motion.div aria-hidden="true" className={cn("h-px origin-left bg-border", className)}
      initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={inView}
      transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay }} />
  );
}
