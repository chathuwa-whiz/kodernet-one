import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { CUSTOMER_STATUS_LABELS, type CustomerStatus } from '@/modules/crm/types';

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return (
    <Badge
      variant={status === 'inactive' ? 'outline' : 'default'}
      className={cn(status === 'active' && 'bg-brand text-brand-foreground')}
    >
      {CUSTOMER_STATUS_LABELS[status]}
    </Badge>
  );
}
