import { Skeleton } from '@/components/ui/skeleton';

export function SalesSkeleton({ label = 'Loading sales' }: { label?: string }) {
  return (
    <div className="space-y-6" role="status" aria-label={label}>
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  );
}
