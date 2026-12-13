import { Skeleton } from "@/components/ui/skeleton";

export default function RelaxLoading() {
  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-5 px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
      {/* Header */}
      <div className="space-y-2">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-56 sm:w-72" />
        <Skeleton className="h-4 w-72 sm:w-96" />
      </div>

      {/* Break Guard Bar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-2xl" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-52" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
      </div>

      {/* Tab Strip */}
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={idx} className="h-9 w-28 rounded-full" />
        ))}
      </div>

      {/* Main 2-column Interactive Area */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-[380px] rounded-[20px]" />
        <Skeleton className="h-[380px] rounded-[20px]" />
      </div>
    </div>
  );
}
