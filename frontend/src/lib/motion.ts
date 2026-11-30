import type { Transition, Variants } from "motion/react";

/*
  The motion language. Three intensities:
  - expressive: things the user acts on or should notice first (headlines, the skyline, primary actions)
  - steady: content arriving (cards, rows, sections)
  - quiet: state changes in place (toggles, markers, hovers)
  Arrivals ease out (fast start, long settle); departures ease in and are always shorter than arrivals.
*/

export const ease = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
  in: [0.55, 0, 1, 0.45],
} as const;

export const dur = { micro: 0.14, ui: 0.26, enter: 0.55, reveal: 0.85, scene: 1.2 } as const;

export const spring = {
  /** Press and release, small things */
  press: { type: "spring", visualDuration: 0.18, bounce: 0.35 },
  /** Markers, thumbs, reflows: arrives without wobbling */
  ui: { type: "spring", visualDuration: 0.38, bounce: 0.12 },
  /** Something put down: a stone, a toast, a chip */
  settle: { type: "spring", visualDuration: 0.55, bounce: 0.32 },
  /** Large surfaces */
  soft: { type: "spring", visualDuration: 0.6, bounce: 0 },
} satisfies Record<string, Transition>;

/** Stagger steps; lists stop staggering after `cap` items so long lists never wait on it. */
export const step = { tight: 0.03, list: 0.045, cards: 0.065, cap: 12 } as const;
export const staggerDelay = (i: number, each: number = step.list, base = 0) => base + Math.min(i, step.cap) * each;

/** Steady arrival: rise a little and fade in. */
export const rise: Variants = {
  hidden: { opacity: 0, y: 22 },
  show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { duration: dur.enter, ease: ease.out, delay: staggerDelay(i) } }),
};

/** Quiet arrival. */
export const fade: Variants = {
  hidden: { opacity: 0 },
  show: (i: number = 0) => ({ opacity: 1, transition: { duration: dur.ui, ease: "easeOut", delay: staggerDelay(i, step.tight) } }),
};

/** Expressive arrival for big type: the line rises out of its own baseline (parent clips). */
export const mask: Variants = {
  hidden: { y: "108%" },
  show: (delay: number = 0) => ({ y: 0, transition: { duration: dur.reveal, ease: ease.out, delay } }),
};

/** Pictures: wiped up into the frame while the picture settles from a slight zoom. */
export const wipe: Variants = {
  hidden: { clipPath: "inset(100% 0% 0% 0%)" },
  show: { clipPath: "inset(0% 0% 0% 0%)", transition: { duration: 1, ease: ease.inOut } },
};

/** Viewport options for scroll reveals: play once, a little before the element is fully in. */
export const inView = { once: true, margin: "0px 0px -8% 0px" } as const;
