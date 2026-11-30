"use client";

import { LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Empty, PageHeader, RouteTabs } from "@/components/bits";
import { FlowingRows } from "@/components/motion/flowing-rows";
import { Reveal } from "@/components/motion/reveal";
import { RollingNumber } from "@/components/motion/rolling-number";
import { PageSkeleton } from "@/components/page-skeleton";
import { mineral } from "@/lib/format";
import { spring } from "@/lib/motion";
import type { Facet } from "@/lib/types";
import { cn } from "@/lib/utils";

export const BrowseTabs = () => (
  <RouteTabs label="Browse by" items={[
    { href: "/categories", label: "Categories" },
    { href: "/tags", label: "Tags" },
    { href: "/snippets", label: "Code snippets" },
  ]} />
);

export function CategoriesPage() {
  const { data } = useSWR<Facet[]>("/api/categories");
  if (!data) return <PageSkeleton />;
  const total = data.reduce((n, c) => n + c.count, 0);
  return (
    <>
      <PageHeader title="Categories" description="What each saved link does, grouped by area. Hover a row to sweep it; open it to filter the library."
        count={`${data.length} areas`} tabs={<BrowseTabs />} />
      {data.length === 0 ? <Empty title="No categories yet">Categories are assigned when links are analyzed.</Empty> : (
        <Reveal now>
          <FlowingRows rows={data.map((top) => ({
            id: top.name, href: `/links?category=${encodeURIComponent(top.name)}`, tone: mineral(top.name),
            title: (
              <span className="flex items-center gap-4">
                <span className="stone inline-block h-[0.42em] w-[0.7em] shrink-0" style={{ background: mineral(top.name) }} aria-hidden="true" />
                {top.name}
              </span>
            ),
            aside: (
              <span className="flex items-baseline gap-3">
                <span className="plate hidden text-muted-foreground sm:inline">{Math.round((top.count / Math.max(1, total)) * 100)}%</span>
                <span className="display text-[clamp(2rem,1.3rem+3vw,4.25rem)] text-muted-foreground"><RollingNumber value={top.count} /></span>
              </span>
            ),
            band: [top.name, ...top.children.slice(0, 5).map((c) => c.name)],
            below: top.children.length > 0 && (
              <ul className="-mt-2 flex flex-wrap gap-x-5 gap-y-1 pl-[calc(0.7em+1rem)] text-sm">
                {top.children.map((c) => (
                  <li key={c.name}>
                    <Link href={`/links?subcategory=${encodeURIComponent(c.name)}`} className="group inline-flex items-baseline gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
                      <span className="ink-link">{c.name}</span><span className="plate">{c.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ),
          }))} />
        </Reveal>
      )}
    </>
  );
}

/** Tags as an index: a letter rail to jump with (the blaze follows the letter you are reading), tags sized by use. */
export function TagsPage() {
  const { data } = useSWR<Facet[]>("/api/tags");
  const [active, setActive] = useState<string | null>(null);
  const groups = new Map<string, Facet[]>();
  [...(data ?? [])].sort((a, b) => a.name.localeCompare(b.name)).forEach((t) => {
    const k = /[a-z]/i.test(t.name[0]) ? t.name[0].toUpperCase() : "#";
    groups.set(k, [...(groups.get(k) ?? []), t]);
  });
  const letters = [...groups.keys()];
  const max = Math.max(1, ...(data ?? []).map((t) => t.count));

  useEffect(() => {
    const els = letters.map((l) => document.getElementById(`tag-${l}`)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver((entries) => {
      const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActive(hit.target.id.slice(4));
    }, { rootMargin: "-15% 0px -70% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
    // letters derive from data
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data) return <PageSkeleton />;
  return (
    <>
      <PageHeader title="Tags" count={`${data.length} tags`} description="Every tag across your library, bigger the more you use it." tabs={<BrowseTabs />} />
      {data.length === 0 ? <Empty title="No tags yet">Tags are added when links are analyzed, and you can edit them on any link.</Empty> : (
        <div className="grid gap-10 md:grid-cols-[3rem_minmax(0,1fr)]">
          <LayoutGroup id="letters">
            <nav aria-label="Jump to letter" className="sticky top-14 z-10 -mx-4 flex gap-1 overflow-x-auto bg-background/95 px-4 py-2 [scrollbar-width:none] md:top-24 md:mx-0 md:flex-col md:self-start md:bg-transparent md:p-0">
              {letters.map((l) => (
                <a key={l} href={`#tag-${l}`} className={cn("relative grid h-8 min-w-8 place-items-center rounded-md text-sm transition-colors",
                  active === l ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {active === l && <motion.span layoutId="letter-blaze" className="absolute inset-0 -z-10 rounded-md bg-accent" transition={spring.ui}>
                    <span className="blaze absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2" />
                  </motion.span>}
                  {l}
                </a>
              ))}
            </nav>
          </LayoutGroup>
          <div>
            {[...groups.entries()].map(([letter, tags]) => (
              <section key={letter} id={`tag-${letter}`} aria-labelledby={`tl-${letter}`} className="scroll-mt-32 border-t py-6">
                <h2 id={`tl-${letter}`} className="display mb-3 text-[2.6rem] text-muted-foreground/50">{letter}</h2>
                <Reveal>
                  <ul className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
                    {tags.map((t) => {
                      const w = t.count / max;
                      return (
                        <li key={t.name}>
                          <Link href={`/links?tag=${encodeURIComponent(t.name)}`} className="group inline-flex items-start gap-1">
                            <span className={cn("ink-link", w > 0.5 ? "t-2" : w > 0.2 ? "t-3 text-xl" : "text-base text-foreground/80")}>{t.name}</span>
                            <span className="plate text-muted-foreground">{t.count}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </Reveal>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
