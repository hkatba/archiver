"use client";

import { Ban, CircleCheck, CircleDashed, Star, TriangleAlert } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import NextLink from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { BlazeLoader } from "@/components/motion/blaze-loader";
import { Hairline, MaskText, Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { mineral, STATUS_LABEL } from "@/lib/format";
import { spring } from "@/lib/motion";
import type { LinkCard, LinkStatus } from "@/lib/types";
import { ACTIVE } from "@/lib/types";
import { cn } from "@/lib/utils";

/** CSS custom properties in a style prop. */
export const vars = (v: Record<string, string | number>) => v as React.CSSProperties;

/** The mark: three stones and a blaze on the cap stone. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M4.5 26.2c0-2.6 5.1-4.4 11.5-4.4s11.5 1.8 11.5 4.4-5.1 3.8-11.5 3.8-11.5-1.2-11.5-3.8Z" fill="currentColor" />
      <path d="M8.2 18.4c0-2.1 3.4-3.5 7.6-3.5s7.8 1.4 7.8 3.5-3.6 3.1-7.8 3.1-7.6-1-7.6-3.1Z" fill="currentColor" opacity="0.78" />
      <path d="M11.4 11.6c0-1.6 2.1-2.6 4.6-2.6s4.8 1 4.8 2.6-2.3 2.4-4.8 2.4-4.6-.8-4.6-2.4Z" fill="currentColor" opacity="0.56" />
      <rect x="14.6" y="1.5" width="3" height="6" rx="0.6" fill="var(--blaze)" />
    </svg>
  );
}

export function Favicon({ link, size = 20 }: { link: Pick<LinkCard, "favicon" | "domain" | "name" | "category">; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (link.favicon && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={link.favicon} alt="" width={size} height={size} onError={() => setBroken(true)}
        className="shrink-0 rounded-[3px]" style={{ width: size, height: size }} />
    );
  }
  const letter = (link.name || link.domain || "?").replace(/^www\./, "").charAt(0).toUpperCase();
  return (
    <span aria-hidden="true" className="display inline-grid shrink-0 place-items-center rounded-[3px] text-white"
      style={{ width: size, height: size, fontSize: size * 0.66, lineHeight: 1, background: mineral(link.category) }}>
      {letter}
    </span>
  );
}

/** Pipeline state as a data plate. Ready links show nothing: absence is the good news. */
export function StatusTag({ status, detail }: { status: LinkStatus; detail?: string | null }) {
  if (status === "COMPLETED") return null;
  const active = ACTIVE.includes(status);
  const Icon = status === "BLOCKED" ? Ban : status === "FAILED" ? TriangleAlert : CircleDashed;
  return (
    <span title={detail ?? undefined}
      className={cn("plate inline-flex items-center gap-1.5",
        active && "text-muted-foreground",
        (status === "FAILED" || status === "BLOCKED") && "text-destructive",
        status === "NEEDS_REVIEW" && "text-warn")}>
      {active ? <BlazeLoader label={STATUS_LABEL[status]} className="text-[9px]" /> : <Icon className="size-3" aria-hidden="true" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

export function CategoryMark({ category, subcategory, className }: { category: string | null; subcategory?: string | null; className?: string }) {
  if (!category) return <span className={cn("text-xs text-muted-foreground", className)}>Unfiled</span>;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)} title={category}>
      <span className="stone inline-block h-2 w-3 shrink-0" style={{ background: mineral(category) }} aria-hidden="true" />
      <span className="truncate">{subcategory || category}</span>
    </span>
  );
}

export function Availability({ value }: { value: LinkCard["availability"] }) {
  if (value === "up" || value === "unknown") return null;
  return (
    <span className={cn("plate", value === "down" ? "text-destructive" : "text-muted-foreground")}>
      {value === "down" ? "Unreachable" : "Redirects"}
    </span>
  );
}

/** Favorite toggle: the star pops on, settles off. */
export function FavoriteStar({ on, onToggle, className }: { on: boolean; onToggle: () => void; className?: string }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.82 }} transition={spring.press}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggle(); }}
      aria-pressed={on} aria-label={on ? "Remove from favorites" : "Add to favorites"}
      className={cn("relative grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        "before:absolute before:-inset-1.5 before:content-['']", on && "text-blaze hover:text-blaze", className)}>
      <motion.span key={String(on)} initial={on ? { scale: 0.4, rotate: -40 } : false} animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", visualDuration: 0.4, bounce: 0.55 }} className="grid">
        <Star className="size-4" fill={on ? "currentColor" : "none"} />
      </motion.span>
    </motion.button>
  );
}

export function Verified({ ok, quote }: { ok: boolean; quote?: string | null }) {
  return ok ? (
    <span className="plate inline-flex items-center gap-1 text-ok" title={quote ? `From the page: “${quote}”` : undefined}>
      <CircleCheck className="size-3" aria-hidden="true" /> On the page
    </span>
  ) : (
    <span className="plate text-muted-foreground" title="Inferred by AI; not found verbatim on the page">Inferred</span>
  );
}

/** An empty state: a cairn waiting for its first stone. */
export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Reveal now className="flex flex-col items-start gap-5 border-y py-14 sm:flex-row sm:items-end sm:gap-10 sm:py-20">
      <svg viewBox="0 0 64 64" className="size-16 shrink-0 text-muted-foreground/45" aria-hidden="true">
        <ellipse cx="32" cy="55" rx="24" ry="6" fill="currentColor" />
        <motion.ellipse cx="32" cy="42" rx="15" ry="5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4"
          animate={{ opacity: [0.35, 1, 0.35] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} />
      </svg>
      <div className="max-w-xl">
        <p className="t-2">{title}</p>
        {children && <div className="mt-2 text-muted-foreground">{children}</div>}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </Reveal>
  );
}

/**
 * Every page's head: a condensed title that rises out of its baseline, an optional live count, a quiet
 * line, actions on the right, then optional route tabs, then a drawn hairline.
 */
export function PageHeader({ title, count, description, actions, tabs }: {
  title: string;
  count?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  tabs?: React.ReactNode;
}) {
  return (
    <header className="mb-8 sm:mb-12">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0 max-w-4xl">
          <h1 className="t-1 flex flex-wrap items-start gap-x-4 break-words">
            <MaskText text={title} />
            {count !== undefined && <span className="plate mt-[0.35em] text-muted-foreground">{count}</span>}
          </h1>
          {description && <Reveal now i={2} className="mt-4 max-w-[62ch] text-muted-foreground">{description}</Reveal>}
        </div>
        {actions && <Reveal now i={3} className="flex flex-wrap items-center gap-2">{actions}</Reveal>}
      </div>
      {tabs && <Reveal now i={3} className="mt-7">{tabs}</Reveal>}
      <Hairline className={tabs ? "" : "mt-7 sm:mt-9"} />
    </header>
  );
}

/** Section heading: a condensed title and an optional aside, drawn in as it scrolls into view. */
export function SectionHead({ id, title, aside, className }: { id?: string; title: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-5", className)}>
      <Hairline className="mb-4" />
      <Reveal className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="t-2">{title}</h2>
        {aside && <div className="text-sm text-muted-foreground">{aside}</div>}
      </Reveal>
    </div>
  );
}

/**
 * Tabs that are routes (or query states): a hover plate follows the pointer, the blaze sits on the
 * current one, both travel with a spring.
 */
export function RouteTabs({ items, label }: { items: { href: string; label: string; active?: boolean }[]; label: string }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const id = useId();
  const [hover, setHover] = useState<string | null>(null);
  const here = `${pathname}${sp.size ? `?${sp}` : ""}`;
  return (
    <LayoutGroup id={id}>
      <nav aria-label={label} className="-mx-2 flex overflow-x-auto [scrollbar-width:none]" onPointerLeave={() => setHover(null)}>
        {items.map((t) => {
          const on = t.active ?? here === t.href;
          return (
            <NextLink key={t.href} href={t.href} aria-current={on ? "page" : undefined} onPointerEnter={() => setHover(t.href)}
              className={cn("relative flex h-11 shrink-0 items-center gap-2 px-3 text-sm transition-colors duration-200",
                on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              <AnimatePresence>
                {hover === t.href && (
                  <motion.span layoutId="tab-hover" className="absolute inset-x-0 inset-y-1.5 -z-10 rounded-md bg-accent"
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={spring.ui} />
                )}
              </AnimatePresence>
              {on && <motion.span layoutId="tab-blaze" className="blaze absolute bottom-0 left-3 h-[3px] w-[calc(100%-1.5rem)]" transition={spring.ui} />}
              <span className={cn(on && "font-semibold")}>{t.label}</span>
            </NextLink>
          );
        })}
      </nav>
    </LayoutGroup>
  );
}

/** A quiet text link whose underline draws in. */
export function TextLink({ href, children, className, back = false }: { href: string; children: React.ReactNode; className?: string; back?: boolean }) {
  return (
    <NextLink href={href} transitionTypes={back ? ["nav-back"] : undefined}
      className={cn("group inline-flex py-1 text-sm text-muted-foreground transition-colors duration-200 hover:text-foreground", className)}>
      <span className="ink-link">{children}</span>
    </NextLink>
  );
}

export function ButtonLink({ href, forward = false, ...props }: React.ComponentProps<typeof Button> & { href: string; forward?: boolean }) {
  return <Button nativeButton={false} render={<NextLink href={href} transitionTypes={forward ? ["nav-forward"] : undefined} />} {...props} />;
}
