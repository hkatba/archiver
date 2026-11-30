"use client";

import { useAnimate } from "motion/react";
import Link from "next/link";
import { ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface FlowRow {
  id: string;
  href: string;
  title: React.ReactNode;
  /** Right-hand figure, usually a count */
  aside?: React.ReactNode;
  /** Words that run across the band while the row is hovered */
  band: string[];
  /** Band colour (a mineral); defaults to ink */
  tone?: string;
  /** Always-visible content under the row (sub-links, a description) */
  below?: React.ReactNode;
}

const edgeOf = (e: React.PointerEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  return e.clientY - r.top < r.bottom - e.clientY ? -1 : 1; // -1: top edge, 1: bottom edge
};

function Row({ row }: { row: FlowRow }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const t = { duration: 0.55, ease: ease.out };
  // Band and its contents travel in opposite directions, so the words seem to hold still while the band wipes over
  const slide = (from: number, to: number) => {
    animate("[data-band]", { y: [`${from * 101}%`, `${to * 101}%`] }, t);
    animate("[data-band-inner]", { y: [`${-from * 101}%`, `${-to * 101}%`] }, t);
  };
  const words = Array.from({ length: Math.max(2, Math.ceil(8 / Math.max(1, row.band.length))) }, () => row.band).flat();
  return (
    <li className="border-t last:border-b">
      <div ref={scope} className="relative overflow-hidden"
        onPointerEnter={(e) => e.pointerType === "mouse" && slide(edgeOf(e), 0)}
        onPointerLeave={(e) => e.pointerType === "mouse" && slide(0, edgeOf(e))}>
        <Link href={row.href} transitionTypes={["nav-forward"]}
          className="group relative flex items-baseline justify-between gap-6 py-5 outline-offset-[-2px] sm:py-7">
          <span className="t-1 min-w-0 text-[clamp(2rem,1.3rem+3vw,4.25rem)]">{row.title}</span>
          {row.aside && <span className="shrink-0">{row.aside}</span>}
        </Link>
        {/* Hover band (mouse only): decorative, the link underneath carries the meaning */}
        <div data-band aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden pointer-fine:block"
          // resting offsets live in `transform` (not Tailwind's `translate`), the property Motion animates
          style={{ transform: "translateY(-101%)", background: row.tone ?? "var(--foreground)", color: row.tone ? "#fff" : "var(--background)" }}>
          <div data-band-inner className="flex h-full items-center" style={{ transform: "translateY(101%)" }}>
            <div className="marquee flex w-max items-center" style={{ "--marquee-dur": `${Math.max(14, words.length * 2.2)}s` } as React.CSSProperties}>
              {[0, 1].map((copy) => (
                <div key={copy} className="flex shrink-0 items-center">
                  {words.map((w, i) => (
                    <span key={i} className="flex items-center">
                      <span className="t-1 px-6 text-[clamp(2rem,1.3rem+3vw,4.25rem)] whitespace-nowrap">{w}</span>
                      <span className="blaze h-[0.9em] w-1.5 bg-current opacity-60" />
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {row.below && <div className={cn("pb-6")}>{row.below}</div>}
    </li>
  );
}

/**
 * A typographic index where hovering a row wipes a coloured band over it from the edge the pointer
 * came in by, carrying a running marquee (adapted from React Bits "FlowingMenu"). Touch screens and
 * keyboards get the plain, fully working list.
 */
export function FlowingRows({ rows, className }: { rows: FlowRow[]; className?: string }) {
  return (
    <ul className={className}>
      {rows.map((r) => <Row key={r.id} row={r} />)}
    </ul>
  );
}
