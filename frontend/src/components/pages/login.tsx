"use client";

import { ArrowRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { Logo } from "@/components/bits";
import { BlazeLoader } from "@/components/motion/blaze-loader";
import { Magnetic } from "@/components/motion/magnetic";
import { Reveal } from "@/components/motion/reveal";
import { VariableProximity } from "@/components/motion/variable-proximity";
import { Terrain } from "@/components/terrain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { ease, spring } from "@/lib/motion";

const STEPS = [
  ["Paste", "One link or hundreds, from text, CSV or a bookmarks file."],
  ["Read", "Each page is opened, archived, summarized and filed."],
  ["Find", "Describe the job; get back the tool you saved for it."],
];

export function LoginPage() {
  const router = useRouter();
  const sp = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { mutate } = useSWRConfig();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: { email: string } }>(`/api/auth/${mode}`, { method: "POST", json: { email, password } });
      // Drop anything cached from a previous session (including the 401 from /api/auth/me)
      await mutate(() => true, undefined, { revalidate: false });
      await mutate("/api/auth/me", res.user, { revalidate: false });
      const next = sp.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const login = mode === "login";
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.35fr)_minmax(440px,0.65fr)]">
      {/* Basalt slab: the contour map bends round the cursor; the name swells as you pass over it */}
      <section aria-label="About Cairn" style={{ backgroundImage: "var(--grain)" }}
        className="dark relative isolate flex min-h-[46vh] flex-col justify-between overflow-hidden bg-background px-6 pt-6 pb-8 text-foreground sm:px-10 lg:min-h-dvh lg:px-14 lg:pt-10 lg:pb-12">
        <div aria-hidden="true" className="absolute inset-0 -z-10"><Terrain strength={1.5} /></div>
        <Reveal now quiet className="flex items-center gap-2.5">
          <Logo className="size-7" />
          <span className="plate text-muted-foreground">A library for the links you keep</span>
        </Reveal>
        <div>
          <motion.h1 initial={{ y: "40%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 1.1, ease: ease.out, delay: 0.1 }}
            className="t-hero -ml-[0.04em] text-[clamp(6rem,2rem+17vw,17rem)] leading-[0.8] tracking-[-0.04em]">
            <VariableProximity text="Cairn" from={{ wght: 800, wdth: 62 }} to={{ wght: 900, wdth: 125 }} radius={320} />
          </motion.h1>
          <Reveal now i={3} className="mt-6 max-w-[44ch] text-[1.05rem] leading-relaxed text-foreground/80 sm:mt-8">
            Cairn reads every link you save, writes down what it is for, files it, and finds it again when you describe what you need.
          </Reveal>
          <ol className="mt-10 hidden max-w-3xl grid-cols-3 gap-8 border-t border-foreground/15 pt-6 sm:grid">
            {STEPS.map(([t, d], i) => (
              <Reveal key={t} now i={5 + i}>
                <p className="flex items-center gap-2"><span className="blaze h-3.5 w-1" aria-hidden="true" /><span className="t-3">{t}</span></p>
                <p className="mt-1.5 text-sm text-muted-foreground">{d}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <section className="flex items-center px-6 py-14 sm:px-10 lg:px-16">
        <motion.div layout transition={spring.soft} className="w-full max-w-sm">
          <h2 className="t-1 overflow-clip pb-[0.1em] text-[2.9rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={mode} className="block" initial={{ y: "105%" }} animate={{ y: 0 }} exit={{ y: "-105%" }} transition={{ duration: 0.45, ease: ease.out }}>
                {login ? "Sign in" : "Create your account"}
              </motion.span>
            </AnimatePresence>
          </h2>
          <p className="mt-3 text-sm text-muted-foreground">
            {login ? "Welcome back to your library." : "One account holds one private library."}
          </p>
          <form onSubmit={submit} className="mt-10 grid gap-5">
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" required minLength={8} aria-describedby={!login ? "pw-hint" : undefined}
                autoComplete={login ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)}
                className="h-11" />
              <AnimatePresence initial={false}>
                {!login && (
                  <motion.p id="pw-hint" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={spring.ui} className="overflow-hidden text-xs text-muted-foreground">At least 8 characters.</motion.p>
                )}
              </AnimatePresence>
            </div>
            <AnimatePresence>
              {error && (
                <motion.p role="alert" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} exit={{ opacity: 0 }}
                  transition={{ duration: 0.4 }} className="border-l-2 border-destructive pl-3 text-sm text-destructive">{error}</motion.p>
              )}
            </AnimatePresence>
            <Magnetic className="mt-2 w-full" pull={0.12} max={5}>
              <Button type="submit" size="lg" disabled={busy} className="w-full justify-between">
                {login ? "Sign in" : "Create account"}
                {busy ? <BlazeLoader label="Signing in" /> : <ArrowRight />}
              </Button>
            </Magnetic>
          </form>
          <p className="mt-8 border-t pt-6 text-sm text-muted-foreground">
            {login ? "New here? " : "Already have an account? "}
            <button type="button" className="font-semibold text-foreground underline decoration-blaze decoration-2 underline-offset-4 transition-colors hover:decoration-foreground"
              onClick={() => { setMode(login ? "register" : "login"); setError(null); }}>
              {login ? "Create an account" : "Sign in"}
            </button>
          </p>
        </motion.div>
      </section>
    </main>
  );
}
