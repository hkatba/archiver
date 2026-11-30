import { cn } from "@/lib/utils";

/** Loading: three trail blazes painted one after another. */
export function BlazeLoader({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <span role="status" aria-label={label} className={cn("inline-flex h-[1em] items-end gap-[3px]", className)}>
      {[0, 1, 2].map((i) => (
        <span key={i} className="blaze-step blaze h-full origin-bottom" style={{ "--i": i } as React.CSSProperties} />
      ))}
    </span>
  );
}
