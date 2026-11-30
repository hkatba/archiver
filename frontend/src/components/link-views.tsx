"use client";

import { GitFork, Star } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState, ViewTransition } from "react";
import { useSWRConfig } from "swr";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { ago, compact, mineral } from "@/lib/format";
import { ease, inView, rise, spring, staggerDelay, step } from "@/lib/motion";
import type { LinkCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Availability, CategoryMark, Favicon, FavoriteStar, StatusTag } from "./bits";

export function useLinkActions() {
  const { mutate } = useSWRConfig();
  const refresh = () => mutate((key) => typeof key === "string" && key.startsWith("/api/"), undefined, { revalidate: true });
  return {
    refresh,
    async toggleFavorite(link: LinkCard) {
      try {
        await api(`/api/links/${link.id}`, { method: "PATCH", json: { is_favorite: !link.is_favorite } });
        await refresh();
      } catch (e) {
        toast.error((e as Error).message);
      }
    },
  };
}

// Cards seen on screen, so a link page can draw its header (and pair the cover morph) before its own data arrives
const seen = new Map<string, LinkCard>();
export const peekLink = (id: string) => seen.get(id);

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

/** A link's picture: its screenshot, or a generated cover (mineral ground, contour rings, initial). */
export function Cover({ link, className, morph = false, eager = false }: { link: LinkCard; className?: string; morph?: boolean; eager?: boolean }) {
  const [broken, setBroken] = useState(false); // an archived file can go missing
  const h = hash(link.id);
  const frame = (
    <div className={cn("frame aspect-[16/10]", className)}>
      {link.thumbnail && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={link.thumbnail} alt="" loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setBroken(true)}
          className="size-full object-cover object-top" />
      ) : (
        <div className="contours relative size-full"
          style={{ backgroundColor: `color-mix(in oklab, ${mineral(link.category)} 24%, var(--card))`, "--cx": `${20 + h * 60}%`, "--cy": `${30 + ((h * 7) % 1) * 50}%` } as React.CSSProperties}>
          <span className="display absolute right-[6%] bottom-[-0.12em] text-[clamp(5rem,12vw,9rem)] leading-none text-foreground/80">
            {(link.name || link.domain).replace(/^www\./, "").charAt(0).toUpperCase()}
          </span>
          <span className="absolute top-3 left-3"><Favicon link={link} size={22} /></span>
        </div>
      )}
    </div>
  );
  return morph ? <ViewTransition name={`cover-${link.id}`} share="morph" default="none">{frame}</ViewTransition> : frame;
}

function GithubStats({ gh }: { gh: NonNullable<LinkCard["github"]> }) {
  return (
    <span className="plate inline-flex items-center gap-2.5 text-muted-foreground">
      {gh.stars !== undefined && <span className="inline-flex items-center gap-0.5"><Star className="size-3" aria-hidden="true" />{compact(gh.stars)}</span>}
      {gh.forks !== undefined && <span className="inline-flex items-center gap-0.5"><GitFork className="size-3" aria-hidden="true" />{compact(gh.forks)}</span>}
      {gh.language && <span>{gh.language}</span>}
    </span>
  );
}

function Meta({ link, tags = 0 }: { link: LinkCard; tags?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <CategoryMark category={link.category} subcategory={link.subcategory} />
      {link.tags.slice(0, tags).map((t) => <span key={t} className="text-xs text-muted-foreground">#{t}</span>)}
      {link.has_free_plan && <span className="plate text-ok">Free plan</span>}
      {link.github && <GithubStats gh={link.github} />}
      <StatusTag status={link.status} detail={link.status_detail} />
      <Availability value={link.availability} />
    </div>
  );
}

/** Lean the picture toward the pointer: sets --px/--py (-0.5…0.5) on the card, read by `.frame > img`. */
const lean = {
  onPointerMove(e: React.PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  },
  onPointerLeave(e: React.PointerEvent<HTMLElement>) {
    e.currentTarget.style.setProperty("--px", "0");
    e.currentTarget.style.setProperty("--py", "0");
  },
};

/** A saved link as a card. `featured` is the lead card: two columns wide. */
export function LinkGridCard({ link, featured = false }: { link: LinkCard; featured?: boolean }) {
  const { toggleFavorite } = useLinkActions();
  seen.set(link.id, link);
  return (
    <Link href={`/links/${link.id}`} transitionTypes={["nav-forward"]} {...lean}
      className="group flex h-full flex-col rounded-lg outline-offset-4">
      <div className={cn("relative", featured && "lg:flex lg:flex-1 lg:flex-col")}>
        <Cover link={link} morph className={featured ? "sm:aspect-[16/8.4] lg:aspect-auto lg:min-h-[340px] lg:flex-1" : undefined} />
        {/* blaze tick: drawn in on hover, "this way" */}
        <span aria-hidden="true" className="absolute top-0 left-4 h-0 w-1.5 rounded-b-[1px] bg-blaze transition-[height] duration-300 ease-(--ease-out) group-hover:h-7 group-focus-visible:h-7" />
      </div>
      <div className={cn("flex flex-col gap-2", featured ? "pt-5" : "flex-1 pt-3.5")}>
        <div className="flex items-start gap-2.5">
          <div className="min-w-0 flex-1">
            <p className={cn("truncate", featured ? "t-2" : "t-3")}><span className="ink-link">{link.name || link.domain}</span></p>
            <p className="plate mt-1 truncate text-muted-foreground">{link.domain}{featured && <> · saved {ago(link.created_at)}</>}</p>
          </div>
          <FavoriteStar on={link.is_favorite} onToggle={() => toggleFavorite(link)} className="-mt-1 -mr-1.5" />
        </div>
        {link.description ? (
          <p className={cn("text-muted-foreground", featured ? "line-clamp-3 max-w-[60ch] text-[1.05rem] text-foreground/80" : "line-clamp-2 text-sm")}>{link.description}</p>
        ) : link.status === "COMPLETED" ? null : (
          <p className="text-sm text-muted-foreground">{link.status_detail || "Waiting to be read and analyzed."}</p>
        )}
        <div className="mt-auto pt-1"><Meta link={link} /></div>
      </div>
    </Link>
  );
}

export function LinkRow({ link, reasons, extra, index = 0, rank, score }: {
  link: LinkCard;
  reasons?: string[];
  extra?: React.ReactNode;
  index?: number;
  /** Search position, shown as a plate */
  rank?: number;
  /** 0…1 relevance, drawn as a short bar */
  score?: number;
}) {
  const { toggleFavorite } = useLinkActions();
  seen.set(link.id, link);
  return (
    <motion.div variants={rise} custom={index} initial="hidden" whileInView="show" viewport={inView}
      className="wipe group relative flex items-start gap-4 border-t px-1 py-4 [--wipe:var(--card)] first:border-t-0 sm:px-3">
      {rank !== undefined ? (
        <span className="plate mt-1 w-6 shrink-0 text-muted-foreground">{String(rank).padStart(2, "0")}</span>
      ) : <span className="mt-0.5"><Favicon link={link} size={20} /></span>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          {rank !== undefined && <span className="self-center"><Favicon link={link} size={16} /></span>}
          <Link href={`/links/${link.id}`} transitionTypes={["nav-forward"]} className="t-3 text-base after:absolute after:inset-0 focus-visible:outline-none">
            <span className="ink-link">{link.name || link.domain}</span>
          </Link>
          <span className="plate text-muted-foreground">{link.domain}</span>
        </div>
        {link.description && <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{link.description}</p>}
        {reasons && reasons.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {reasons.map((r) => (
              <li key={r} className="flex items-center gap-1.5 text-xs text-foreground/80"><span className="blaze h-2.5 w-[3px]" aria-hidden="true" />{r}</li>
            ))}
          </ul>
        )}
        <div className="mt-2"><Meta link={link} tags={4} /></div>
        {score !== undefined && (
          <div className="mt-3 h-[3px] w-32 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Relevance ${Math.round(score * 100)}%`}>
            <motion.div className="h-full origin-left bg-blaze" initial={{ scaleX: 0 }} whileInView={{ scaleX: Math.max(0.06, score) }}
              viewport={inView} transition={{ duration: 0.9, ease: ease.out, delay: staggerDelay(index) + 0.2 }} />
          </div>
        )}
      </div>
      <div className="relative z-10 flex shrink-0 items-center gap-2">
        {extra}
        <span className="plate hidden text-muted-foreground sm:inline">{ago(link.created_at)}</span>
        <FavoriteStar on={link.is_favorite} onToggle={() => toggleFavorite(link)} />
      </div>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-md ring-ring group-has-[a:focus-visible]:ring-2" />
    </motion.div>
  );
}

const leave = { opacity: 0, scale: 0.94, transition: { duration: 0.18, ease: ease.in } };

/**
 * Links as a grid or a list. When filters change, cards that stay glide to their new places,
 * leavers shrink away and newcomers rise in; on first load they reveal as they scroll into view.
 */
export function LinkCollection({ links, view, feature = false }: { links: LinkCard[]; view: "grid" | "list"; feature?: boolean }) {
  if (view === "list") {
    return (
      <div className="border-y">
        <AnimatePresence mode="popLayout">
          {links.map((l, i) => (
            <motion.div key={l.id} layout="position" exit={leave} transition={spring.ui}>
              <LinkRow link={l} index={i % step.cap} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      <AnimatePresence mode="popLayout">
        {links.map((l, i) => {
          const featured = feature && i === 0 && links.length > 3;
          return (
            <motion.div key={l.id} layout="position" exit={leave} transition={spring.ui}
              variants={rise} custom={i % 4} initial="hidden" whileInView="show" viewport={inView}
              className={cn(featured && "sm:col-span-2 lg:row-span-2")}>
              <LinkGridCard link={l} featured={featured} />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
