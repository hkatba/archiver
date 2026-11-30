import { ViewTransition } from "react";

// Top-level moves crossfade and rise ("page"); going deeper slides left, coming back slides right.
// Directions come from `transitionTypes` on the links; untyped navigations (browser back) use "page".
const map = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page" };

export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={map} exit={map} default="none">
      {children}
    </ViewTransition>
  );
}
