import { Skeleton } from "@yanpb/ui";

export default function MarketplaceLoading() {
  return (
    <div>
      <div className="border-b border-border">
        <div className="page-container space-y-4 py-10 sm:py-14">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-9 w-2/3 max-w-xl" />
          <Skeleton className="h-4 w-full max-w-2xl" />
          <div className="flex max-w-3xl flex-col gap-3">
            <Skeleton className="h-9 w-full" />
            <div className="flex gap-2">
              <Skeleton className="h-7 w-14 rounded-full" />
              <Skeleton className="h-7 w-14 rounded-full" />
              <Skeleton className="h-7 w-16 rounded-full" />
              <Skeleton className="h-7 w-20 rounded-full" />
            </div>
          </div>
        </div>
      </div>

      <div className="page-container space-y-4 py-8 sm:py-10">
        <Skeleton className="h-4 w-52" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="space-y-3 rounded-lg border border-border bg-card p-5">
              <div className="flex gap-1.5">
                <Skeleton className="h-5 w-14" />
                <Skeleton className="h-5 w-10" />
                <Skeleton className="h-5 w-24" />
              </div>
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
