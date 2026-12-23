import { Skeleton } from "@/components/ui/skeleton";

export default function DiscoverLoading() {
  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-3 h-11 w-72 sm:w-96" />
      <Skeleton className="mt-3 h-4 w-full max-w-xl" />
      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <Skeleton className="h-[290px] rounded-[20px]" />
        <Skeleton className="h-[290px] rounded-[20px]" />
        <Skeleton className="h-[290px] rounded-[20px]" />
      </div>
    </div>
  );
}
