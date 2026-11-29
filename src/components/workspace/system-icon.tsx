import {
  Contact,
  KeyRound,
  Landmark,
  LifeBuoy,
  Megaphone,
  Package,
  Receipt,
  ShieldCheck,
  UsersRound,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import type { SystemId } from '@/modules/workspace/systems';

export const SYSTEM_ICONS: Record<SystemId, LucideIcon> = {
  identity: ShieldCheck,
  customers: Contact,
  sales: Receipt,
  products: Package,
  inventory: Warehouse,
  marketing: Megaphone,
  people: UsersRound,
  finance: Landmark,
  licensing: KeyRound,
  support: LifeBuoy,
};
