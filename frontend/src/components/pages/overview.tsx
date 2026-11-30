"use client";

import { ArrowRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { useAddLinks } from "@/components/app-shell";
import { ButtonLink, Count, SectionHead, TextLink, useMagnetic, vars } from "@/components/bits";
import { CursorChip, LinkRow, OrbCard, useLinkActions } from "@/components/link-views";
import { ICON_SHARE, PreviewOrb, type OrbApi } from "@/components/preview-orb";
import { Terrain } from "@/components/terrain";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, qs } from "@/lib/api";
import { mineral } from "@/lib/format";
import { EASE, gsap, MOTION, ScrollTrigger, SplitText, useGSAP } from "@/lib/gsap";
import {
  GROW, MAX_TILES, PHASE, easeOut, gridFor, orbDiameter, slotFor, smooth, span, tileCount, type Grid,
} from "@/lib/orb-layout";
import type { LinkCard, Stats, Suggestion } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Shelf { name: string; count: number; color: string; href: string; children: string[] }

/** One shelf per category (top seven, then the rest, then the uncategorized), largest first. */
function buildShelves(stats: Stats): Shelf[] {
  const rows: Shelf[] = stats.categories.slice(0, 7).map((c) => ({
    name: c.name, count: c.count, color: mineral(c.name), href: `/links?category=${encodeURIComponent(c.name)}`,
    children: c.children.slice(0, 4).map((x) => x.name),
  }));
  const rest = stats.categories.slice(7);
  if (rest.length) {
    rows.push({ name: "Other categories", count: rest.reduce((n, c) => n + c.count, 0), color: mineral(null), href: "/categories", children: rest.slice(0, 4).map((c) => c.name) });
  }
  const uncategorized = stats.total - stats.categories.reduce((n, c) => n + c.count, 0);
  if (uncategorized > 0) rows.push({ name: "Not yet categorized", count: uncategorized, color: "#b9bcb5", href: "/links", children: [] });
  return rows.sort((a, b) => b.count - a.count);
}

/** orb: the scroll story. still: reduced motion, the orb holds and the cards sit below. flat: no WebGL or too few links. */
type OrbMode = "orb" | "still" | "flat";

function initialMode(total: number): OrbMode {
  if (total < 4 || typeof window === "undefined") return "flat";
  return matchMedia("(prefers-reduced-motion: reduce)").matches ? "still" : "orb";
}

/** Where `el` sits inside `ancestor`, from layout alone (the story moves things with transforms). */
function offsetIn(el: HTMLElement, ancestor: HTMLElement) {
  let x = 0, y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== ancestor) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

/** Height of the phone header that sticks over the page (0 when it is hidden). */
function shellHeader() {
  const h = document.querySelector<HTMLElement>("[data-shell-header]");
  return h && h.offsetParent !== null ? h.offsetHeight : 0;
}

/**
 * Hero and the newest links as one pinned scene. The links gather into a slowly turning orb beside
 * the title; scrolling scatters it into a field that drifts upward, lands the first few tiles on
 * their cards ("Recently added") and sends the rest past the camera, then lets the cards scroll on.
 * Every step is a function of scroll progress, so scrolling back up reverses it.
 */
function OrbStory({ stats }: { stats: Stats }) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<OrbMode>(() => initialMode(stats.total));
  const [grid, setGrid] = useState<Grid | null>(null);
  const [held, setHeld] = useState<LinkCard[] | null>(null);
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const terrain = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const hairline = useRef<HTMLDivElement>(null);
  const headTitle = useRef<HTMLSpanElement>(null);
  const headAside = useRef<HTMLDivElement>(null);
  const gridEl = useRef<HTMLOListElement>(null);
  const orb = useRef<OrbApi | null>(null);
  const pin = useRef<ScrollTrigger | null>(null);
  // Per-frame state, outside React
  const live = useRef({ last: -1, stageH: 0, push: () => {} });
  // Where the story is, for deciding when new links may swap in
  const gate = useRef({ p: 0, mode, pending: null as LinkCard[] | null });

  const { data } = useSWR<{ items: LinkCard[]; total: number }>(`/api/links${qs({ limit: MAX_TILES, sort: "created_desc" })}`, {
    // New links never swap in mid-story: they wait until the orb is gathered again
    onSuccess: (d) => {
      if (gate.current.mode !== "orb" || gate.current.p < 0.01) setHeld(d.items);
      else gate.current.pending = d.items;
    },
  });
  const links = held ?? data?.items ?? [];
  const cards = grid ? links.slice(0, grid.count) : [];
  const story = mode === "orb";

  const status = stats.in_progress > 0
    ? `${stats.in_progress} being read now`
    : stats.failed + stats.needs_review > 0 ? `${stats.failed + stats.needs_review} need a look` : "all read and filed";
  const line = stats.favorites ? `${stats.favorites} favorite${stats.favorites === 1 ? "" : "s"}, ${status}.` : `${status[0].toUpperCase()}${status.slice(1)}.`;
  const title = `${stats.total.toLocaleString()} links,`;

  // Grid from the content width and the height left under the heading (the story needs every card on one screen)
  const measure = useCallback(() => {
    const st = stage.current, ge = gridEl.current;
    if (!st || !ge) return;
    const stageH = st.clientHeight;
    live.current.stageH = stageH;
    const inStage = gate.current.mode === "orb";
    const avail = inStage ? stageH - offsetIn(ge, st).y - 16 : Infinity;
    const g = gridFor(ge.clientWidth, avail);
    setGrid((prev) => (prev && prev.cols === g.cols && prev.rows === g.rows && Math.abs(prev.cardW - g.cardW) < 0.01 ? prev : g));
  }, []);

  // Hand the scene the stage, the orb's box and every card picture's rect, all from layout
  const pushLayout = useCallback(() => {
    const st = stage.current, ge = gridEl.current, an = anchor.current, api = orb.current;
    if (!st || !ge || !an || !api || !grid) return;
    const stageW = st.clientWidth, stageH = st.clientHeight;
    const g0 = offsetIn(ge, st), a0 = offsetIn(an, st);
    const d = orbDiameter({ w: an.offsetWidth, h: an.offsetHeight }, stageH, matchMedia("(min-width: 1024px)").matches);
    const n = gate.current.mode === "orb" ? Math.min(grid.count, links.length) : 0;
    api.setLayout({
      stageW, stageH, cardW: grid.cardW,
      orb: { x: a0.x + an.offsetWidth / 2, y: a0.y + an.offsetHeight / 2, d },
      slots: Array.from({ length: n }, (_, i) => {
        const s = slotFor(i, grid);
        return { ...s, x: g0.x + s.x, y: g0.y + s.y };
      }),
      tiles: tileCount(d, grid.cardW / GROW),
    });
  }, [grid, links.length]);

  useEffect(() => { gate.current.mode = mode; }, [mode]);

  useLayoutEffect(() => {
    const s = live.current;
    s.push = pushLayout;
    s.last = -1; // new cards: re-apply the current frame's styles
    pushLayout();
  }, [pushLayout, cards.length, mode]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(() => { measure(); live.current.push(); });
    if (stage.current) ro.observe(stage.current);
    if (gridEl.current) ro.observe(gridEl.current);
    return () => ro.disconnect();
  }, [measure, mode]);

  // Everything outside the canvas follows the same eased progress the scene draws with
  const onFrame = useCallback((p: number) => {
    const g = gate.current;
    g.p = p;
    if (g.pending && p < 0.01) {
      const next = g.pending;
      g.pending = null;
      setHeld(next);
    }
    const s = live.current;
    if (g.mode !== "orb" || Math.abs(p - s.last) < 1e-4) return;
    s.last = p;
    const hp = span(p, PHASE.scatter[0], PHASE.scatter[1]);
    const ho = 1 - smooth(span(hp, 0.2, 0.8));
    if (hero.current) {
      // The hero rises out a little faster than the scroll would carry it
      hero.current.style.transform = `translate3d(0, ${(-hp * s.stageH * 0.7).toFixed(1)}px, 0)`;
      hero.current.style.opacity = ho.toFixed(3);
      hero.current.style.visibility = ho < 0.01 ? "hidden" : "";
    }
    if (terrain.current) terrain.current.style.opacity = (1 - smooth(span(hp, 0, 0.6))).toFixed(3);
    const h = easeOut(span(p, 0.56, 0.78));
    if (hairline.current) hairline.current.style.transform = `scaleX(${h.toFixed(4)})`;
    if (headTitle.current) headTitle.current.style.transform = `translateY(${((1 - h) * 110).toFixed(1)}%)`;
    if (headAside.current) headAside.current.style.opacity = span(p, 0.66, 0.8).toFixed(3);
    // Pictures fade in over their tiles (the scene drops a tile once its picture is opaque)
    const f = span(p, PHASE.handoff[0], PHASE.handoff[1]).toFixed(3);
    const dk = deck.current;
    if (!dk) return;
    dk.querySelectorAll<HTMLElement>("[data-orb-frame]").forEach((el) => { el.style.opacity = f; });
    dk.querySelectorAll<HTMLElement>("[data-orb-text]").forEach((el, i) => {
      const a = PHASE.text[0] + Math.min(i, 11) * 0.003;
      const t = easeOut(span(p, a, a + 0.05));
      el.style.opacity = t.toFixed(3);
      el.style.transform = t >= 1 ? "" : `translateY(${((1 - t) * 10).toFixed(1)}px)`;
    });
    dk.toggleAttribute("data-live", p >= PHASE.text[1]);
  }, []);

  // Leaving the story (WebGL lost): drop every style the frames wrote
  useEffect(() => {
    if (mode === "orb") return;
    for (const el of [hero.current, terrain.current, hairline.current, headTitle.current, headAside.current]) el?.removeAttribute("style");
  }, [mode]);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION.ok, () => {
      const split = SplitText.create("[data-hero-title]", { type: "words,chars", mask: "words" });
      gsap.timeline({ defaults: { ease: EASE.out } })
        .from(split.chars, { yPercent: 115, duration: 1.2, stagger: 0.028 })
        .from("[data-hero-line]", { yPercent: 110, duration: 1 }, 0.25)
        .from("[data-hero-search]", { y: 24, opacity: 0, duration: 1 }, 0.45)
        .from("[data-hero-hint]", { opacity: 0, duration: 0.8 }, 0.7);
      return () => split.revert();
    });
  }, { scope: root, dependencies: [title], revertOnUpdate: true });

  useGSAP(() => {
    if (mode !== "orb" || !stage.current) return;
    const el = stage.current;
    const st = ScrollTrigger.create({
      trigger: el, pin: true, pinSpacing: true, anticipatePin: 1, invalidateOnRefresh: true, refreshPriority: 1,
      start: () => `top top+=${shellHeader()}`,
      end: () => `+=${Math.round(el.offsetHeight * (innerWidth < 768 ? 1.2 : 1.5))}`,
      onUpdate: (s) => orb.current?.setProgress(s.progress),
      onRefresh: (s) => orb.current?.setProgress(s.progress),
    });
    pin.current = st;
    // As the cards scroll away, their columns part a little (3–4 columns only)
    ScrollTrigger.create({
      trigger: el, start: () => st.end, end: () => st.end + el.offsetHeight, invalidateOnRefresh: true,
      onUpdate: (s) => {
        const items = gsap.utils.toArray<HTMLElement>("[data-orb-card]", el);
        const cols = Number(el.dataset.cols) || 2;
        items.forEach((li, i) => {
          const k = cols < 3 ? 0 : [0, 1, 0.35, 1.3][i % cols];
          li.style.transform = k ? `translate3d(0, ${(-s.progress * 64 * k).toFixed(1)}px, 0)` : "";
        });
      },
    });
    ScrollTrigger.refresh();
    return () => { pin.current = null; };
  }, { dependencies: [mode], revertOnUpdate: true });

  const deckEl = (
    <div ref={deck} data-deck
      onFocus={() => { const st = pin.current; if (st && gate.current.p < PHASE.text[1]) window.scrollTo({ top: st.end, behavior: "instant" }); }}
      className={story
        ? "pointer-events-none absolute inset-x-0 top-[8%] px-5 data-live:pointer-events-auto sm:px-10 lg:px-14"
        : "relative px-5 pt-8 sm:px-10 lg:px-14"}>
      <div className="mb-5">
        <div ref={hairline} className="mb-4 h-px origin-left bg-border" style={story ? { transform: "scaleX(0)" } : undefined} />
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="recent-h" className="title-md overflow-clip pb-[0.08em]">
            <span ref={headTitle} className="inline-block" style={story ? { transform: "translateY(110%)" } : undefined}>Recently added</span>
          </h2>
          <div ref={headAside} className="text-sm text-muted-foreground" style={story ? { opacity: 0 } : undefined}>
            <TextLink href="/links">All links</TextLink>
          </div>
        </div>
      </div>
      <ol ref={gridEl} aria-labelledby="recent-h" className="grid"
        style={grid ? { gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`, columnGap: grid.gap, rowGap: grid.gap } : undefined}>
        {grid && cards.map((l) => (
          <li key={l.id} data-orb-card>
            <OrbCard link={l} compact={grid.compact} iconSize={Math.round(grid.cardW * ICON_SHARE)} hidden={story} />
          </li>
        ))}
      </ol>
      <CursorChip />
    </div>
  );

  return (
    <section ref={root} aria-labelledby="library-h" className="relative isolate -mx-5 -mt-8 sm:-mx-10 sm:-mt-12 lg:-mx-14">
      <div ref={stage} data-cols={grid?.cols}
        className={cn("relative overflow-hidden", mode === "flat" ? "lg:min-h-[62svh]" : "h-[calc(100svh-3.5rem)] md:h-svh")}>
        <div ref={terrain} aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-svh [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
          <Terrain />
        </div>
        {mode !== "flat" && (
          <PreviewOrb links={links} dark={resolvedTheme === "dark"} still={mode === "still"} apiRef={orb} onFrame={onFrame}
            onFail={() => setMode("flat")}
            className="absolute inset-0 lg:[mask-image:linear-gradient(to_right,transparent,black_40px,black_calc(100%-40px),transparent)]" />
        )}
        {/* Phones: title, then the orb under it. Desktop: the orb holds the right column. */}
        <div ref={hero} className={cn("relative flex h-full flex-col px-5 sm:px-10 lg:px-14",
          mode !== "flat" && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-x-10")}>
          <div className="flex min-w-0 flex-col justify-center pt-10 pb-6 lg:pt-0 lg:pb-24">
            <h1 id="library-h" key={title} data-hero-title className="title-xl text-[clamp(3.4rem,2rem+5vw,7rem)]">
              {stats.total.toLocaleString()} <em className="text-muted-foreground">links,</em>
            </h1>
            <p className="display mt-2 overflow-clip pb-[0.08em] text-[clamp(1.6rem,1.1rem+1.6vw,2.8rem)]"><span data-hero-line className="inline-block">{line}</span></p>
            <form role="search" data-hero-search className="group/search relative mt-10 max-w-2xl sm:mt-14"
              onSubmit={(e) => { e.preventDefault(); router.push(`/search?q=${encodeURIComponent(q)}`); }}>
              <Search className="pointer-events-none absolute top-1/2 left-0 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your library by describing what you need"
                placeholder="Describe what you need"
                className="h-16 w-full border-0 border-b border-foreground/25 bg-transparent pr-12 pl-9 font-serif text-[1.35rem] caret-lichen outline-none transition-colors duration-200 placeholder:text-muted-foreground/75 hover:border-foreground/50 focus:border-foreground focus-visible:outline-none sm:text-[1.6rem] lg:text-[1.35rem] xl:text-[1.6rem]" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-px w-full origin-left scale-x-0 bg-lichen transition-transform duration-500 ease-(--ease-out) group-focus-within/search:scale-x-100" />
              <button type="submit" aria-label="Search"
                className="press absolute top-1/2 right-0 grid size-11 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground">
                <ArrowRight className="size-5" />
              </button>
            </form>
            <p data-hero-hint className="mt-5 hidden text-sm text-muted-foreground sm:block">
              <kbd className="mr-1 rounded-[3px] border px-1.5 py-0.5">Ctrl K</kbd> searches from anywhere,
              <kbd className="mx-1 rounded-[3px] border px-1.5 py-0.5">N</kbd> adds links.
            </p>
          </div>
          {/* The orb's box: measured, never painted */}
          <div ref={anchor} aria-hidden="true" className={cn("min-h-0 flex-1", mode === "flat" && "hidden")} />
        </div>
        {story && deckEl}
      </div>
      {!story && deckEl}
    </section>
  );
}

/** The queue as a ledger: what is moving, what needs you. */
function Ledger({ stats }: { stats: Stats }) {
  const { refresh } = useLinkActions();
  const done = stats.total - stats.in_progress;
  async function retryAll() {
    const r = await api<{ queued: number }>("/api/links/retry-failed", { method: "POST" });
    toast.success(`Retrying ${r.queued} link${r.queued === 1 ? "" : "s"}.`);
    refresh();
  }
  const cells: [string, number, string | null, string?][] = [
    ["Ready", stats.completed, "/links"],
    ["Needs review", stats.needs_review, "/links?status=NEEDS_REVIEW"],
    ["Blocked", stats.blocked, "/links?status=BLOCKED"],
    ["Failed", stats.failed, "/links?status=FAILED", "text-destructive"],
  ];
  return (
    <section aria-labelledby="queue-h">
      <SectionHead id="queue-h" title="The queue" />
      <dl className="grid grid-cols-2 border-t sm:grid-cols-4">
        {cells.map(([label, value, href, tone]) => (
          <div key={label} className="border-b py-6 pr-4 odd:border-r sm:border-r sm:pl-5 sm:first:pl-0 sm:last:border-r-0 sm:odd:border-r [&:nth-child(even)]:pl-4 sm:[&:nth-child(even)]:pl-5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className={value && tone ? tone : undefined}>
              {value && href ? (
                <Link href={href} className="group inline-block"><Count value={value} className="display ink-link text-[clamp(2.6rem,2rem+2vw,4rem)] leading-none tabular-nums" /></Link>
              ) : <Count value={value} className="display text-[clamp(2.6rem,2rem+2vw,4rem)] leading-none text-muted-foreground tabular-nums" />}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          {stats.in_progress > 0 ? (
            <>
              <p className="text-sm text-muted-foreground">{stats.in_progress} {stats.in_progress === 1 ? "link is" : "links are"} being read and analyzed.</p>
              <div className="mt-3 h-px max-w-md overflow-hidden bg-border" role="progressbar"
                aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={done} aria-label="Links processed">
                <div className="h-full origin-left bg-lichen transition-transform duration-700 ease-(--ease-out)"
                  style={{ transform: `scaleX(${done / Math.max(1, stats.total)})` }} />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing waiting. {stats.ai.configured
                ? <>Analysis by {stats.ai.provider}, {stats.ai.fast_model}.</>
                : <>No AI provider set, so summaries come from page metadata. <Link href="/settings" className="underline underline-offset-2 hover:text-foreground">Set one up</Link></>}
            </p>
          )}
        </div>
        {stats.failed > 0 && <Button variant="outline" size="sm" onClick={retryAll}>Retry failed links</Button>}
      </div>
    </section>
  );
}

function Suggestions({ items }: { items: Suggestion[] }) {
  const router = useRouter();
  const { refresh } = useLinkActions();
  if (!items.length) return null;
  async function createSmart(s: Suggestion) {
    const c = await api<{ id: string }>("/api/collections", { method: "POST", json: { name: s.name, rules: s.rules } });
    toast.success(`Created the “${s.name}” collection.`);
    refresh();
    router.push(`/collections/${c.id}`);
  }
  return (
    <section aria-labelledby="suggest-h">
      <SectionHead id="suggest-h" title="Worth a look" />
      <ul className="divide-y border-b">
        {items.map((s) => (
          <li key={s.type + (s.name ?? "")} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <span className="min-w-0 flex-1 font-serif text-lg">{s.message}</span>
            {s.type === "smart_collection" && <Button size="sm" variant="outline" onClick={() => createSmart(s)}>Create collection</Button>}
            {s.type === "duplicates" && <ButtonLink size="sm" variant="outline" href="/links?duplicates=1">Review duplicates</ButtonLink>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The library's composition as a row of posters, one per category, that moves sideways while you
 * scroll down (desktop, pinned); a swipeable row on phones. Type only: the count, the name, the
 * category's share of the library as a bar, and what is mostly in it. Each count runs up and each
 * bar draws as its poster arrives.
 *
 * Posters are 3:4. With 900px of content or more, two and a half show at once (the cut-off one
 * invites the scroll); from 600px, two; below that, one at 76% of the content width. Gaps match the
 * orb's card grid (32/24/16).
 */
function CategoryStrip({ stats }: { stats: Stats }) {
  const shelves = buildShelves(stats);
  const root = useRef<HTMLElement>(null);
  const total = Math.max(1, stats.total);

  useGSAP(() => {
    const el = root.current!;
    const viewport = el.querySelector<HTMLElement>("[data-viewport]")!;
    const track = el.querySelector<HTMLElement>("[data-track]")!;
    const bar = el.querySelector<HTMLElement>("[data-progress]");
    const posters = gsap.utils.toArray<HTMLElement>("[data-poster]", track);
    // Count up and draw the bar once, when the poster arrives
    const tally = (poster: HTMLElement, trigger: ScrollTrigger.Vars) => {
      const num = poster.querySelector<HTMLElement>("[data-num]")!;
      const share = poster.querySelector<HTMLElement>("[data-share]")!;
      const value = Number(num.dataset.num), o = { n: 0 };
      const show = () => { num.textContent = Math.round(o.n).toLocaleString(); };
      show();
      gsap.timeline({ scrollTrigger: { ...trigger, once: true } })
        .to(o, { n: value, duration: 1.4, ease: "power3.out", onUpdate: show }, 0)
        .fromTo(share, { scaleX: 0 }, { scaleX: Number(share.dataset.share), duration: 1.2, ease: EASE.out }, 0.1);
      return () => { num.textContent = value.toLocaleString(); };
    };
    const mm = gsap.matchMedia();
    mm.add(MOTION.desktop, () => {
      // The row starts after the viewport's left padding (which only exists to move the clip edge out to the sidebar line)
      const distance = () => Math.max(0, track.scrollWidth - (viewport.clientWidth - parseFloat(getComputedStyle(viewport).paddingLeft)));
      let tween: gsap.core.Tween | undefined;
      if (distance() >= 40) {
        tween = gsap.to(track, {
          x: () => -distance(), ease: "none",
          scrollTrigger: {
            // pinSpacing must be explicit: GSAP turns it off when the parent is a flex column (the overview is one)
            trigger: el, start: "top top", end: () => `+=${distance()}`, pin: true, pinSpacing: true, scrub: 0.7, invalidateOnRefresh: true,
            onUpdate: (s) => { if (bar) bar.style.transform = `scaleX(${s.progress})`; },
          },
        });
      }
      // Posters already showing when the row arrives count as the section scrolls in; the rest as they slide in
      const shown = viewport.clientWidth - parseFloat(getComputedStyle(viewport).paddingLeft);
      const undo = posters.map((p) => tally(p, tween && p.offsetLeft >= shown
        ? { trigger: p, containerAnimation: tween, start: "left right" }
        : { trigger: track, start: "top 88%" }));
      return () => undo.forEach((u) => u());
    });
    // Phones and tablets swipe the row themselves, so every poster counts as the section arrives
    mm.add(`${MOTION.ok} and (max-width: 1023px)`, () => {
      const undo = posters.map((p) => tally(p, { trigger: track, start: "top 88%" }));
      return () => undo.forEach((u) => u());
    });
  }, { scope: root, dependencies: [shelves.map((s) => `${s.name}:${s.count}`).join("|")], revertOnUpdate: true });

  if (!shelves.length) return null;
  return (
    <section ref={root} aria-labelledby="shelves-h" className="@container flex flex-col justify-center py-10 lg:min-h-svh lg:py-0">
      <SectionHead id="shelves-h" title="What you have collected" aside={<TextLink href="/categories">All categories</TextLink>} />
      {/* Desktop: clipped at the sidebar line and the window edge (a pinned section escapes the page's own clipping) */}
      <div data-viewport className="-mx-5 overflow-x-auto px-5 pb-4 [scrollbar-width:none] sm:-mx-10 sm:px-10 lg:-mx-14 lg:overflow-x-clip lg:pr-0 lg:pl-14">
        <ol data-track className="flex w-max snap-x snap-mandatory gap-4 pr-5 @min-[600px]:gap-6 @min-[900px]:gap-8 lg:pr-[12vw]">
          {shelves.map((s) => {
            const share = s.count / total;
            return (
              <li key={s.name} data-poster
                className="w-[76cqw] shrink-0 snap-start @min-[600px]:w-[calc((100cqw-24px)/2)] @min-[900px]:w-[calc((100cqw-64px)/2.5)]">
                <Link href={s.href} data-cursor="Open"
                  className="group lift @container/poster flex aspect-[3/4] flex-col rounded-lg p-5 @min-[900px]:p-7 shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_9%,transparent)] outline-offset-4"
                  style={{ background: `color-mix(in oklab, ${s.color} 12%, var(--card))` }}>
                  <span className="flex items-center gap-2.5 text-sm text-muted-foreground">
                    <span className="stone inline-block h-3 w-5 shrink-0" style={{ background: s.color }} aria-hidden="true" />
                    {Math.round(share * 100)}% of your library
                  </span>
                  <span className="mt-auto block">
                    <span className="display block text-[30cqw] leading-[0.9] tabular-nums">
                      <span data-num={s.count} aria-hidden="true">{s.count.toLocaleString()}</span>
                      <span className="sr-only">{s.count.toLocaleString()} links in</span>
                    </span>
                    <span className="display mt-2 block text-[9.5cqw] leading-[1.02] text-balance"><span className="ink-link">{s.name}</span></span>
                    <span className="mt-5 block h-[3px] overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                      <span data-share={share} className="block h-full origin-left" style={{ background: s.color, transform: `scaleX(${share})` }} />
                    </span>
                    <span className="mt-3 line-clamp-2 min-h-[2lh] text-sm text-muted-foreground">
                      {s.children.length > 0 ? `Mostly ${s.children.join(", ").toLowerCase()}` : " "}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="mt-6 hidden h-px max-w-xs overflow-hidden bg-border lg:block" aria-hidden="true">
        <div data-progress className="h-full origin-left scale-x-0 bg-lichen" />
      </div>
      <CursorChip />
    </section>
  );
}

/** Tags set large, drifting in two directions as the page scrolls (only with scroll, never on its own). */
function TagDrift({ tags }: { tags: Stats["top_tags"] }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION.ok, () => {
      const rows = gsap.utils.toArray<HTMLElement>("[data-drift]");
      rows.forEach((row, i) => gsap.fromTo(row, { xPercent: i % 2 ? -28 : 0 }, {
        xPercent: i % 2 ? 0 : -28, ease: "none",
        scrollTrigger: { trigger: root.current, start: "top bottom", end: "bottom top", scrub: 0.6 },
      }));
    });
  }, { scope: root, dependencies: [tags.length] });
  if (!tags.length) return null;
  const half = Math.ceil(tags.length / 2);
  const rows = [tags.slice(0, half), tags.slice(half).length ? tags.slice(half) : tags];
  // Enough copies to cover the drift; only the first copy is reachable by keyboard and screen readers
  const copies = (row: typeof tags) => Math.max(2, Math.ceil(14 / Math.max(1, row.length)));
  return (
    <section ref={root} aria-labelledby="tags-h" className="-mx-5 overflow-hidden py-6 sm:-mx-10 lg:-mx-14">
      <div className="px-5 sm:px-10 lg:px-14">
        <SectionHead id="tags-h" title="Most used tags" aside={<TextLink href="/tags">All tags</TextLink>} />
      </div>
      {rows.map((row, r) => (
        <div key={r} data-drift className="flex w-max gap-10 py-2 whitespace-nowrap lg:gap-16">
          {Array.from({ length: copies(row) }, (_, c) => row.map((t, i) => (
            <Link key={`${c}-${t.name}`} href={`/links?tag=${encodeURIComponent(t.name)}`} tabIndex={c ? -1 : undefined} aria-hidden={c ? true : undefined}
              className={`group display inline-flex items-start text-[clamp(2.6rem,1.6rem+4vw,5.6rem)] leading-[1.05] transition-colors duration-300 hover:text-foreground ${(i + r) % 2 ? "italic text-muted-foreground" : "text-foreground/85"}`}>
              <span className="ink-link">#{t.name}</span>
              <sup className="ml-1.5 font-sans text-sm text-muted-foreground tabular-nums">{t.count}</sup>
            </Link>
          )))}
        </div>
      ))}
    </section>
  );
}

function FirstRun() {
  const openAdd = useAddLinks();
  const magnet = useMagnetic<HTMLButtonElement>();
  return (
    <section aria-labelledby="welcome-h" className="relative isolate -mx-5 -mt-8 min-h-[70vh] px-5 pt-14 pb-16 sm:-mx-10 sm:-mt-12 sm:px-10 sm:pt-24 lg:-mx-14 lg:px-14">
      <div aria-hidden="true" className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">
        <Terrain />
      </div>
      <h1 id="welcome-h" className="title-xl mask-line max-w-4xl"><span>Start a cairn.</span></h1>
      <p className="enter mt-6 max-w-[54ch] text-lg text-muted-foreground" style={vars({ "--d": "160ms" })}>
        Paste a list of links, or import a text, CSV or bookmarks file. Cairn reads each page, writes down what it is for,
        files it, and finds it again when you describe what you need.
      </p>
      <div className="enter mt-9" style={vars({ "--d": "260ms" })}>
        <Button ref={magnet} size="lg" onClick={openAdd}>Add your first links</Button>
      </div>
    </section>
  );
}

export function OverviewPage() {
  const { data: stats } = useSWR<Stats>("/api/stats", { refreshInterval: (d) => (d && d.in_progress > 0 ? 2500 : 0) });

  if (!stats) {
    return (
      <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-24 w-96 max-w-full" />
        <Skeleton className="h-10 w-[28rem] max-w-full" />
        <Skeleton className="mt-6 h-16 w-full max-w-2xl" />
      </div>
    );
  }
  if (stats.total === 0) return <FirstRun />;

  return (
    <div className="flex flex-col gap-20 lg:gap-28">
      <OrbStory stats={stats} />
      <div className="grid gap-16 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-20">
        <Ledger stats={stats} />
        <Suggestions items={stats.suggestions} />
      </div>
      <CategoryStrip stats={stats} />
      {stats.recently_accessed.length > 0 && (
        <section aria-labelledby="opened-h">
          <SectionHead id="opened-h" title="Recently opened" />
          <div className="border-b">
            {stats.recently_accessed.map((l, i) => <LinkRow key={l.id} link={l} index={i} />)}
          </div>
        </section>
      )}
      <TagDrift tags={stats.top_tags} />
    </div>
  );
}
