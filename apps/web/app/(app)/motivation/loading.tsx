import { Skeleton } from "@/components/ui/skeleton";

export default function MotivationLoading() {
  return (
    <div className="mx-auto w-full max-w-[1180px] space-y-5 px-5 py-8 sm:px-8 sm:py-10">
      <div className="space-y-2">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-[74px] rounded-2xl" />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-7 w-24 rounded-full" />
        ))}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-[210px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
