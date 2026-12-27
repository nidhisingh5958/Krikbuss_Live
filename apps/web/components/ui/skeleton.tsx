import { cn } from '@/lib/cn';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-md border border-border-subtle/40 bg-surface-elevated/70',
        className,
      )}
    />
  );
}

export function MatchCardSkeleton() {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface p-6">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-4 w-28" />
      </div>
      <Skeleton className="mt-4 h-6 w-3/4" />
      <Skeleton className="mt-2 h-3.5 w-1/3" />
      <Skeleton className="mt-5 h-16 w-full" />
      <div className="mt-5 flex items-center justify-between border-t border-border-subtle pt-4">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-3.5 w-28" />
      </div>
    </div>
  );
}
