"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ChevronDown, Command, House, Library, LogOut, Menu, Moon, Plus, Search, Settings, Sun, X } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useMotionValueEvent, useScroll } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { createContext, useContext, useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Magnetic } from "@/components/motion/magnetic";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, ApiError } from "@/lib/api";
import { ease, spring } from "@/lib/motion";
import { originOf, switchTheme } from "@/lib/theme-switch";
import type { Stats } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AddLinksDialog } from "./add-links-dialog";
import { Logo } from "./bits";
import { CommandPalette } from "./command-palette";

type NavItem = { href: string; label: string; match: (p: string) => boolean; wide?: boolean };
export const NAV: NavItem[] = [
  { href: "/", label: "Home", match: (p) => p === "/" },
  { href: "/links", label: "Library", match: (p) => /^\/(links|favorites|github)(\/|$)/.test(p) },
  { href: "/search", label: "Search", match: (p) => p.startsWith("/search") },
  { href: "/collections", label: "Collections", match: (p) => p.startsWith("/collections") },
  { href: "/categories", label: "Categories", match: (p) => p.startsWith("/categories"), wide: true },
  { href: "/tags", label: "Tags", match: (p) => p.startsWith("/tags"), wide: true },
  { href: "/snippets", label: "Snippets", match: (p) => p.startsWith("/snippets"), wide: true },
];

const ShellContext = createContext({ openAdd: () => {}, openCommand: () => {} });
export const useAddLinks = () => useContext(ShellContext).openAdd;
export const useCommand = () => useContext(ShellContext).openCommand;

/** Desktop nav: a plate follows the pointer, the blaze marks where you are; both travel on a spring. */
function Nav({ pathname }: { pathname: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const wideActive = NAV.find((n) => n.wide && n.match(pathname));
  return (
    <LayoutGroup id="main-nav">
      <nav aria-label="Main" className="hidden items-center md:flex" onPointerLeave={() => setHover(null)}>
        {NAV.map((n) => {
          const on = n.match(pathname);
          return (
            <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} onPointerEnter={() => setHover(n.href)}
              className={cn("relative h-9 items-center pr-3 pl-4 text-[0.875rem] transition-colors duration-200",
                n.wide ? "hidden xl:flex" : "flex",
                on ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")}>
              <AnimatePresence>
                {hover === n.href && (
                  <motion.span layoutId="nav-hover" className="absolute inset-0 -z-10 rounded-md bg-accent"
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={spring.ui} />
                )}
              </AnimatePresence>
              {on && <motion.span layoutId="nav-blaze" className="blaze absolute top-1/2 left-1.5 h-3.5 w-[3px] -translate-y-1/2" transition={spring.ui} />}
              {n.label}
            </Link>
          );
        })}
        <DropdownMenu>
          <DropdownMenuTrigger render={
            <button type="button" className={cn("relative flex h-9 items-center gap-1 pr-2.5 pl-4 text-[0.875rem] transition-colors hover:text-foreground xl:hidden",
              wideActive ? "font-semibold text-foreground" : "text-muted-foreground")} />}>
            {wideActive && <motion.span layoutId="nav-blaze" className="blaze absolute top-1/2 left-1.5 h-3.5 w-[3px] -translate-y-1/2" transition={spring.ui} />}
            {wideActive?.label ?? "More"} <ChevronDown className="size-3.5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44">
            {NAV.filter((n) => n.wide).map((n) => (
              <DropdownMenuItem key={n.href} render={<Link href={n.href} />}>{n.label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    </LayoutGroup>
  );
}

/** While links are being read: a cap stone keeps landing on a little cairn, with the count. */
function Working({ count }: { count: number }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.span initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={spring.settle}>
          <Link href="/#trail" className="flex h-9 items-center gap-2 rounded-md px-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label={`${count} ${count === 1 ? "link is" : "links are"} being read`}>
            <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
              <ellipse cx="10" cy="17" rx="7.5" ry="2.4" fill="currentColor" />
              <ellipse cx="10" cy="12.2" rx="5.2" ry="2" fill="currentColor" opacity="0.7" />
              <motion.rect x="8.6" y="2" width="2.8" height="5.2" rx="0.6" fill="var(--blaze)"
                animate={{ y: [-4, 2, 2, -4], opacity: [0, 1, 1, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut", times: [0, 0.35, 0.8, 1] }} />
            </svg>
            <span className="plate whitespace-nowrap">{count}<span className="hidden xl:inline"> reading</span></span>
          </Link>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function Account({ email, onSignOut }: { email?: string; onSignOut: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={
        <button type="button" aria-label="Account and settings"
          className="press grid size-9 place-items-center rounded-md border border-input bg-card text-[0.8rem] font-semibold uppercase hover:border-foreground/40" />}>
        {email?.charAt(0) ?? "·"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{email ?? "Signed in"}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/settings" />}><Settings /> Settings</DropdownMenuItem>
        <DropdownMenuItem onClick={(e) => switchTheme(setTheme, resolvedTheme === "dark" ? "light" : "dark", originOf(e))}>
          <Sun className="hidden dark:block" /><Moon className="dark:hidden" /> {resolvedTheme === "dark" ? "Light" : "Dark"} theme
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onSignOut}><LogOut /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Wordmark() {
  return (
    <Link href="/" className="group flex items-center gap-2" aria-label="Cairn, home">
      <Logo className="size-7 text-foreground transition-transform duration-500 ease-(--ease-out) group-hover:-translate-y-0.5" />
      <span className="display text-[1.45rem] leading-none tracking-[-0.03em]">Cairn</span>
    </Link>
  );
}

/** Phones: a thumb-reach dock with the four places you go most and the add button in the middle. */
function Dock({ pathname, onAdd, onMenu }: { pathname: string; onAdd: () => void; onMenu: () => void }) {
  const items = [
    { href: "/", label: "Home", icon: House, on: NAV[0].match(pathname) },
    { href: "/links", label: "Library", icon: Library, on: NAV[1].match(pathname) },
    null,
    { href: "/search", label: "Search", icon: Search, on: NAV[2].match(pathname) },
  ];
  return (
    <nav aria-label="Quick" style={{ viewTransitionName: "site-dock" }}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden">
      <LayoutGroup id="dock">
        <div className="grid h-16 grid-cols-5">
          {items.map((it) => it ? (
            <Link key={it.href} href={it.href} aria-current={it.on ? "page" : undefined}
              className={cn("relative flex flex-col items-center justify-center gap-1 text-[0.6875rem]", it.on ? "text-foreground" : "text-muted-foreground")}>
              {it.on && <motion.span layoutId="dock-blaze" className="blaze absolute top-0 h-[3px] w-6" transition={spring.ui} />}
              <it.icon className="size-5" aria-hidden="true" />
              {it.label}
            </Link>
          ) : (
            <div key="add" className="grid place-items-center">
              <motion.button type="button" onClick={onAdd} whileTap={{ scale: 0.9 }} transition={spring.press} aria-label="Add links"
                className="grid size-12 place-items-center rounded-lg bg-blaze text-[#11120f] shadow-[0_10px_24px_-10px_var(--blaze)]">
                <Plus className="size-6" />
              </motion.button>
            </div>
          ))}
          <button type="button" onClick={onMenu} className="flex flex-col items-center justify-center gap-1 text-[0.6875rem] text-muted-foreground" aria-label="Open menu">
            <Menu className="size-5" aria-hidden="true" />
            Menu
          </button>
        </div>
      </LayoutGroup>
    </nav>
  );
}

/** Phones: every place, set large, rising in one after another. */
function MenuSheet({ open, onOpenChange, pathname, email, onSignOut }: {
  open: boolean; onOpenChange: (o: boolean) => void; pathname: string; email?: string; onSignOut: () => void;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const places = [...NAV, { href: "/favorites", label: "Favorites", match: (p: string) => p === "/favorites" }, { href: "/settings", label: "Settings", match: (p: string) => p.startsWith("/settings") }];
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup aria-label="Menu"
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] outline-none transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 md:hidden">
          <div className="flex h-14 shrink-0 items-center justify-between">
            <Wordmark />
            <DialogPrimitive.Close aria-label="Close menu" className="press -mr-2 grid size-11 place-items-center rounded-md hover:bg-accent">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <nav aria-label="Main" className="mt-6 flex-1">
            <ul>
              {places.map((n, i) => {
                const on = n.match(pathname);
                return (
                  <li key={n.href} className="overflow-clip border-b">
                    <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} transition={{ duration: 0.6, ease: ease.out, delay: 0.04 + i * 0.04 }}>
                      <Link href={n.href} aria-current={on ? "page" : undefined}
                        className={cn("t-1 flex min-h-14 items-center gap-3 py-2 text-[2.6rem]", !on && "text-muted-foreground")}>
                        {on && <span className="blaze h-8 w-1.5" aria-hidden="true" />}
                        {n.label}
                      </Link>
                    </motion.div>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="mt-8 flex items-center gap-2">
            <span className="plate min-w-0 flex-1 truncate text-muted-foreground">{email}</span>
            <Button variant="outline" size="icon" aria-label="Switch theme"
              onClick={(e) => switchTheme(setTheme, resolvedTheme === "dark" ? "light" : "dark", originOf(e))}>
              <Sun className="hidden dark:block" /><Moon className="dark:hidden" />
            </Button>
            <Button variant="outline" onClick={onSignOut}><LogOut /> Sign out</Button>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [command, setCommand] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { mutate } = useSWRConfig();
  const { data: me, error } = useSWR<{ email: string }>("/api/auth/me", { shouldRetryOnError: false });
  const { data: stats } = useSWR<Stats>(me ? "/api/stats" : null, { refreshInterval: (d) => (d && d.in_progress > 0 ? 2500 : 0) });
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 8));

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [error, pathname, router]);

  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname); // close the phone menu after navigating
    setMenuOpen(false);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommand((o) => !o);
      } else if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "n" || e.key === "/")) {
        e.preventDefault();
        if (e.key === "n") setAdding(true);
        else setCommand(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    await mutate(() => true, undefined, { revalidate: false });
    router.replace("/login");
  }

  return (
    <ShellContext.Provider value={{ openAdd: () => setAdding(true), openCommand: () => setCommand(true) }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Skip to content
      </a>
      <header style={{ viewTransitionName: "site-header" }} data-scrolled={scrolled || undefined}
        className="sticky top-0 z-40 border-b border-transparent bg-background/92 backdrop-blur-sm transition-colors duration-300 data-scrolled:border-border">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-4 px-4 sm:px-8 lg:gap-6 lg:px-12">
          <Wordmark />
          <Nav pathname={pathname} />
          <div className="ml-auto flex items-center gap-1.5">
            <Working count={stats?.in_progress ?? 0} />
            <button type="button" onClick={() => setCommand(true)}
              className="press hidden h-9 w-56 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-muted-foreground hover:border-foreground/40 hover:text-foreground lg:flex">
              <Search className="size-4" aria-hidden="true" /> Find or jump to…
              <kbd className="ml-auto rounded-sm border px-1 py-px">Ctrl K</kbd>
            </button>
            <button type="button" onClick={() => setCommand(true)} aria-label="Find or jump to (Ctrl K)"
              className="press grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden">
              <Command className="size-4" />
            </button>
            <Magnetic className="hidden md:inline-flex">
              <Button variant="accent" onClick={() => setAdding(true)} title="Add links (N)" className="gap-1.5">
                <Plus /> Add links
              </Button>
            </Magnetic>
            <Account email={me?.email} onSignOut={signOut} />
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[1440px] overflow-x-clip px-4 pt-8 pb-28 sm:px-8 sm:pt-12 md:pb-16 lg:px-12">
        {children}
      </main>

      <footer className="mx-auto hidden w-full max-w-[1440px] items-center justify-between gap-6 border-t px-8 py-6 text-muted-foreground md:flex lg:px-12">
        <span className="flex items-center gap-2"><Logo className="size-4" /><span className="plate">Cairn: your links, read and filed</span></span>
        <span className="plate flex gap-5">
          <span><kbd className="mr-1.5 rounded-sm border px-1 py-px">N</kbd>add links</span>
          <span><kbd className="mr-1.5 rounded-sm border px-1 py-px">Ctrl K</kbd>find or jump</span>
          {stats?.ai && <span>{stats.ai.configured ? `Analysis: ${stats.ai.provider}` : "No AI provider set"}</span>}
        </span>
      </footer>

      <Dock pathname={pathname} onAdd={() => setAdding(true)} onMenu={() => setMenuOpen(true)} />
      <MenuSheet open={menuOpen} onOpenChange={setMenuOpen} pathname={pathname} email={me?.email} onSignOut={signOut} />
      <CommandPalette open={command} onOpenChange={setCommand} onAdd={() => { setCommand(false); setAdding(true); }} />
      <AddLinksDialog open={adding} onOpenChange={setAdding} />
    </ShellContext.Provider>
  );
}
