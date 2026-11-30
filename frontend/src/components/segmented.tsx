"use client";

import { LayoutGroup, motion } from "motion/react";
import { useId } from "react";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Two-or-more-way toggle. The thumb springs to the chosen option, so the change reads as one move. */
export function Segmented<T extends string>({ value, onChange, options, label, className }: {
  value: T;
  onChange: (v: T) => void;
  options: [T, React.ReactNode][];
  label: string;
  className?: string;
}) {
  const id = useId();
  return (
    <LayoutGroup id={id}>
      <div role="group" aria-label={label}
        className={cn("relative grid h-9 auto-cols-fr grid-flow-col rounded-md border border-input bg-card p-[3px]", className)}>
        {options.map(([v, content]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
            className={cn("relative inline-flex min-w-9 items-center justify-center rounded-[3px] px-2.5 text-sm transition-colors duration-200",
              v === value ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {v === value && <motion.span layoutId="thumb" className="absolute inset-0 rounded-[3px] bg-primary" transition={spring.ui} />}
            <span className="relative inline-flex items-center gap-1.5">{content}</span>
          </button>
        ))}
      </div>
    </LayoutGroup>
  );
}
