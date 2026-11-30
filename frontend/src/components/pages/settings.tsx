"use client";

import { Check, Copy, Download, Upload } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { PageHeader } from "@/components/bits";
import { useLinkActions } from "@/components/link-views";
import { Reveal } from "@/components/motion/reveal";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { ago } from "@/lib/format";
import { spring } from "@/lib/motion";
import { switchTheme } from "@/lib/theme-switch";
import type { AIStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

interface SystemStatus {
  ai: AIStatus;
  embeddings: { provider: string; model: string };
  browser_enabled: boolean;
  respect_robots_txt: boolean;
  github_token: boolean;
  queue: Record<string, number>;
}
interface Token { id: string; name: string; created_at: string; last_used_at: string | null }

function Panel({ title, children, description, i }: { title: string; description?: string; children: React.ReactNode; i: number }) {
  return (
    <Reveal i={i} className="grid gap-4 border-t py-9 md:grid-cols-[300px_minmax(0,1fr)] md:gap-12">
      <div>
        <h2 className="t-2">{title}</h2>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </Reveal>
  );
}

function Row({ label, children, tone }: { label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 border-b py-2.5 text-sm last:border-b-0">
      <dt className="plate pt-0.5 text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0", tone)}>{children}</dd>
    </div>
  );
}

function Tokens() {
  const { data, mutate } = useSWR<Token[]>("/api/tokens");
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    const t = await api<{ token: string }>("/api/tokens", { method: "POST", json: { name } });
    setCreated(t.token);
    setCopied(false);
    setName("");
    mutate();
  }
  async function revoke(id: string) {
    await api(`/api/tokens/${id}`, { method: "DELETE" });
    toast.success("Token revoked.");
    mutate();
  }
  return (
    <div className="grid gap-4">
      <AnimatePresence initial={false}>
        {created && (
          <motion.div initial={{ opacity: 0, y: -8, height: 0 }} animate={{ opacity: 1, y: 0, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring.soft} className="overflow-hidden">
            <div className="rounded-lg border-l-4 border-blaze bg-card p-4 text-sm">
              <p className="font-semibold">Copy this token now. It won&apos;t be shown again.</p>
              <div className="mt-2 flex gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{created}</code>
                <Button size="sm" variant="outline" onClick={async () => { await navigator.clipboard.writeText(created); setCopied(true); }}>
                  {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <form onSubmit={create} className="flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token name, e.g. Chrome extension" aria-label="Token name" required />
        <Button type="submit" disabled={!name.trim()}>Create token</Button>
      </form>
      {data && data.length > 0 && (
        <ul className="border-y text-sm">
          <AnimatePresence initial={false}>
            {data.map((t) => (
              <motion.li key={t.id} layout exit={{ opacity: 0, x: -20 }} transition={spring.ui} className="flex items-center justify-between gap-3 border-b py-3 last:border-b-0">
                <span className="min-w-0">
                  <span className="font-semibold">{t.name}</span>
                  <span className="plate block text-muted-foreground">Created {ago(t.created_at)} · last used {ago(t.last_used_at)}</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => revoke(t.id)}>Revoke</Button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Use as <code className="text-[11px]">Authorization: Bearer &lt;token&gt;</code>. Full reference in the <a className="underline decoration-blaze underline-offset-4" href="/api/docs" target="_blank" rel="noreferrer">API docs</a>.
      </p>
    </div>
  );
}

export function SettingsPage() {
  const { data: sys } = useSWR<SystemStatus>("/api/system/status");
  const { theme, setTheme } = useTheme();
  const { refresh } = useLinkActions();
  const fileRef = useRef<HTMLInputElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);

  async function importFile(file: File) {
    try {
      const payload = JSON.parse(await file.text());
      const r = await api<{ restored: number; skipped: number }>("/api/import", { method: "POST", json: payload });
      toast.success(`Restored ${r.restored} links; skipped ${r.skipped} already in your library.`);
      refresh();
    } catch (e) {
      toast.error(e instanceof SyntaxError ? "That file isn't valid JSON." : (e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="How Cairn reads your links, and where your data can go." />
      <Panel i={0} title="AI analysis" description="Summaries, categories and the assistant. Configured on the server in the .env file.">
        {sys ? (
          <dl>
            <Row label="Provider">{sys.ai.provider === "extractive" ? "None (page metadata only)" : sys.ai.provider}</Row>
            {sys.ai.configured && <>
              <Row label="Per-link model">{sys.ai.fast_model}</Row>
              <Row label="Assistant model">{sys.ai.smart_model}</Row>
            </>}
            {sys.ai.missing && <Row label="Missing" tone="text-destructive">{sys.ai.missing}</Row>}
            <Row label="Search embeddings">{sys.embeddings.model} (runs locally)</Row>
            <Row label="Page rendering">{sys.browser_enabled ? "Headless Chromium" : "Plain HTTP only"}</Row>
            <Row label="robots.txt">{sys.respect_robots_txt ? "Respected" : "Ignored"}</Row>
            <Row label="GitHub API">{sys.github_token ? "Authenticated" : "Anonymous (60 requests/hour)"}</Row>
            {!sys.ai.configured && (
              <p className="mt-4 text-sm text-muted-foreground">
                Set <code>AI_PROVIDER</code> to <code>anthropic</code>, <code>openai</code>, <code>gemini</code> or <code>ollama</code> and add the
                matching key in <code>.env</code>, then restart the API and worker. Use Regenerate on a link, or Re-read, to analyze existing links.
              </p>
            )}
          </dl>
        ) : <div className="sheen h-40 rounded-md" aria-busy="true" aria-label="Loading" />}
      </Panel>
      <Panel i={1} title="Appearance" description="The new theme opens from where you click.">
        <div ref={themeRef} className="w-fit">
          <Segmented label="Theme" value={(theme ?? "system") as "system" | "light" | "dark"}
            onChange={(t) => {
              const r = themeRef.current?.getBoundingClientRect();
              switchTheme(setTheme, t, r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined);
            }}
            options={[["system", "System"], ["light", "Light"], ["dark", "Dark"]]} />
        </div>
      </Panel>
      <Panel i={2} title="API tokens" description="For the browser extension, scripts and the future iOS app.">
        <Tokens />
      </Panel>
      <Panel i={3} title="Export and backup" description="Your data is yours. Markdown works with Obsidian and Logseq.">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" nativeButton={false} render={<a href="/api/export?format=json" />}><Download /> Full backup (JSON)</Button>
          <Button variant="outline" nativeButton={false} render={<a href="/api/export?format=markdown" />}><Download /> Markdown notes (ZIP)</Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()}><Upload /> Restore a backup</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }} />
        </div>
      </Panel>
      <Panel i={4} title="Trash" description="Deleted links can be restored.">
        <Link href="/links?deleted=true" className="text-sm underline decoration-blaze underline-offset-4 hover:decoration-foreground">Open the trash</Link>
      </Panel>
    </>
  );
}
