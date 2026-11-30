export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      <div className="sheen h-14 w-72 max-w-full rounded-sm" />
      <div className="sheen h-4 w-96 max-w-full rounded-sm" />
      <div className="mt-8 h-px bg-border" />
      <div className="sheen mt-4 h-72 w-full rounded-lg opacity-70" />
    </div>
  );
}
