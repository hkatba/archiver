import { flushSync } from "react-dom";

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };

/**
 * Switch theme with the new one opening as a circle from `origin` (the control that was pressed).
 * Falls back to an instant switch without the View Transitions API or under reduced motion.
 */
export function switchTheme(setTheme: (t: string) => void, next: string, origin?: { x: number; y: number }) {
  const doc = document as VTDocument;
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return setTheme(next);
  const x = origin?.x ?? innerWidth / 2;
  const y = origin?.y ?? 0;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.classList.add("theme-vt");
  const vt = doc.startViewTransition(() => {
    flushSync(() => setTheme(next));
    // next-themes applies the class in an effect; set it here too so the new snapshot is right
    const dark = next === "dark" || (next === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", dark);
    root.classList.toggle("light", !dark);
  });
  vt.ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 620, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" });
  }).catch(() => undefined);
  vt.finished.finally(() => root.classList.remove("theme-vt"));
}

export const originOf = (e: React.MouseEvent) => {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
