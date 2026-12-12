import { Skeleton } from "@yanpb/ui";

export default function AuthLoading() {
  return (
    <div className="w-full max-w-md space-y-3 rounded-lg border border-border bg-card p-6 shadow-sm">
      <Skeleton className="mx-auto h-6 w-52" />
      <Skeleton className="mx-auto h-4 w-72" />
      <div className="space-y-3 pt-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-28" />
      </div>
    </div>
  );
}
