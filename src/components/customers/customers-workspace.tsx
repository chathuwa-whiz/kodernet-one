import Link from 'next/link';
import { cn } from 'cn';
import { Building2, CircleOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  CUSTOMER_STATUS_LABELS,
  customerNumber,
  type CustomerListView,
} from '@/modules/crm/types';
import { AddCustomerDialog, ConvertLeadSelectorDialog } from './customers-forms';
import { CustomerStatusBadge } from './customers-ui';

function href(params: { status?: string; q?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.status && params.status !== 'active') query.set('status', params.status);
  if (params.q) query.set('q', params.q);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/customers?${text}` : '/customers';
}

export function CustomersWorkspace({ view }: { view: CustomerListView }) {
  const canManage = view.actorPermissions.includes('customers.manage');
  const { filter, counts } = view;
  const tiles = [
    { key: 'active', icon: Building2, label: 'Active customers', value: counts.active, note: 'Established accounts', to: href({}) },
    { key: 'inactive', icon: CircleOff, label: 'Inactive', value: counts.inactive, note: 'Kept for historical records', to: href({ status: 'inactive' }) },
  ];
  const tabs = [
    { key: 'active', label: CUSTOMER_STATUS_LABELS.active },
    { key: 'inactive', label: CUSTOMER_STATUS_LABELS.inactive },
    { key: 'all', label: 'All' },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Customers</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
          Canonical Kodernet customer records. Prospect leads are converted or linked explicitly rather than matched by name, keeping orders, invoices and POS licenses connected.
        </p>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {view.convertibleLeads.length > 0 && <ConvertLeadSelectorDialog leads={view.convertibleLeads} />}
            <AddCustomerDialog />
          </div>
        )}
      </div>

      <section aria-label="Customers summary" data-ui="customers-summary" className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {tiles.map(({ key, icon: Icon, label, value, note, to }) => (
          <Link key={key} href={to} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5" />
              {label}
            </span>
            <span className="text-base font-medium tabular-nums text-foreground">{value}</span>
            <span className="text-xs text-muted-foreground">{note}</span>
          </Link>
        ))}
      </section>

      <section aria-labelledby="customers-heading" className="space-y-3">
        <h2 id="customers-heading" className="sr-only">
          Customer list
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Customer status" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={href({ status: tab.key, q: filter.q })}
                aria-current={filter.status === tab.key ? 'page' : undefined}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  filter.status === tab.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </Link>
            ))}
          </nav>
          <form action="/customers" method="get" role="search" className="flex flex-wrap items-center gap-2" data-ui="customer-search">
            {filter.status !== 'active' && <input type="hidden" name="status" value={filter.status} />}
            <label className="sr-only" htmlFor="customer-q">
              Search customers
            </label>
            <Input id="customer-q" name="q" defaultValue={filter.q} placeholder="Search business, city or BRN" maxLength={60} className="w-48 sm:w-64" />
            <Button type="submit" variant="outline" size="sm">
              Search
            </Button>
          </form>
        </div>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.customers.length ? (
            <Table data-ui="customers-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead className="hidden sm:table-cell">Primary contact</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Leads · Orders</TableHead>
                  <TableHead className="text-right">Licenses</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.customers.map((customer) => (
                  <TableRow key={customer.id}>
                    <TableCell className="align-top text-xs whitespace-normal">
                      <Link href={`/customers/${customer.id}`} className="font-medium text-foreground hover:underline">
                        {customerNumber(customer.id)} · {customer.businessName}
                      </Link>
                      {(customer.city || customer.registrationNo) && (
                        <p className="text-muted-foreground">
                          {[customer.city, customer.registrationNo].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden align-top text-xs sm:table-cell">
                      {customer.primaryContactName ? (
                        <>
                          <span className="text-foreground">{customer.primaryContactName}</span>
                          <p className="text-muted-foreground">
                            {[customer.primaryContactPhone, customer.primaryContactEmail].filter(Boolean).join(' · ')}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <CustomerStatusBadge status={customer.status} />
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-xs tabular-nums md:table-cell">
                      {customer.leadCount} · {customer.orderCount}
                    </TableCell>
                    <TableCell className="text-right align-top text-xs tabular-nums">
                      {customer.licenseCount}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">
              No customers match this view. {canManage ? 'Create a customer account or convert a sales lead to start.' : ''}
            </p>
          )}
          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link href={href({ status: filter.status, q: filter.q, page: filter.page - 1 })} className="hover:text-foreground">
                  Previous
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link href={href({ status: filter.status, q: filter.q, page: filter.page + 1 })} className="hover:text-foreground">
                  Next
                </Link>
              )}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
