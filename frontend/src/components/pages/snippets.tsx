"use client";

import { Search } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Empty, PageHeader } from "@/components/bits";
import { Reveal } from "@/components/motion/reveal";
import { PageSkeleton } from "@/components/page-skeleton";
import { BrowseTabs } from "@/components/pages/facets";
import { SnippetBlock } from "@/components/pages/link-detail";
import { qs } from "@/lib/api";
import { spring } from "@/lib/motion";
import type { Snippet } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SnippetsPage() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [language, setLanguage] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useSWR<Snippet[]>(`/api/snippets${qs({ q: debounced, language, limit: 100 })}`);
  const { data: all } = useSWR<Snippet[]>("/api/snippets?limit=200");
  const languages = [...new Set((all ?? []).map((s) => s.language).filter(Boolean) as string[])].sort();

  return (
    <>
      <PageHeader title="Code snippets" count={all ? `${all.length} found` : undefined}
        description="Code found on the documentation and repositories you saved." tabs={<BrowseTabs />} />
      <div className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search code" aria-label="Search code"
            className="mono h-9 w-full rounded-md border border-input bg-card pr-3 pl-9 outline-none transition-colors hover:border-foreground/40 focus-visible:border-ring" />
        </div>
        {languages.length > 0 && (
          <LayoutGroup id="lang">
            <div role="group" aria-label="Language" className="flex flex-wrap gap-1">
              {["", ...languages].map((l) => (
                <button key={l || "all"} type="button" aria-pressed={language === l} onClick={() => setLanguage(l)}
                  className={cn("plate relative h-8 rounded-md px-2.5 transition-colors", language === l ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {language === l && <motion.span layoutId="lang-thumb" className="absolute inset-0 -z-10 rounded-md bg-primary" transition={spring.ui} />}
                  {l || "All"}
                </button>
              ))}
            </div>
          </LayoutGroup>
        )}
      </div>
      {!data ? <PageSkeleton /> : data.length === 0 ? (
        <Empty title={q || language ? "No snippets match" : "No code snippets yet"}>
          {q || language ? "Try another word or language." : "Save developer docs or GitHub repositories and their code examples appear here."}
        </Empty>
      ) : (
        <div className="grid gap-x-6 gap-y-10 xl:grid-cols-2">
          {data.map((s, i) => (
            <Reveal key={s.id} i={i % 2} className="min-w-0">
              <Link href={`/links/${s.link_id}`} transitionTypes={["nav-forward"]} className="group mb-2 inline-flex items-center gap-2 text-sm font-semibold">
                <span className="blaze h-3 w-[3px]" aria-hidden="true" /><span className="ink-link">{s.link_name}</span>
              </Link>
              <SnippetBlock code={s.code} language={s.language} context={s.context} />
            </Reveal>
          ))}
        </div>
      )}
    </>
  );
}
