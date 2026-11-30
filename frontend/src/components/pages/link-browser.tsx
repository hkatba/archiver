"use client";

import { Grid2x2, LayoutList, Search, X } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useMotionValueEvent, useScroll } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { useAddLinks } from "@/components/app-shell";
import { Empty, PageHeader, RouteTabs } from "@/components/bits";
import { LinkCollection, LinkRow, useLinkActions } from "@/components/link-views";
import { RollingNumber } from "@/components/motion/rolling-number";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { api, qs } from "@/lib/api";
import { mineral, STATUS_LABEL } from "@/lib/format";
import { spring } from "@/lib/motion";
import type { Facet, LinkCard, LinkStatus } from "@/lib/types";
import { ACTIVE } from "@/lib/types";
import { cn } from "@/lib/utils";

const CHIP_LABELS: Record<string, string> = {
  category: "Category", subcategory: "Type", tag: "Tag", domain: "Site", duplicates: "Possible duplicates",
  deleted: "Trash", open_source: "Open source",
};

export const selectCls = "h-9 rounded-md border border-input bg-card px-2.5 text-sm transition-colors hover:border-foreground/40";

function readView(): "grid" | "list" {
  try {
    return localStorage.getItem("cairn.view") === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}
function subscribeView(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}
function usePersistedView(): ["grid" | "list", (v: "grid" | "list") => void] {
  const view = useSyncExternalStore(subscribeView, readView, () => "grid" as const);
  return [view, (v) => {
    try { localStorage.setItem("cairn.view", v); } catch {}
    window.dispatchEvent(new StorageEvent("storage"));
  }];
}

/** Categories as a rail of mineral marks; a blaze rule slides under the chosen one. Swipes sideways on phones. */
function CategoryRail({ active, onPick }: { active: string | null; onPick: (c: string | null) => void }) {
  const { data } = useSWR<Facet[]>("/api/categories");
  if (!data?.length) return null;
  return (
    <LayoutGroup id="category-rail">
      <div className="-mx-4 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,black_calc(100%-64px),transparent)] [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
        <div role="group" aria-label="Category" className="flex w-max gap-5 pr-8">
          {[null, ...data].map((c) => {
            const name = c?.name ?? null;
            const on = active === name;
            return (
              <button key={name ?? "all"} type="button" aria-pressed={on} onClick={() => onPick(name)}
                className={cn("relative inline-flex h-11 items-center gap-2 text-sm whitespace-nowrap transition-colors duration-200",
                  on ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {c && <span className="stone inline-block h-2 w-3" style={{ background: mineral(c.name) }} aria-hidden="true" />}
                {name ?? "Everything"}
                {c && <span className="plate text-muted-foreground">{c.count}</span>}
                {on && <motion.span layoutId="rail-blaze" className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-blaze" transition={spring.ui} />}
              </button>
            );
          })}
        </div>
      </div>
    </LayoutGroup>
  );
}

function LibraryTabs({ fixed }: { fixed: Record<string, string> }) {
  const sp = useSearchParams();
  const trash = sp.get("deleted") === "true";
  return (
    <RouteTabs label="Library views" items={[
      { href: "/links", label: "Everything", active: !trash && !fixed.favorite && !fixed.domain },
      { href: "/favorites", label: "Favorites", active: !!fixed.favorite },
      { href: "/github", label: "GitHub", active: fixed.domain === "github.com" },
      { href: "/links?deleted=true", label: "Trash", active: trash },
    ]} />
  );
}

export function LinkBrowser({ title, description, fixed = {} }: {
  title: string;
  description?: string;
  fixed?: Record<string, string>;
}) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const openAdd = useAddLinks();
  const { refresh } = useLinkActions();
  const [view, setView] = usePersistedView();
  const [limit, setLimit] = useState(60);
  const [q, setQ] = useState(sp.get("q") ?? "");
  const toolbar = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const { scrollY } = useScroll();
  // Once the toolbar sticks under the top bar it gains a hairline, so it reads as a layer above the grid
  useMotionValueEvent(scrollY, "change", () => {
    const el = toolbar.current;
    if (el) setStuck(el.getBoundingClientRect().top <= 57 && window.scrollY > 0);
  });

  const params: Record<string, string | string[] | undefined> = {
    q: sp.get("q") ?? undefined, category: sp.get("category") ?? undefined, subcategory: sp.get("subcategory") ?? undefined,
    tag: sp.getAll("tag"), domain: sp.get("domain") ?? undefined, status: sp.get("status") ?? undefined,
    favorite: sp.get("favorite") ?? undefined, free_plan: sp.get("free_plan") ?? undefined,
    open_source: sp.get("open_source") ?? undefined, sort: sp.get("sort") ?? undefined,
    deleted: sp.get("deleted") ?? undefined, duplicates: sp.get("duplicates") ?? undefined, ...fixed,
  };
  const { data, isLoading } = useSWR<{ items: LinkCard[]; total: number }>(
    `/api/links${qs({ ...params, limit })}`,
    { refreshInterval: (d) => (d?.items.some((l) => ACTIVE.includes(l.status)) ? 2500 : 0) },
  );

  function setParam(key: string, value: string | null, remove?: string) {
    const next = new URLSearchParams(sp);
    if (remove !== undefined) {
      const rest = next.getAll(key).filter((v) => v !== remove);
      next.delete(key);
      rest.forEach((v) => next.append(key, v));
    } else if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  }

  useEffect(() => {
    const t = setTimeout(() => { if ((sp.get("q") ?? "") !== q) setParam("q", q || null); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const chips: [string, string][] = [];
  const trash = params.deleted === "true" || params.deleted === "1";
  const rail = !("category" in fixed) && !trash;
  for (const k of [...(rail ? [] : ["category"]), "subcategory", "domain", "duplicates", "open_source"]) {
    const v = sp.get(k);
    if (v && !(k in fixed)) chips.push([k, v]);
  }
  sp.getAll("tag").forEach((t) => chips.push(["tag", t]));
  const filtered = chips.length || params.q || params.status || params.free_plan || (rail && params.category);

  async function restore(id: string) {
    try {
      await api(`/api/links/${id}/restore`, { method: "POST" });
      toast.success("Restored to your library.");
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title={trash ? "Trash" : title} description={trash ? "Deleted links wait here until you restore them." : description}
        count={data ? <><RollingNumber value={data.total} /> {data.total === 1 ? "link" : "links"}</> : undefined}
        tabs={<LibraryTabs fixed={fixed} />} />

      <div ref={toolbar} data-stuck={stuck || undefined}
        className="z-20 -mx-4 mb-8 border-b border-transparent bg-background/95 px-4 pt-3 backdrop-blur-sm transition-colors duration-300 data-stuck:border-border sm:-mx-8 sm:px-8 md:sticky md:top-14 lg:-mx-12 lg:px-12">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name or site" aria-label="Filter by name or site"
              className="h-9 w-full rounded-md border border-input bg-card pr-3 pl-9 text-sm transition-colors outline-none hover:border-foreground/40 focus-visible:border-ring" />
          </div>
          {!trash && (
            <select aria-label="Status" className={selectCls} value={sp.get("status") ?? ""} onChange={(e) => setParam("status", e.target.value || null)}>
              <option value="">Any status</option>
              {(Object.keys(STATUS_LABEL) as LinkStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          )}
          <Button variant={sp.get("free_plan") === "true" ? "secondary" : "outline"} aria-pressed={sp.get("free_plan") === "true"}
            onClick={() => setParam("free_plan", sp.get("free_plan") === "true" ? null : "true")}>
            {sp.get("free_plan") === "true" && <span className="blaze h-3 w-[3px]" aria-hidden="true" />}
            Free plan
          </Button>
          <select aria-label="Sort" className={selectCls} value={sp.get("sort") ?? "created_desc"} onChange={(e) => setParam("sort", e.target.value === "created_desc" ? null : e.target.value)}>
            <option value="created_desc">Newest first</option>
            <option value="created_asc">Oldest first</option>
            <option value="name">Name</option>
            <option value="accessed">Recently opened</option>
            <option value="updated">Recently updated</option>
          </select>
          <Segmented className="ml-auto" label="Layout" value={view} onChange={setView}
            options={[
              ["grid", <><Grid2x2 className="size-4" aria-hidden="true" /><span className="sr-only">Grid view</span></>],
              ["list", <><LayoutList className="size-4" aria-hidden="true" /><span className="sr-only">List view</span></>],
            ]} />
        </div>
        {rail && <CategoryRail active={sp.get("category")} onPick={(c) => setParam("category", c)} />}
      </div>

      <AnimatePresence initial={false}>
        {chips.length > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.ui}
            className="overflow-hidden">
            <div className="mb-6 flex flex-wrap gap-1.5">
              <AnimatePresence mode="popLayout">
                {chips.map(([k, v]) => (
                  <motion.button key={k + v} layout type="button" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }} transition={spring.settle}
                    onClick={() => (k === "tag" ? setParam("tag", null, v) : setParam(k, null))}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-sm hover:border-foreground/40"
                    aria-label={`Remove filter ${CHIP_LABELS[k]} ${v}`}>
                    <span className="text-muted-foreground">{CHIP_LABELS[k]}</span>
                    {k === "tag" ? `#${v}` : ["duplicates", "deleted", "open_source"].includes(k) ? "" : v}
                    <X className="size-3.5" aria-hidden="true" />
                  </motion.button>
                ))}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isLoading && !data ? (
        <div className="grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i}><div className="sheen aspect-[16/10] rounded-lg" /><div className="sheen mt-4 h-4 w-2/3 rounded-sm" /><div className="sheen mt-2 h-3 w-1/3 rounded-sm" /></div>
          ))}
        </div>
      ) : data && data.items.length === 0 ? (
        filtered ? (
          <Empty title="No links match these filters">Remove a filter or try a different word.</Empty>
        ) : trash ? (
          <Empty title="Trash is empty">Deleted links stay here so you can restore them.</Empty>
        ) : (
          <Empty title="Nothing here yet" action={<Button variant="accent" onClick={openAdd}>Add links</Button>}>
            Saved links show up here once you add them.
          </Empty>
        )
      ) : data ? (
        trash ? (
          <div className="border-y">
            {data.items.map((l, i) => (
              <LinkRow key={l.id} link={l} index={i} extra={<Button size="sm" variant="outline" onClick={() => restore(l.id)}>Restore</Button>} />
            ))}
          </div>
        ) : (
          <LinkCollection links={data.items} view={view} feature={!filtered && !params.sort} />
        )
      ) : null}

      {data && data.items.length < data.total && (
        <div className="mt-14 flex justify-center">
          <Button variant="outline" size="lg" onClick={() => setLimit((n) => Math.min(n + 60, 200))} disabled={limit >= 200}>
            {limit >= 200 ? "Refine the filters to see more" : `Show more (${data.total - data.items.length} left)`}
          </Button>
        </div>
      )}
    </>
  );
}
