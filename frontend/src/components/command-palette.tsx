"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ArrowRight, CornerDownLeft, Moon, Plus, Search, Settings } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useId, useState } from "react";
import useSWR from "swr";
import { spring } from "@/lib/motion";
import { switchTheme } from "@/lib/theme-switch";
import type { LinkCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Favicon } from "./bits";

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  run: () => void;
}

const PAGES: [string, string][] = [
  ["/", "Home"], ["/links", "Library"], ["/search", "Search"], ["/collections", "Collections"], ["/favorites", "Favorites"],
  ["/categories", "Categories"], ["/tags", "Tags"], ["/snippets", "Code snippets"], ["/github", "GitHub repositories"],
  ["/settings", "Settings"], ["/links?deleted=true", "Trash"],
];

const norm = (s: string) => s.toLowerCase().normalize("NFKD");
/** Every word of the query must appear; matches at the start of the label rank first. */
function score(q: string, text: string): number {
  const t = norm(text);
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.every((w) => t.includes(w))) return 0;
  return t.startsWith(words[0]) ? 2 : 1;
}

/**
 * Ctrl K: jump to a page, open a saved link by name, run an action, or hand the words to search by
 * meaning. The highlight plate slides between rows on a spring.
 */
export function CommandPalette({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: () => void }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const { data: links } = useSWR<{ items: LinkCard[] }>(open ? "/api/links?limit=200&sort=accessed" : null);

  const go = (href: string) => { onOpenChange(false); router.push(href); };
  const query = q.trim();
  const items: Item[] = [];
  if (query) {
    items.push({ id: "ask", group: "Search", label: `Search by meaning: “${query}”`, icon: <Search />, run: () => go(`/search?q=${encodeURIComponent(query)}`) });
  }
  const found = (links?.items ?? [])
    .map((l) => ({ l, s: query ? score(query, `${l.name ?? ""} ${l.domain}`) : 0 }))
    .filter((x) => (query ? x.s > 0 : false))
    .sort((a, b) => b.s - a.s)
    .slice(0, 7);
  found.forEach(({ l }) => items.push({
    id: `l-${l.id}`, group: "Links", label: l.name || l.domain, hint: l.domain,
    icon: <Favicon link={l} size={16} />, run: () => go(`/links/${l.id}`),
  }));
  PAGES.filter(([, label]) => !query || score(query, label) > 0).forEach(([href, label]) => items.push({
    id: `p-${href}`, group: "Go to", label, icon: <ArrowRight />, run: () => go(href),
  }));
  ([
    ["Add links", <Plus key="a" />, onAdd],
    [`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`, <Moon key="t" />, () => { onOpenChange(false); switchTheme(setTheme, resolvedTheme === "dark" ? "light" : "dark"); }],
    ["Settings", <Settings key="s" />, () => go("/settings")],
  ] as [string, React.ReactNode, () => void][]).filter(([label]) => !query || score(query, label) > 0)
    .forEach(([label, icon, run]) => items.push({ id: `a-${label}`, group: "Actions", label, icon, run }));

  const current = Math.min(active, Math.max(0, items.length - 1));
  const groups = [...new Set(items.map((i) => i.group))];

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = items.length;
      if (n) setActive((current + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      items[current]?.run();
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setQ(""); setActive(0); } }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[#0b0c0a]/35 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <DialogPrimitive.Popup aria-label="Find or jump to"
          className="fixed top-[12vh] left-1/2 z-50 flex max-h-[70vh] w-[min(640px,calc(100%-1.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-(--shadow-lift) ring-1 ring-foreground/10 outline-none transition-[opacity,scale,translate] duration-200 ease-(--ease-out) data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:-translate-y-2 data-starting-style:scale-[0.97] data-starting-style:opacity-0">
          <div className="flex items-center gap-3 border-b px-4">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
              role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={items[current] ? `${listId}-${items[current].id}` : undefined}
              aria-label="Find a page, a link or an action" placeholder="Find a page, a link, an action…"
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground" />
            <kbd className="rounded-sm border px-1.5 py-0.5 text-muted-foreground">Esc</kbd>
          </div>
          <div id={listId} role="listbox" aria-label="Results" className="overflow-y-auto p-2">
            {items.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Nothing matches. Press Enter on a search instead.</p>}
            {groups.map((g) => (
              <div key={g} role="group" aria-label={g} className="mb-1">
                <p className="plate px-3 pt-2 pb-1.5 text-muted-foreground">{g}</p>
                {items.map((it, idx) => it.group !== g ? null : (
                  <div key={it.id} id={`${listId}-${it.id}`} role="option" aria-selected={idx === current}
                    onPointerMove={() => idx !== current && setActive(idx)} onClick={() => it.run()}
                    className={cn("relative flex h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-sm [&_svg]:size-4 [&_svg]:shrink-0",
                      idx === current ? "text-foreground" : "text-foreground/80")}>
                    {idx === current && (
                      <motion.span layoutId="cmd-plate" className="absolute inset-0 -z-10 rounded-md bg-accent" transition={spring.ui}>
                        <span className="blaze absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2" />
                      </motion.span>
                    )}
                    <span className="grid w-4 place-items-center text-muted-foreground">{it.icon}</span>
                    <span className="min-w-0 flex-1 truncate">{it.label}</span>
                    {it.hint && <span className="plate truncate text-muted-foreground">{it.hint}</span>}
                    {idx === current && <CornerDownLeft className="text-muted-foreground" aria-hidden="true" />}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
