"use client";

import { ArrowRight, ArrowUp } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Empty } from "@/components/bits";
import { LinkRow } from "@/components/link-views";
import { Markdown } from "@/components/markdown";
import { BlazeLoader } from "@/components/motion/blaze-loader";
import { MaskText, Reveal } from "@/components/motion/reveal";
import { selectCls } from "@/components/pages/link-browser";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { ease, spring } from "@/lib/motion";
import type { Facet, LinkCard, SearchResult, Stats } from "@/lib/types";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  "AI tool to make presentations",
  "convert or merge PDF files",
  "automate repetitive workflows without code",
  "debug and test APIs",
  "generate UI designs",
  "turn text into videos",
  "website builders",
  "open source alternatives",
];

interface Message { role: "user" | "assistant"; content: string; sources?: LinkCard[]; error?: boolean }

function Results() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = sp.get("q") ?? "";
  const [input, setInput] = useState(query);
  const mode = sp.get("mode") === "keyword" ? "keyword" : "hybrid";
  const category = sp.get("category") ?? "";
  const freeOnly = sp.get("free") === "1";
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: categories } = useSWR<Facet[]>("/api/categories");
  const filters = { category: category || undefined, free_plan: freeOnly ? true : undefined };
  const { data, isLoading, error } = useSWR<{ results: SearchResult[] }>(
    query || category || freeOnly ? ["/api/search", query, mode, category, freeOnly] : null,
    () => api("/api/search", { method: "POST", json: { query, mode, filters, limit: 30 } }),
  );

  const [shownQuery, setShownQuery] = useState(query);
  if (shownQuery !== query) {
    setShownQuery(query); // keep the box in sync when the URL changes (examples, back button)
    setInput(query);
  }
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function update(next: Record<string, string | null>) {
    const p = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.replace(`${pathname}?${p}`, { scroll: false });
  }

  const top = data?.results[0]?.score ?? 1;
  return (
    <div>
      <form role="search" onSubmit={(e) => { e.preventDefault(); update({ q: input.trim() || null }); }} className="relative">
        <label htmlFor="search-q" className="plate text-muted-foreground">Describe the job you need done</label>
        <div className="relative mt-2">
          <input id="search-q" ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off"
            placeholder="convert or merge PDF files"
            className="t-1 h-[1.35em] w-full bg-transparent pr-14 text-[clamp(2rem,1.2rem+3vw,4rem)] caret-blaze outline-none placeholder:text-muted-foreground/35" />
          <motion.button type="submit" aria-label="Search" whileTap={{ scale: 0.9 }}
            className="absolute top-1/2 right-0 grid size-12 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <ArrowRight className="size-6" />
          </motion.button>
        </div>
        <div className="relative h-[2px] bg-foreground/15">
          <motion.div className="absolute inset-0 origin-left bg-blaze" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1, ease: ease.out, delay: 0.2 }} />
        </div>
      </form>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <Segmented label="Search mode" value={mode} onChange={(m) => update({ mode: m === "hybrid" ? null : m })}
          options={[["hybrid", "By meaning"], ["keyword", "Exact words"]]} />
        <select aria-label="Category" value={category} onChange={(e) => update({ category: e.target.value || null })} className={selectCls}>
          <option value="">All categories</option>
          {categories?.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
        <Button variant={freeOnly ? "secondary" : "outline"} aria-pressed={freeOnly} onClick={() => update({ free: freeOnly ? null : "1" })}>
          {freeOnly && <span className="blaze h-3 w-[3px]" aria-hidden="true" />} Free plan
        </Button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {!query && !category && !freeOnly ? (
          <motion.div key="examples" className="mt-12" exit={{ opacity: 0, y: -10, transition: { duration: 0.15 } }}>
            <p className="plate mb-4 text-muted-foreground">Ask the way you&apos;d ask a colleague</p>
            <ul className="border-b">
              {EXAMPLES.map((ex, i) => (
                <Reveal key={ex} now i={i} className="border-t">
                  <button type="button" onClick={() => update({ q: ex })}
                    className="group flex w-full items-center justify-between gap-4 py-3.5 text-left">
                    <span className="t-3 text-[1.35rem] text-foreground/80 transition-colors group-hover:text-foreground">
                      <span className="ink-link">{ex}</span>
                    </span>
                    <ArrowRight className="size-5 shrink-0 -translate-x-2 text-blaze opacity-0 transition-[translate,opacity] duration-300 ease-(--ease-out) group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" />
                  </button>
                </Reveal>
              ))}
            </ul>
          </motion.div>
        ) : isLoading && !data ? (
          <motion.div key="loading" className="mt-14 flex items-center gap-3 text-muted-foreground" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <BlazeLoader label="Searching" className="text-xl" /> Following the trail…
          </motion.div>
        ) : error ? (
          <motion.p key="error" className="mt-6 text-sm text-destructive" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{(error as Error).message}</motion.p>
        ) : data && data.results.length === 0 ? (
          <motion.div key="none" className="mt-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <Empty title="Nothing in your library matches that">
              Try describing the task differently, or switch to {mode === "hybrid" ? "exact words" : "search by meaning"}.
            </Empty>
          </motion.div>
        ) : data ? (
          <motion.div key={`r-${query}-${mode}-${category}-${freeOnly}`} className="mt-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            <p className="mb-4 flex items-baseline gap-2 text-sm text-muted-foreground" aria-live="polite">
              <span className="display text-3xl text-foreground">{data.results.length}</span>
              result{data.results.length === 1 ? "" : "s"}, best match first
            </p>
            <div className="border-y">
              {data.results.map((r, i) => (
                <LinkRow key={r.link.id} link={r.link} reasons={r.reasons} index={i} rank={i + 1} score={r.score / Math.max(top, 1e-6)} />
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function Assistant() {
  const { data: stats } = useSWR<Stats>("/api/stats");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Follow the conversation inside the panel only; never drag the page
    const el = scroller.current;
    if (messages.length && el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function ask(e?: React.FormEvent) {
    e?.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    const history = [...messages.filter((m) => !m.error), { role: "user" as const, content: question }];
    setMessages([...messages, { role: "user", content: question }]);
    setInput("");
    setBusy(true);
    try {
      const res = await api<{ answer: string; sources: LinkCard[] }>("/api/assistant", {
        method: "POST", json: { messages: history.map(({ role, content }) => ({ role, content })) },
      });
      setMessages((m) => [...m, { role: "assistant", content: res.answer, sources: res.sources }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "assistant", content: err instanceof ApiError ? err.message : "Something went wrong.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  const configured = stats?.ai.configured;
  return (
    <Reveal now i={3}>
      <section aria-labelledby="ask-h" className="flex flex-col overflow-hidden rounded-xl bg-foreground text-background">
        <div className="px-5 pt-5 pb-4">
          <p className="plate opacity-60">Assistant</p>
          <h2 id="ask-h" className="t-2 mt-1">Ask your library</h2>
          <p className="mt-1 text-sm opacity-70">Answers use only the links you&apos;ve saved, with sources.</p>
        </div>
        <div ref={scroller} className="flex max-h-[56vh] min-h-40 flex-col gap-4 overflow-y-auto border-t border-background/15 p-5" aria-live="polite">
          {stats && !configured && (
            <p className="text-sm opacity-75">
              The assistant needs an AI provider (Anthropic, OpenAI, Gemini or a local Ollama model).{" "}
              <Link href="/settings" className="underline decoration-blaze underline-offset-4">See how to set one up</Link>. Search works without it.
            </p>
          )}
          {messages.length === 0 && configured && (
            <ul className="flex flex-col gap-2">
              {["Compare the AI writing tools I've saved", "Which of my tools can replace Zapier?", "Which saved websites are open source?"].map((q) => (
                <li key={q}>
                  <button type="button" className="group text-left text-sm opacity-75 transition-opacity hover:opacity-100" onClick={() => setInput(q)}>
                    <span className="ink-link">{q}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AnimatePresence initial={false}>
            {messages.map((m, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring.settle}
                className={cn("text-sm", m.role === "user" && "max-w-[85%] origin-bottom-right self-end rounded-lg rounded-br-sm bg-blaze px-3.5 py-2 text-[#11120f]")}>
                {m.role === "assistant" ? (
                  <>
                    {m.error ? <p className="text-[#ff9a85]">{m.content}</p> : <Markdown compact>{m.content}</Markdown>}
                    {m.sources && m.sources.length > 0 && (
                      <ol className="mt-3 flex flex-col gap-1 border-t border-background/15 pt-3 text-xs">
                        {m.sources.map((s, n) => (
                          <li key={s.id} className="flex gap-2">
                            <span className="plate opacity-50">{n + 1}</span>
                            <Link href={`/links/${s.id}`} className="hover:underline">{s.name ?? s.domain}</Link>
                            <span className="opacity-50">{s.domain}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </>
                ) : m.content}
              </motion.div>
            ))}
          </AnimatePresence>
          {busy && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2.5 text-sm opacity-75">
              <BlazeLoader label="Thinking" /> Looking through your library…
            </motion.p>
          )}
        </div>
        <form onSubmit={ask} className="flex items-end gap-2 border-t border-background/15 p-3">
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1} disabled={!configured}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) ask(e); }}
            placeholder={configured ? "Ask a question" : "Set up an AI provider to ask questions"} aria-label="Question for the assistant"
            className="max-h-32 min-h-10 resize-none border-background/25 bg-transparent text-background placeholder:text-background/55 hover:border-background/50 focus-visible:bg-transparent disabled:bg-transparent dark:bg-transparent dark:disabled:bg-transparent" />
          <Button type="submit" size="icon-lg" variant="accent" disabled={!configured || busy || !input.trim()} aria-label="Send question"><ArrowUp /></Button>
        </form>
      </section>
    </Reveal>
  );
}

export function SearchPage() {
  return (
    <>
      <h1 className="t-1 mb-10 sm:mb-14"><MaskText text="Search" /></h1>
      <div className="grid gap-14 xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-16">
        <Results />
        <div className="xl:sticky xl:top-24 xl:self-start"><Assistant /></div>
      </div>
    </>
  );
}
