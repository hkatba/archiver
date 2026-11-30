"use client";

import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Download,
  Ellipsis,
  ExternalLink,
  FolderPlus,
  Globe,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useInView, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ButtonLink, CategoryMark, Favicon, FavoriteStar, StatusTag, Verified } from "@/components/bits";
import { Cover, LinkRow, peekLink, useLinkActions } from "@/components/link-views";
import { Markdown } from "@/components/markdown";
import { BlazeLoader } from "@/components/motion/blaze-loader";
import { Hairline, MaskText, Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { ago, compact, hostPath, STATUS_LABEL } from "@/lib/format";
import { ease, spring } from "@/lib/motion";
import type { Collection, LinkCard, LinkDetail, LinkStatus } from "@/lib/types";
import { ACTIVE } from "@/lib/types";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  "AI Tools", "Developer Tools", "Design", "Productivity", "Automation & No-Code", "Writing & Content",
  "Marketing & SEO", "Research & Learning", "Data & Analytics", "Documents & PDF", "Media", "Business & Finance",
  "Communication & Collaboration", "Hosting & Infrastructure", "Security & Privacy", "Open Source",
  "News & Articles", "Other",
];
const STAGES: LinkStatus[] = ["QUEUED", "PROCESSING", "ENRICHING", "INDEXING", "COMPLETED"];

/** Where a link is in the pipeline: a trail of stages, the current one painted with moving blazes. */
function Progress({ link }: { link: LinkDetail }) {
  const { refresh } = useLinkActions();
  const active = ACTIVE.includes(link.status);
  async function retry() {
    try {
      await api(`/api/links/${link.id}/retry`, { method: "POST" });
      toast.success("Retrying.");
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  if (link.status === "COMPLETED") return null;
  const idx = STAGES.indexOf(link.status === "PENDING" ? "QUEUED" : link.status);
  return (
    <Reveal now className={cn("mb-10 rounded-lg border bg-card p-5",
      ["FAILED", "BLOCKED"].includes(link.status) && "border-destructive/40",
      link.status === "NEEDS_REVIEW" && "border-warn/40")} role="status">
      {active ? (
        <ol className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          {STAGES.slice(0, 4).map((s, i) => (
            <li key={s} className={cn("flex items-center gap-2", i > idx && "text-muted-foreground", i === idx && "font-semibold")}>
              {i < idx ? <Check className="size-4 text-ok" aria-hidden="true" /> : i === idx
                ? <BlazeLoader label={STATUS_LABEL[s]} className="text-sm" /> : <span className="size-4" />}
              {STATUS_LABEL[s]}
              {i < 3 && <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />}
            </li>
          ))}
        </ol>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="t-3">{STATUS_LABEL[link.status]}</p>
            <p className="mt-1 text-sm text-muted-foreground">{link.status_detail || link.last_error}</p>
          </div>
          {link.status !== "NEEDS_REVIEW" || link.extraction?.partial ? (
            <Button size="sm" variant="outline" onClick={retry}><RotateCcw /> Try again</Button>
          ) : null}
        </div>
      )}
      {active && link.status_detail && <p className="mt-3 text-sm text-muted-foreground">{link.status_detail}</p>}
    </Reveal>
  );
}

function EditDialog({ link, open, onOpenChange }: { link: LinkDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { refresh } = useLinkActions();
  // Mounted only while open, so the form starts from the current values each time
  const [form, setForm] = useState({
    name: link.name ?? "", description: link.description ?? "", tldr: link.tldr ?? "",
    category: link.category ?? "", subcategory: link.subcategory ?? "", tags: link.tags.join(", "),
    free_plan: link.has_free_plan === null ? "" : String(link.has_free_plan),
    open_source: link.is_open_source === null ? "" : String(link.is_open_source),
  });

  async function save() {
    const body: Record<string, unknown> = {};
    const text = (k: "name" | "description" | "tldr" | "subcategory", orig: string | null) => {
      if (form[k].trim() !== (orig ?? "")) body[k] = form[k].trim() || null;
    };
    text("name", link.name);
    text("description", link.description);
    text("tldr", link.tldr);
    if (form.category !== (link.category ?? "")) body.category = form.category || null;
    text("subcategory", link.subcategory);
    const tags = form.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (tags.join(",") !== link.tags.join(",")) body.tags = tags;
    const tri = (v: string) => (v === "" ? null : v === "true");
    if (tri(form.free_plan) !== link.has_free_plan) body.free_plan = tri(form.free_plan);
    if (tri(form.open_source) !== link.is_open_source) body.open_source = tri(form.open_source);
    if (Object.keys(body).length === 0) return onOpenChange(false);
    try {
      await api(`/api/links/${link.id}`, { method: "PATCH", json: body });
      toast.success("Saved your edits. They take priority over the AI analysis.");
      onOpenChange(false);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function revert() {
    const fields = ["name", "description", "tldr", "category", "subcategory", "tags", "free_plan", "open_source", "content_type"];
    await api(`/api/links/${link.id}`, { method: "PATCH", json: Object.fromEntries(fields.map((f) => [f, null])) });
    toast.success("Reverted to the AI analysis.");
    onOpenChange(false);
    refresh();
  }

  const field = (k: keyof typeof form, label: string, multiline = false) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`edit-${k}`}>{label}</Label>
      {multiline ? (
        <Textarea id={`edit-${k}`} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} rows={3} />
      ) : (
        <Input id={`edit-${k}`} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
      )}
    </div>
  );
  const select = (k: "category" | "free_plan" | "open_source", label: string, options: [string, string][]) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`edit-${k}`}>{label}</Label>
      <select id={`edit-${k}`} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        className="h-9 rounded-md border border-input bg-card px-2 text-sm">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit details</DialogTitle>
          <DialogDescription>Your edits are kept when the page is analyzed again.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {field("name", "Name")}
          {field("description", "What it does", true)}
          {field("tldr", "TL;DR", true)}
          <div className="grid gap-4 sm:grid-cols-2">
            {select("category", "Category", [["", "Uncategorized"], ...CATEGORIES.map((c) => [c, c] as [string, string])])}
            {field("subcategory", "Type")}
          </div>
          {field("tags", "Tags, separated by commas")}
          <div className="grid gap-4 sm:grid-cols-2">
            {select("free_plan", "Free plan", [["", "Unknown"], ["true", "Yes"], ["false", "No"]])}
            {select("open_source", "Open source", [["", "Unknown"], ["true", "Yes"], ["false", "No"]])}
          </div>
        </div>
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={revert} disabled={Object.keys(link.overrides).length === 0}>Revert to AI analysis</Button>
          <Button onClick={save}>Save edits</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Notes({ link }: { link: LinkDetail }) {
  const [value, setValue] = useState(link.notes ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = value !== (link.notes ?? "");
  async function save() {
    setSaving(true);
    try {
      await api(`/api/links/${link.id}`, { method: "PATCH", json: { notes: value || null } });
      toast.success("Notes saved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div>
      <Textarea value={value} onChange={(e) => setValue(e.target.value)} rows={4} aria-label="Your notes"
        placeholder="Why you saved this, how you used it…" />
      <AnimatePresence initial={false}>
        {dirty && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.ui} className="overflow-hidden">
            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="ghost" onClick={() => setValue(link.notes ?? "")}>Discard</Button>
              <Button size="sm" onClick={save} disabled={saving}>Save notes</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function SnippetBlock({ code, language, context }: { code: string; language: string | null; context: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <figure className="overflow-hidden rounded-lg border bg-card">
      <figcaption className="flex items-center justify-between gap-2 border-b px-3.5 py-2">
        <span className="plate truncate text-muted-foreground">{[language, context].filter(Boolean).join(" · ") || "Code"}</span>
        <button type="button" className="press -my-1 inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={async () => {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={String(copied)} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}
              transition={{ duration: 0.15 }} className="grid">
              {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
            </motion.span>
          </AnimatePresence>
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </figcaption>
      <pre className="max-h-80 overflow-auto p-3.5 text-[12px] leading-relaxed"><code>{code}</code></pre>
    </figure>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-3 text-sm">
      <dt className="plate pt-0.5 text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** Sections in the body; the trail on the left lists them and marks the one you are reading. */
interface Sect { id: string; title: string; aside?: React.ReactNode; body: React.ReactNode }

function SectionTrail({ sections }: { sections: Sect[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(`s-${s.id}`)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver((entries) => {
      const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActive(hit.target.id.slice(2));
    }, { rootMargin: "-20% 0px -65% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);
  return (
    <LayoutGroup id="section-trail">
      <nav aria-label="On this page" className="sticky top-32 hidden self-start xl:block">
        <p className="plate mb-3 text-muted-foreground">On this page</p>
        <ul className="relative border-l">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#s-${s.id}`} className={cn("relative -ml-px block border-l border-transparent py-1.5 pl-4 text-sm transition-colors",
                active === s.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {active === s.id && <motion.span layoutId="trail-blaze" className="blaze absolute top-1/2 -left-[2px] h-5 w-[3px] -translate-y-1/2" transition={spring.ui} />}
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </LayoutGroup>
  );
}

function Header({ link, full, onEdit }: { link: LinkCard; full?: LinkDetail; onEdit: () => void }) {
  const router = useRouter();
  const { refresh, toggleFavorite } = useLinkActions();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const coverY = useTransform(scrollYProgress, [0, 1], [0, 80]);
  const coverScale = useTransform(scrollYProgress, [0, 1], [1, 0.94]);
  const { data: collections } = useSWR<Collection[]>("/api/collections");
  const manual = (collections ?? []).filter((c) => !c.is_smart);

  async function act(path: string, success: string) {
    try {
      await api(`/api/links/${link.id}/${path}`, { method: "POST" });
      toast.success(success);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  async function remove() {
    await api(`/api/links/${link.id}`, { method: "DELETE" });
    toast.success("Moved to trash.", { action: { label: "Undo", onClick: () => act("restore", "Restored.") } });
    refresh();
    router.push("/links");
  }
  async function addTo(c: Collection) {
    try {
      await api(`/api/collections/${c.id}/links`, { method: "POST", json: { link_ids: [link.id] } });
      toast.success(`Added to “${c.name}”.`);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <header ref={ref} className="grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-end lg:gap-14">
      <motion.div style={{ y: coverY, scale: coverScale }} className="origin-top lg:order-2">
        {full?.screenshot ? (
          <a href={full.screenshot} target="_blank" rel="noopener noreferrer" title="Open the full screenshot" className="block">
            <Cover link={link} morph eager className="aspect-[16/10.5] shadow-(--shadow-lift)" />
          </a>
        ) : <Cover link={link} morph eager className="aspect-[16/10.5] shadow-(--shadow-lift)" />}
      </motion.div>
      <div className="min-w-0 lg:order-1 lg:pb-2">
        <Reveal now quiet className="flex items-center gap-3">
          <Favicon link={link} size={24} />
          <CategoryMark category={link.category} subcategory={link.subcategory} className="text-sm" />
          <StatusTag status={link.status} detail={link.status_detail} />
        </Reveal>
        <h1 className="t-1 mt-5 break-words text-[clamp(2.6rem,1.4rem+4.6vw,6.25rem)]">
          <MaskText text={link.name || link.domain} delay={0.08} />
        </h1>
        <Reveal now i={2}>
          <a href={link.url} target="_blank" rel="noopener noreferrer"
            className="group mt-5 inline-flex max-w-full items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
            <span className="mono ink-link truncate">{hostPath(full?.final_url || link.url)}</span>
            <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          </a>
        </Reveal>
        <Reveal now i={3} className="mt-7 flex flex-wrap items-center gap-1.5">
          <Button variant="accent" size="lg" render={<a href={link.url} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
            Open site <ExternalLink />
          </Button>
          <Button variant="outline" size="icon-lg" aria-label="Copy URL" title="Copy URL"
            onClick={async () => { await navigator.clipboard.writeText(link.url); toast.success("URL copied."); }}>
            <Copy />
          </Button>
          <Button variant="outline" size="icon-lg" aria-label="Edit details" title="Edit details" disabled={!full} onClick={onEdit}><Pencil /></Button>
          <FavoriteStar on={link.is_favorite} onToggle={() => toggleFavorite(link)} className="size-11 rounded-md border border-input bg-card" />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon-lg" aria-label="Add to collection" title="Add to collection" disabled={!full} />}>
              <FolderPlus />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Add to collection</DropdownMenuLabel>
                {manual.map((c) => {
                  const inIt = !!full?.collections.some((x) => x.id === c.id);
                  return (
                    <DropdownMenuItem key={c.id} onClick={() => addTo(c)} disabled={inIt}>
                      {c.name}{inIt && <Check className="ml-auto" />}
                    </DropdownMenuItem>
                  );
                })}
                {manual.length === 0 && <DropdownMenuItem onClick={() => router.push("/collections")}>Create a collection first</DropdownMenuItem>}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon-lg" aria-label="More actions" />}>
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onClick={() => act("regenerate", "Analyzing again.")}><Sparkles /> Regenerate AI analysis</DropdownMenuItem>
              <DropdownMenuItem onClick={() => act("reprocess", "Reading the page again.")}><RefreshCw /> Re-read the page</DropdownMenuItem>
              <DropdownMenuItem onClick={() => act("check", "Availability checked.")}><Globe /> Check if the site is up</DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push(`/links/${link.id}/read`)} disabled={!full?.markdown}><BookOpen /> Open reader view</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { const a = document.createElement("a"); a.href = `/api/links/${link.id}/markdown`; a.click(); }}><Download /> Download Markdown</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={remove}><Trash2 /> Move to trash</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Reveal>
      </div>
    </header>
  );
}

function Body({ link }: { link: LinkDetail }) {
  const router = useRouter();
  const { refresh } = useLinkActions();
  const [showContent, setShowContent] = useState(false);
  const { data: related } = useSWR<{ link: LinkCard; similarity: number }[]>(
    link.status === "COMPLETED" || link.status === "NEEDS_REVIEW" ? `/api/links/${link.id}/related` : null);
  const { data: duplicateOf } = useSWR<LinkDetail>(link.duplicate_of_id ? `/api/links/${link.duplicate_of_id}` : null);
  const ai = link.ai?.data ?? {};
  const pricing = ai.pricing;
  const gh = link.github;

  async function merge() {
    await api(`/api/links/${link.id}/merge`, { method: "POST", json: { into_id: link.duplicate_of_id } });
    toast.success("Merged. Notes, tags and collections were kept.");
    refresh();
    router.replace(`/links/${link.duplicate_of_id}`);
  }

  const sections: Sect[] = [];
  if (link.tldr || link.description) {
    sections.push({
      id: "summary", title: "Summary", body: (
        <>
          {link.tldr && <p className="max-w-[56ch] font-serif text-[clamp(1.3rem,1.1rem+0.7vw,1.7rem)] leading-[1.42]">{link.tldr}</p>}
          {link.description && link.description !== link.tldr && <p className="mt-5 max-w-[66ch] text-muted-foreground">{link.description}</p>}
          {ai.source === "extractive" && (
            <p className="plate mt-4 text-muted-foreground">Taken from the page&apos;s own description. Set up an AI provider in Settings for a full analysis.</p>
          )}
        </>
      ),
    });
  }
  if (ai.problems_solved?.length) {
    sections.push({
      id: "problems", title: "Problems it solves", body: (
        <ul className="grid gap-3 sm:grid-cols-2">
          {ai.problems_solved.map((p, i) => (
            <Reveal key={p} i={i} className="flex gap-3 border-t pt-3"><span className="blaze mt-1 h-3.5 w-[3px] shrink-0" aria-hidden="true" />{p}</Reveal>
          ))}
        </ul>
      ),
    });
  }
  if (ai.target_audience?.length) {
    sections.push({
      id: "audience", title: "Who it's for", body: (
        <ul className="flex flex-wrap gap-x-6 gap-y-2">{ai.target_audience.map((a) => <li key={a} className="t-3 text-xl">{a}</li>)}</ul>
      ),
    });
  }
  if (ai.key_features?.length) {
    sections.push({
      id: "features", title: "Key features", aside: "Checked against the page text", body: (
        <ul className="border-b">
          {ai.key_features.map((f, i) => (
            <Reveal key={f.name} i={i} className="flex items-baseline justify-between gap-4 border-t py-3">
              <span>{f.name}</span>
              <Verified ok={!!f.verified} quote={f.evidence} />
            </Reveal>
          ))}
        </ul>
      ),
    });
  }
  if (ai.usage && Object.values(ai.usage).some(Boolean)) {
    sections.push({
      id: "usage", title: "When to use it", aside: "AI interpretation", body: (
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {([["use_for", "Useful for"], ["when_to_use", "Use it when"], ["who_should_use", "Best for"],
            ["differentiators", "What sets it apart"], ["limitations", "Limitations"]] as const).map(([k, label]) =>
            ai.usage?.[k] ? (
              <div key={k}><dt className="plate text-muted-foreground">{label}</dt><dd className="mt-1.5">{ai.usage[k]}</dd></div>
            ) : null)}
        </dl>
      ),
    });
  }
  if (ai.alternatives?.length) {
    sections.push({
      id: "alternatives", title: "Alternatives", aside: "AI suggestions, not verified", body: (
        <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {ai.alternatives.map((a) => <li key={a.name}><span className="font-semibold">{a.name}</span>{a.reason && <span className="block text-sm text-muted-foreground">{a.reason}</span>}</li>)}
        </ul>
      ),
    });
  }
  if (link.snippets.length) {
    sections.push({
      id: "snippets", title: `Code (${link.snippets.length})`, body: (
        <div className="flex flex-col gap-3">
          {link.snippets.slice(0, 8).map((s) => <SnippetBlock key={s.id} code={s.code} language={s.language} context={s.context} />)}
        </div>
      ),
    });
  }
  if (link.markdown) {
    sections.push({
      id: "archive", title: "Archived copy", aside: (
        <span className="flex gap-4">
          <Link href={`/links/${link.id}/read`} transitionTypes={["nav-forward"]} className="group transition-colors hover:text-foreground"><span className="ink-link">Reader view</span></Link>
          <button type="button" aria-expanded={showContent} className="group transition-colors hover:text-foreground" onClick={() => setShowContent((v) => !v)}>
            <span className="ink-link">{showContent ? "Hide" : "Show here"}</span>
          </button>
        </span>
      ), body: (
        <AnimatePresence initial={false} mode="wait">
          {showContent ? (
            <motion.div key="md" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring.soft} className="overflow-hidden">
              <Markdown>{link.markdown}</Markdown>
            </motion.div>
          ) : (
            <motion.p key="note" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-muted-foreground">
              {compact(link.extraction?.text_length)} characters saved {ago(link.extraction?.created_at)}, readable even if the site goes away.
            </motion.p>
          )}
        </AnimatePresence>
      ),
    });
  }
  if (related?.length) {
    sections.push({
      id: "related", title: "Related in your library", body: (
        <div className="border-b">{related.map((r, i) => <LinkRow key={r.link.id} link={r.link} index={i} />)}</div>
      ),
    });
  }
  sections.push({
    id: "history", title: "Processing history", body: (
      <ol className="border-l">
        {link.logs.slice(0, 12).map((l, i) => (
          <li key={i} className="relative grid grid-cols-[112px_minmax(0,1fr)] gap-4 py-1.5 pl-5 text-sm">
            <span aria-hidden="true" className={cn("absolute top-3 -left-[3px] size-[5px] rounded-full bg-border", i === 0 && "bg-blaze")} />
            <span className="plate pt-0.5 text-muted-foreground">{ago(l.created_at)}</span>
            <span className={cn(l.level === "error" && "text-destructive", l.level === "warning" && "text-warn")}>{l.message}</span>
          </li>
        ))}
      </ol>
    ),
  });

  return (
    <div className="mt-16 grid gap-14 lg:mt-24 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16 xl:grid-cols-[170px_minmax(0,1fr)_320px]">
      <SectionTrail sections={sections} />
      <div className="flex min-w-0 flex-col gap-14">
        {duplicateOf && (
          <Reveal now className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm">
            <span>This looks like the same page as <Link className="font-semibold underline decoration-blaze underline-offset-4" href={`/links/${duplicateOf.id}`}>{duplicateOf.name}</Link>.</span>
            <Button size="sm" variant="outline" onClick={merge}>Merge into it</Button>
          </Reveal>
        )}
        {sections.map((s) => (
          <section key={s.id} id={`s-${s.id}`} aria-labelledby={`h-${s.id}`} className="scroll-mt-32">
            <Hairline className="mb-4" />
            <Reveal className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id={`h-${s.id}`} className="t-2">{s.title}</h2>
              {s.aside && <span className="text-sm text-muted-foreground">{s.aside}</span>}
            </Reveal>
            <Reveal>{s.body}</Reveal>
          </section>
        ))}
      </div>

      <aside className="flex flex-col gap-10 lg:sticky lg:top-32 lg:self-start">
        <dl className="border-y [&>div+div]:border-t">
          <Fact label="Category"><CategoryMark category={link.category} subcategory={link.subcategory} className="text-sm text-foreground" /></Fact>
          <Fact label="Pricing">
            {pricing?.verified ? (
              <span title={pricing.evidence ? `From the page: “${pricing.evidence}”` : undefined}>
                {[pricing.free_plan && "Free plan", pricing.free_trial && "Free trial", pricing.starting_price && `from ${pricing.starting_price}`,
                  pricing.free_plan === false && "No free plan"].filter(Boolean).join(", ") || "Paid"}
                <span className="block text-xs text-muted-foreground">Confirmed on the page{pricing.checked_at && ` ${ago(pricing.checked_at)}`}</span>
              </span>
            ) : link.has_free_plan !== null && "free_plan" in link.overrides ? (
              <span>{link.has_free_plan ? "Free plan" : "No free plan"} <span className="text-xs text-muted-foreground">(your edit)</span></span>
            ) : (
              <span className="text-muted-foreground">Not shown on the page</span>
            )}
          </Fact>
          {link.is_open_source !== null && <Fact label="Open source">{link.is_open_source ? "Yes" : "No"}</Fact>}
          {gh && (
            <Fact label="GitHub">
              <span>{compact(gh.stars)} stars, {compact(gh.forks)} forks</span>
              <span className="block text-xs text-muted-foreground">
                {[gh.language, gh.license, gh.latest_release?.tag && `release ${gh.latest_release.tag}`, gh.pushed_at && `pushed ${ago(gh.pushed_at)}`]
                  .filter(Boolean).join(", ")}
                {gh.archived && ", archived"}
              </span>
            </Fact>
          )}
          <Fact label="Online">
            {link.availability === "up" ? "Yes" : link.availability === "down" ? <span className="text-destructive">Unreachable</span>
              : link.availability === "redirected" ? "Redirects elsewhere" : "Not checked"}
            <span className="block text-xs text-muted-foreground">Checked {ago(link.last_checked_at)}</span>
          </Fact>
          <Fact label="Saved">{new Date(link.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}</Fact>
          {link.ai && (
            <Fact label="Analysis">
              {link.ai.provider === "extractive" ? "Page metadata only" : `${link.ai.model}`}
              {typeof ai.confidence === "number" && <span className="block text-xs text-muted-foreground">Confidence {Math.round(ai.confidence * 100)}%, {ago(link.ai.created_at)}</span>}
            </Fact>
          )}
          {link.extraction && link.extraction.tech_stack.length > 0 && <Fact label="Built with">{link.extraction.tech_stack.join(", ")}</Fact>}
        </dl>

        <div>
          <h2 className="plate mb-3 text-muted-foreground">Tags</h2>
          {link.tags.length ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {link.tags.map((t) => (
                <li key={t}><Link href={`/links?tag=${encodeURIComponent(t)}`} className="group inline-flex py-0.5"><span className="ink-link">#{t}</span></Link></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No tags yet.</p>}
        </div>

        {link.collections.length > 0 && (
          <div>
            <h2 className="plate mb-3 text-muted-foreground">In collections</h2>
            <ul className="space-y-1">
              {link.collections.map((c) => <li key={c.id}><Link className="group" href={`/collections/${c.id}`}><span className="ink-link">{c.name}</span></Link></li>)}
            </ul>
          </div>
        )}

        <div>
          <h2 className="plate mb-3 text-muted-foreground">Your notes</h2>
          <Notes key={link.notes ?? ""} link={link} />
        </div>
      </aside>
    </div>
  );
}

/** Once the big header has scrolled away, a slim bar carries the name and the main action. */
function TitleBar({ link, show }: { link: LinkCard; show: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.3, ease: ease.out }}
          className="fixed inset-x-0 top-14 z-30 hidden border-b bg-background/95 backdrop-blur-sm md:block">
          <div className="mx-auto flex h-12 max-w-[1440px] items-center gap-3 px-8 lg:px-12">
            <Favicon link={link} size={18} />
            <p className="t-3 min-w-0 flex-1 truncate">{link.name || link.domain}</p>
            <Button size="sm" variant="accent" render={<a href={link.url} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
              Open site <ExternalLink />
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function LinkDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [editing, setEditing] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const topInView = useInView(top, { initial: true });
  const { data: link, error } = useSWR<LinkDetail>(`/api/links/${id}`, {
    refreshInterval: (d) => (d && ACTIVE.includes(d.status) ? 2000 : 0),
  });
  const preview: LinkCard | undefined = link ?? peekLink(id);
  const title = preview?.name ?? preview?.domain;
  useEffect(() => {
    if (title) document.title = `${title} · Cairn`;
  }, [title]);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="py-24">
        <p className="t-2">This link doesn&apos;t exist or was removed.</p>
        <ButtonLink href="/links" variant="outline" className="mt-6">Back to the library</ButtonLink>
      </div>
    );
  }

  return (
    <article>
      <Link href="/links" transitionTypes={["nav-back"]} className="group mb-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" aria-hidden="true" />
        <span className="ink-link">Library</span>
      </Link>
      {link && <Progress link={link} />}
      <div ref={top}>
        {preview ? <Header link={preview} full={link} onEdit={() => setEditing(true)} /> : (
          <div aria-busy="true" aria-label="Loading" className="grid gap-8 lg:grid-cols-2">
            <div className="flex flex-col gap-4"><div className="sheen h-5 w-40 rounded-sm" /><div className="sheen h-24 w-full rounded-sm" /><div className="sheen h-10 w-64 rounded-sm" /></div>
            <div className="sheen aspect-[16/10.5] rounded-lg" />
          </div>
        )}
      </div>
      {link ? <Body link={link} /> : preview && <div className="mt-24 flex justify-center"><BlazeLoader label="Loading details" className="text-2xl" /></div>}
      {preview && <TitleBar link={preview} show={!topInView} />}
      {editing && link && <EditDialog link={link} open={editing} onOpenChange={setEditing} />}
    </article>
  );
}
