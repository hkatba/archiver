"use client";

import { ArrowRight, RotateCcw } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { useAddLinks } from "@/components/app-shell";
import { ButtonLink, Favicon, SectionHead, TextLink } from "@/components/bits";
import { Cover, LinkRow, useLinkActions } from "@/components/link-views";
import { Magnetic } from "@/components/motion/magnetic";
import { MaskText, Reveal } from "@/components/motion/reveal";
import { RollingNumber } from "@/components/motion/rolling-number";
import { VariableProximity } from "@/components/motion/variable-proximity";
import { VelocityMarquee } from "@/components/motion/velocity-marquee";
import { Skyline } from "@/components/skyline";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { ease, inView, spring } from "@/lib/motion";
import type { LinkCard, Stats } from "@/lib/types";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  "a tool to merge PDF files",
  "make slides for a pitch",
  "debug and test an API",
  "automate a workflow without code",
  "open source design tools",
  "turn a script into a video",
];

const STOP = new Set("a an the to for of and or in on with my i me need want tool tools that can something find help make how app apps website use using some any".split(" "));

/** Words of the query that carry meaning; used for the live preview on the skyline. */
const tokensOf = (q: string) => q.toLowerCase().split(/[^a-z0-9+#.]+/).filter((t) => t.length > 1 && !STOP.has(t));

/** Placeholder that types out example needs, deletes them, and moves on. Static under reduced motion. */
function TypedHint({ paused }: { paused: boolean }) {
  const reduce = useReducedMotion();
  const [text, setText] = useState("");
  useEffect(() => {
    if (reduce || paused) return;
    let ex = 0, i = 0, dir = 1, timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const target = EXAMPLES[ex];
      i += dir;
      setText(target.slice(0, i));
      let wait = dir > 0 ? 55 + Math.random() * 50 : 22;
      if (dir > 0 && i >= target.length) { dir = -1; wait = 1900; }
      else if (dir < 0 && i <= 0) { dir = 1; ex = (ex + 1) % EXAMPLES.length; wait = 380; }
      timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, 900);
    return () => clearTimeout(timer);
  }, [reduce, paused]);
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 flex items-center whitespace-nowrap text-muted-foreground/45">
      {reduce ? EXAMPLES[0] : text}
      <motion.span className="ml-1 inline-block h-[0.8em] w-[0.08em] bg-blaze" animate={{ opacity: [1, 0, 1] }} transition={{ duration: 1, repeat: Infinity, ease: "linear" }} />
    </span>
  );
}

/** The home hero: ask in your own words, watch the library answer before you even press Enter. */
function Hero({ stats, links }: { stats: Stats; links: LinkCard[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const tokens = tokensOf(q);
  const matches = useMemo(() => {
    if (!tokens.length) return null;
    const hit = new Set<string>();
    links.forEach((l) => {
      const hay = [l.name, l.description, l.domain, l.category, l.subcategory, ...l.tags].join(" ").toLowerCase();
      if (tokens.some((t) => hay.includes(t))) hit.add(l.id);
    });
    return hit;
    // tokens is derived from q
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, links]);
  const today = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short" }).format(new Date());

  return (
    <section aria-labelledby="hero-h" className="relative">
      <Reveal now quiet className="plate flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
        <span>{today}</span>
        <span aria-hidden="true" className="h-px w-6 bg-border" />
        <span><RollingNumber value={stats.total} /> links</span>
        {stats.in_progress > 0 && <><span aria-hidden="true" className="h-px w-6 bg-border" /><span className="text-blaze-ink">{stats.in_progress} being read</span></>}
      </Reveal>
      <h1 id="hero-h" className="sr-only">Search your library</h1>

      <form role="search" className="group/q relative mt-6 sm:mt-10"
        onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`); }}>
        <label htmlFor="hero-q" className="t-2 block text-muted-foreground">
          <MaskText text="What do you need?" delay={0.1} />
        </label>
        <div className="t-hero relative mt-2 text-[clamp(2.4rem,0.9rem+6.4vw,7.5rem)] tracking-[-0.03em]">
          {!q && <TypedHint paused={false} />}
          <motion.input id="hero-q" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: ease.out, delay: 0.25 }}
            className="relative w-full bg-transparent pr-16 caret-blaze outline-none" />
          <motion.button type="submit" aria-label="Search by meaning" whileTap={{ scale: 0.92 }}
            className="absolute top-1/2 right-0 grid size-12 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:size-16">
            <ArrowRight className="size-6 sm:size-8" />
          </motion.button>
        </div>
        {/* the underline is the field: it fills with the blaze while you type */}
        <div className="relative h-[2px] bg-foreground/15">
          <motion.div className="absolute inset-0 origin-left bg-blaze" initial={false}
            animate={{ scaleX: focused || q ? 1 : 0 }} transition={{ duration: 0.6, ease: ease.out }} />
        </div>
        <div className="mt-3 flex min-h-6 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <AnimatePresence mode="wait" initial={false}>
            {matches ? (
              <motion.p key="m" aria-live="polite" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                <span className="font-semibold text-foreground">{matches.size}</span> {matches.size === 1 ? "stone lights" : "stones light"} up by keyword.
                Press Enter to search by meaning.
              </motion.p>
            ) : (
              <motion.p key="h" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                Describe the job. Cairn finds the tools you saved for it.
              </motion.p>
            )}
          </AnimatePresence>
          <span className="plate hidden sm:inline">Every stone below is a link you saved</span>
        </div>
      </form>

      <Reveal now i={3} className="mt-10 sm:mt-14">
        <Skyline categories={stats.categories} total={stats.total} links={links} matches={matches} />
      </Reveal>
    </section>
  );
}

const STAGES: [string, string[]][] = [
  ["Queued", ["PENDING", "QUEUED"]],
  ["Reading", ["PROCESSING"]],
  ["Analyzing", ["ENRICHING"]],
  ["Indexing", ["INDEXING"]],
  ["Filed", ["COMPLETED"]],
];

/** Links on their way through the pipeline, stage by stage, updating live. */
function Trail({ stats }: { stats: Stats }) {
  const done = stats.total - stats.in_progress;
  return (
    <section id="trail" aria-labelledby="trail-h" className="scroll-mt-24">
      <SectionHead id="trail-h" title="On the trail" aside={<span>{stats.in_progress} {stats.in_progress === 1 ? "link is" : "links are"} being read and analyzed</span>} />
      <ol className="relative grid grid-cols-5">
        <div aria-hidden="true" className="absolute top-[1.05rem] right-[10%] left-[10%] h-px overflow-hidden bg-border">
          <motion.div className="h-full w-1/3 bg-gradient-to-r from-transparent via-blaze to-transparent"
            animate={{ x: ["-100%", "300%"] }} transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }} />
        </div>
        {STAGES.map(([label, keys]) => {
          const n = keys.reduce((s, k) => s + (stats.by_status[k] ?? 0), 0);
          const live = n > 0 && label !== "Filed";
          return (
            <li key={label} className="relative flex flex-col items-center text-center">
              <span className={cn("relative z-10 grid size-[2.1rem] place-items-center rounded-md border bg-background transition-colors",
                live && "border-blaze")}>
                {live ? <span className="blaze h-3.5 w-1 animate-pulse" /> : <span className="size-1.5 rounded-full bg-muted-foreground/50" />}
              </span>
              <span className="display mt-3 text-[clamp(1.8rem,1.2rem+2vw,3rem)]"><RollingNumber value={n} /></span>
              <span className="plate mt-1 text-muted-foreground">{label}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-8 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Links processed"
        aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={done}>
        <motion.div className="h-full origin-left bg-blaze" initial={{ scaleX: 0 }} animate={{ scaleX: done / Math.max(1, stats.total) }} transition={spring.soft} />
      </div>
    </section>
  );
}

/** A small label that follows the mouse over a region and says what the gesture does. */
function CursorLabel({ label }: { label: string | null }) {
  const x = useMotionValue(-100), y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 40 }), sy = useSpring(y, { stiffness: 500, damping: 40 });
  useEffect(() => {
    const move = (e: PointerEvent) => { x.set(e.clientX); y.set(e.clientY); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [x, y]);
  return (
    <AnimatePresence>
      {label && (
        <motion.div aria-hidden="true" style={{ x: sx, y: sy }}
          initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={spring.settle}
          className="pointer-events-none fixed top-0 left-0 z-50 -mt-7 -ml-7 grid size-14 place-items-center rounded-full bg-blaze text-[0.75rem] font-semibold text-[#11120f]">
          {label}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Recently added: a strip you drag sideways with a mouse (with momentum), or swipe on touch. */
function RecentGallery({ links }: { links: LinkCard[] }) {
  const viewport = useRef<HTMLDivElement>(null);
  const fine = useMedia("(pointer: fine)");
  const reduce = useReducedMotion();
  const dragged = useRef(false);
  const [over, setOver] = useState(false);
  const drag = fine && !reduce;

  const cards = links.map((l, i) => (
    <motion.li key={l.id} className="w-[78vw] shrink-0 snap-start sm:w-[44vw] lg:w-[min(30vw,440px)]"
      initial={{ opacity: 0, x: 60 }} whileInView={{ opacity: 1, x: 0 }} viewport={inView}
      transition={{ duration: 0.8, ease: ease.out, delay: Math.min(i, 5) * 0.07 }}>
      <Link href={`/links/${l.id}`} transitionTypes={["nav-forward"]} draggable={false}
        onClickCapture={(e) => { if (dragged.current) e.preventDefault(); }}
        className="group block outline-offset-4">
        <Cover link={l} morph className="aspect-[4/3]" />
        <div className="mt-4 flex items-baseline gap-4">
          <span className="plate text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
          <div className="min-w-0 flex-1">
            <p className="t-2 truncate"><span className="ink-link">{l.name || l.domain}</span></p>
            <p className="plate mt-1.5 flex items-center gap-2 text-muted-foreground">
              <Favicon link={l} size={14} /> <span className="truncate">{l.domain}</span> · {ago(l.created_at)}
            </p>
            {l.description && <p className="mt-2 line-clamp-2 text-sm text-foreground/75">{l.description}</p>}
          </div>
        </div>
      </Link>
    </motion.li>
  ));

  return (
    <section aria-labelledby="recent-h">
      <SectionHead id="recent-h" title="Recently added" aside={<TextLink href="/links">Whole library</TextLink>} />
      {drag ? (
        <div ref={viewport} className="-mr-4 overflow-hidden sm:-mr-8 lg:-mr-12" onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
          <motion.ul drag="x" dragConstraints={viewport} dragElastic={0.08} dragTransition={{ power: 0.25, timeConstant: 260 }}
            onDragStart={() => { dragged.current = true; }}
            onDragEnd={() => { setTimeout(() => { dragged.current = false; }, 0); }}
            className="flex w-max cursor-grab gap-8 pr-12 active:cursor-grabbing">
            {cards}
          </motion.ul>
          <CursorLabel label={over ? "Drag" : null} />
        </div>
      ) : (
        <ul className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:-mx-8 sm:px-8">{cards}</ul>
      )}
    </section>
  );
}

function Attention({ stats }: { stats: Stats }) {
  const router = useRouter();
  const { refresh } = useLinkActions();
  async function retryAll() {
    const r = await api<{ queued: number }>("/api/links/retry-failed", { method: "POST" });
    toast.success(`Retrying ${r.queued} link${r.queued === 1 ? "" : "s"}.`);
    refresh();
  }
  async function createSmart(name: string, rules: unknown) {
    const c = await api<{ id: string }>("/api/collections", { method: "POST", json: { name, rules } });
    toast.success(`Created the “${name}” collection.`);
    refresh();
    router.push(`/collections/${c.id}`);
  }
  const rows: [string, number, string, string?][] = [
    ["Failed", stats.failed, "/links?status=FAILED", "text-destructive"],
    ["Needs review", stats.needs_review, "/links?status=NEEDS_REVIEW", "text-warn"],
    ["Blocked by the site", stats.blocked, "/links?status=BLOCKED"],
  ];
  const open = rows.filter(([, n]) => n > 0);
  return (
    <section aria-labelledby="att-h">
      <SectionHead id="att-h" title="Needs a look" />
      {open.length === 0 && stats.suggestions.length === 0 ? (
        <Reveal className="text-muted-foreground">
          Nothing needs you. {stats.completed.toLocaleString()} links are read and filed.{" "}
          {stats.ai.configured ? `Analysis by ${stats.ai.provider}, ${stats.ai.fast_model}.` : <>No AI provider is set, so summaries come from page metadata. <Link href="/settings" className="underline decoration-blaze underline-offset-4">Set one up</Link>.</>}
        </Reveal>
      ) : (
        <ul className="border-b">
          {open.map(([label, n, href, tone], i) => (
            <Reveal key={label} i={i} className="border-t">
              <Link href={href} className="group flex items-baseline justify-between gap-4 py-4">
                <span className="ink-link">{label}</span>
                <span className={cn("display text-3xl", tone)}><RollingNumber value={n} /></span>
              </Link>
            </Reveal>
          ))}
          {stats.suggestions.map((s, i) => (
            <Reveal key={s.type + (s.name ?? "")} i={open.length + i} className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
              <span className="min-w-0 flex-1">{s.message}</span>
              {s.type === "smart_collection" && <Button size="sm" variant="outline" onClick={() => createSmart(s.name!, s.rules)}>Create collection</Button>}
              {s.type === "duplicates" && <ButtonLink size="sm" variant="outline" href="/links?duplicates=1">Review duplicates</ButtonLink>}
            </Reveal>
          ))}
        </ul>
      )}
      {stats.failed > 0 && <Button variant="outline" size="sm" onClick={retryAll} className="mt-5"><RotateCcw /> Retry failed links</Button>}
    </section>
  );
}

function TagRiver({ tags }: { tags: Stats["top_tags"] }) {
  if (tags.length < 4) return null;
  const half = Math.ceil(tags.length / 2);
  const rows = [tags.slice(0, half), tags.slice(half)];
  return (
    <section aria-labelledby="tags-h" className="-mx-4 sm:-mx-8 lg:-mx-12">
      <div className="px-4 sm:px-8 lg:px-12"><SectionHead id="tags-h" title="What you collect" aside={<TextLink href="/tags">Every tag</TextLink>} /></div>
      {rows.map((row, r) => (
        <VelocityMarquee key={r} speed={r ? -1.6 : 2} className="gap-10 py-1 pr-10 lg:gap-14 lg:pr-14">
          {row.map((t, i) => (
            <Link key={t.name} href={`/links?tag=${encodeURIComponent(t.name)}`}
              className={cn("t-1 group inline-flex items-start whitespace-nowrap text-[clamp(2.4rem,1.4rem+4vw,5.5rem)] transition-colors duration-300 hover:text-blaze-ink",
                (i + r) % 2 ? "text-muted-foreground/70" : "text-foreground")}>
              #{t.name}
              <span className="plate mt-2 ml-1.5 text-muted-foreground">{t.count}</span>
            </Link>
          ))}
        </VelocityMarquee>
      ))}
    </section>
  );
}

function FirstRun() {
  const openAdd = useAddLinks();
  return (
    <section aria-labelledby="welcome-h" className="flex min-h-[70vh] flex-col justify-center py-10">
      <p className="plate text-muted-foreground">An empty library</p>
      <h1 id="welcome-h" className="t-hero mt-4">
        <VariableProximity text="Start a cairn." />
      </h1>
      <Reveal now i={2} className="mt-8 max-w-[52ch] text-lg text-muted-foreground">
        Paste a list of links, or import a text, CSV or bookmarks file. Cairn reads each page, writes down what it is for,
        files it, and finds it again when you describe what you need.
      </Reveal>
      <Reveal now i={3} className="mt-10">
        <Magnetic><Button size="lg" variant="accent" onClick={openAdd}>Add your first links</Button></Magnetic>
      </Reveal>
      <ol className="mt-16 grid max-w-3xl gap-8 border-t pt-8 sm:grid-cols-3">
        {[["Paste", "One URL or hundreds, any format."], ["Read", "Each page is opened, archived and summarized."], ["Find", "Describe the job; get the tool you saved."]].map(([t, d], i) => (
          <Reveal key={t} now i={4 + i}>
            <span className="plate text-blaze-ink">Step {i + 1}</span>
            <p className="t-2 mt-2">{t}</p>
            <p className="mt-1 text-sm text-muted-foreground">{d}</p>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="sheen h-3 w-56 rounded-sm" />
      <div className="sheen h-8 w-64 rounded-sm" />
      <div className="sheen h-24 w-full max-w-4xl rounded-sm" />
      <div className="sheen mt-8 h-[clamp(220px,40vh,420px)] w-full rounded-sm opacity-60" />
    </div>
  );
}

export function OverviewPage() {
  const { data: stats } = useSWR<Stats>("/api/stats", { refreshInterval: (d) => (d && d.in_progress > 0 ? 2500 : 0) });
  const { data: links } = useSWR<{ items: LinkCard[] }>(stats?.total ? "/api/links?limit=200" : null);

  if (!stats) return <HomeSkeleton />;
  if (stats.total === 0) return <FirstRun />;

  return (
    <div className="flex flex-col gap-20 lg:gap-28">
      <Hero stats={stats} links={links?.items ?? []} />
      {stats.in_progress > 0 && <Trail stats={stats} />}
      {stats.recent.length > 0 && <RecentGallery links={stats.recent} />}
      <div className="grid gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-20">
        <Attention stats={stats} />
        {stats.recently_accessed.length > 0 && (
          <section aria-labelledby="opened-h">
            <SectionHead id="opened-h" title="Recently opened" />
            <div className="border-b">
              {stats.recently_accessed.slice(0, 6).map((l, i) => <LinkRow key={l.id} link={l} index={i} />)}
            </div>
          </section>
        )}
      </div>
      <TagRiver tags={stats.top_tags} />
    </div>
  );
}
