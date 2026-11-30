import Link from 'next/link';
import { cn } from 'cn';
import { AlertTriangle, BookmarkCheck, Boxes, ClipboardList } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { formatCalendarDate, formatColomboInstant, formatMoney } from '@/lib/format';
import { orderNumber } from '@/modules/sales/types';
import {
  MOVEMENT_KINDS,
  MOVEMENT_KIND_LABELS,
  PO_STATUSES,
  PO_STATUS_LABELS,
  RESERVATION_STATUSES,
  RESERVATION_STATUS_LABELS,
  SERIAL_STATUSES,
  SERIAL_STATUS_LABELS,
  SUPPLIER_STATUSES,
  SUPPLIER_STATUS_LABELS,
  poNumber,
  reservationNumber,
  supplierNumber,
  type InventoryTab,
  type InventoryWorkspaceView,
} from '@/modules/inventory/types';
import {
  AdjustStockDialog,
  AssignReservationSerialsDialog,
  ConfigureSkuDialog,
  EditSupplierDialog,
  FulfillReservationDialog,
  NewPurchaseOrderDialog,
  NewSupplierDialog,
  ReleaseReservationDialog,
  ReserveOrderStockDialog,
  ReturnSerialDialog,
  ToggleSupplierStatusDialog,
} from './inventory-forms';
import {
  MovementKindBadge,
  PurchaseOrderStatusBadge,
  ReservationStatusBadge,
  SerialStatusBadge,
  SupplierStatusBadge,
} from './inventory-ui';

function href(params: { tab?: InventoryTab | string; status?: string; q?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.tab && params.tab !== 'stock') query.set('tab', params.tab);
  if (params.status && params.status !== 'all') query.set('status', params.status);
  if (params.q) query.set('q', params.q);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/inventory?${text}` : '/inventory';
}

export function InventoryWorkspace({ view }: { view: InventoryWorkspaceView }) {
  const canManage = view.actorPermissions.includes('inventory.manage');
  const canReadSales = view.actorPermissions.includes('sales.read');
  const canReadLicensing = view.actorPermissions.includes('licensing.read');
  const canReadProducts = view.actorPermissions.includes('products.read');
  const { counts, filter, tab } = view;

  const tiles = [
    {
      key: 'stock',
      icon: Boxes,
      label: 'On-hand warehouse stock',
      value: `${counts.onHandTotal} (${counts.onHandTotal - counts.reservedTotal} avail)`,
      note: `${counts.skuCount} tracked SKUs · ${counts.serialInStockCount} serials in stock`,
      to: href({ tab: 'stock' }),
      warn: false,
    },
    {
      key: 'reservations',
      icon: BookmarkCheck,
      label: 'Reserved for orders',
      value: `${counts.reservedTotal} units`,
      note: `${counts.activeReservationCount} active order reservation(s)`,
      to: href({ tab: 'reservations', status: 'reserved' }),
      warn: false,
    },
    {
      key: 'po',
      icon: ClipboardList,
      label: 'Open purchase orders',
      value: counts.openPoCount,
      note: 'Draft, ordered or partially received',
      to: href({ tab: 'purchase_orders' }),
      warn: false,
    },
    {
      key: 'low',
      icon: AlertTriangle,
      label: 'Low stock alerts',
      value: counts.lowStockCount,
      note: counts.lowStockCount > 0 ? 'At or below reorder level' : 'All SKUs above reorder level',
      to: href({ tab: 'stock', status: 'low' }),
      warn: counts.lowStockCount > 0,
    },
  ];

  const primaryTabs: { key: InventoryTab; label: string }[] = [
    { key: 'stock', label: 'Stock' },
    { key: 'purchase_orders', label: 'Purchase orders' },
    { key: 'reservations', label: 'Reservations' },
    { key: 'serials', label: 'Serial units' },
    { key: 'suppliers', label: 'Suppliers' },
    { key: 'movements', label: 'Movements' },
  ];

  const statusFilters =
    tab === 'stock'
      ? [
          { key: 'all', label: 'All SKUs' },
          { key: 'available', label: 'Available (>0)' },
          { key: 'low', label: 'Low stock' },
          { key: 'serialized', label: 'Serialized' },
        ]
      : tab === 'purchase_orders'
        ? [
            { key: 'all', label: 'All' },
            ...PO_STATUSES.map((s) => ({ key: s, label: PO_STATUS_LABELS[s] })),
          ]
        : tab === 'reservations'
          ? [
              { key: 'all', label: 'All' },
              ...RESERVATION_STATUSES.map((s) => ({ key: s, label: RESERVATION_STATUS_LABELS[s] })),
            ]
          : tab === 'serials'
            ? [
                { key: 'all', label: 'All' },
                ...SERIAL_STATUSES.map((s) => ({ key: s, label: SERIAL_STATUS_LABELS[s] })),
              ]
            : tab === 'suppliers'
              ? [
                  { key: 'all', label: 'All' },
                  ...SUPPLIER_STATUSES.map((s) => ({ key: s, label: SUPPLIER_STATUS_LABELS[s] })),
                ]
              : [
                  { key: 'all', label: 'All' },
                  ...MOVEMENT_KINDS.map((k) => ({ key: k, label: MOVEMENT_KIND_LABELS[k] })),
                ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Inventory &amp; Procurement</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
          Approved suppliers, purchase orders, non-negative warehouse stock, unique hardware serial units, and atomic sales order reservations.
        </p>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <NewSupplierDialog />
            <NewPurchaseOrderDialog
              suppliers={view.supplierOptions}
              products={view.products}
              defaultDate={view.today}
            />
            <AdjustStockDialog products={view.products} />
            <ReserveOrderStockDialog orders={view.confirmedOrders} products={view.products} />
          </div>
        )}
      </div>

      <section
        aria-label="Inventory summary"
        data-ui="inventory-summary"
        className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0"
      >
        {tiles.map(({ key, icon: Icon, label, value, note, to, warn }) => (
          <Link
            key={key}
            href={to}
            className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60"
          >
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className={cn('size-3.5', warn && 'text-destructive')} />
              {label}
            </span>
            <span className={cn('text-base font-medium tabular-nums text-foreground', warn && 'text-destructive')}>
              {value}
            </span>
            <span className="text-xs text-muted-foreground">{note}</span>
          </Link>
        ))}
      </section>

      <section aria-labelledby="inventory-section-heading" className="space-y-3">
        <h2 id="inventory-section-heading" className="sr-only">
          Inventory queues
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Inventory section" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {primaryTabs.map((item) => (
              <Link
                key={item.key}
                href={href({ tab: item.key })}
                aria-current={tab === item.key ? 'page' : undefined}
                data-ui={`inventory-tab-${item.key}`}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  tab === item.key
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <form action="/inventory" method="get" role="search" className="flex flex-wrap items-center gap-2" data-ui="inventory-search">
            {tab !== 'stock' && <input type="hidden" name="tab" value={tab} />}
            {filter.status !== 'all' && <input type="hidden" name="status" value={filter.status} />}
            <label className="sr-only" htmlFor="inventory-q">
              Search inventory
            </label>
            <Input
              id="inventory-q"
              name="q"
              defaultValue={filter.q}
              placeholder="Search SKU, serial, supplier or order"
              maxLength={60}
              className="w-52 sm:w-64"
            />
            <Button type="submit" variant="outline" size="sm">
              Search
            </Button>
            {filter.q && (
              <Link href={href({ tab, status: filter.status })} className="text-xs text-muted-foreground hover:text-foreground">
                Clear
              </Link>
            )}
          </form>
        </div>

        <nav aria-label="Status filter" className="flex flex-wrap gap-1.5">
          {statusFilters.map((f) => (
            <Link
              key={f.key}
              href={href({ tab, status: f.key, q: filter.q })}
              aria-current={filter.status === f.key ? 'page' : undefined}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                filter.status === f.key
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border/70 bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {tab === 'stock' && (
            view.stock.length ? (
              <Table data-ui="inventory-stock">
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU · Product</TableHead>
                    <TableHead>Tracking</TableHead>
                    <TableHead className="text-right">On hand</TableHead>
                    <TableHead className="text-right">Reserved</TableHead>
                    <TableHead className="text-right">Available</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.stock.map((s) => (
                    <TableRow key={s.productId}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        {canReadProducts ? (
                          <Link href={`/products/${s.productId}`} className="font-medium text-foreground hover:underline">
                            {s.sku} · {s.productName}
                          </Link>
                        ) : (
                          <span className="font-medium text-foreground">
                            {s.sku} · {s.productName}
                          </span>
                        )}
                        <p className="text-muted-foreground">
                          {s.kind}
                          {s.reorderLevel > 0 ? ` · Reorder ≤ ${s.reorderLevel}` : ''}
                        </p>
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        <Badge variant={s.requiresSerial ? 'secondary' : 'outline'}>
                          {s.requiresSerial ? `Serialized (${s.inStockSerialCount})` : 'Bulk qty'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right align-top text-xs tabular-nums">{s.onHandQty}</TableCell>
                      <TableCell className="text-right align-top text-xs tabular-nums">{s.reservedQty}</TableCell>
                      <TableCell className="text-right align-top text-xs font-medium tabular-nums">
                        <span className={s.lowStock ? 'text-destructive' : 'text-foreground'}>
                          {s.availableQty}
                        </span>
                        {s.lowStock && <p className="text-destructive">Low stock</p>}
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          <ConfigureSkuDialog stock={s} />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No stock balances recorded yet.</p>
            )
          )}

          {tab === 'purchase_orders' && (
            view.purchaseOrders.length ? (
              <Table data-ui="inventory-pos">
                <TableHeader>
                  <TableRow>
                    <TableHead>PO</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Units received</TableHead>
                    <TableHead className="text-right">Subtotal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.purchaseOrders.map((po) => (
                    <TableRow key={po.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <Link
                          href={`/inventory/purchase-orders/${po.id}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {poNumber(po.id)}
                        </Link>
                        <p className="text-muted-foreground">
                          {[po.reference, po.expectedOn ? `Due ${formatCalendarDate(po.expectedOn)}` : null]
                            .filter(Boolean)
                            .join(' · ') || `${po.lineCount} line(s)`}
                        </p>
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <span className="text-foreground">{po.supplierCode} · {po.supplierName}</span>
                      </TableCell>
                      <TableCell className="align-top">
                        <PurchaseOrderStatusBadge status={po.status} />
                      </TableCell>
                      <TableCell className="hidden text-right align-top text-xs tabular-nums md:table-cell">
                        {po.unitsReceived} / {po.unitsOrdered}
                      </TableCell>
                      <TableCell className="text-right align-top text-xs font-medium tabular-nums">
                        {formatMoney(po.subtotal, po.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No purchase orders match this view.</p>
            )
          )}

          {tab === 'reservations' && (
            view.reservations.length ? (
              <Table data-ui="inventory-reservations">
                <TableHeader>
                  <TableRow>
                    <TableHead>Reservation · Order</TableHead>
                    <TableHead>SKU · Qty</TableHead>
                    <TableHead>Serials</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.reservations.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <p className="font-medium text-foreground">
                          {reservationNumber(r.id)} ·{' '}
                          {canReadSales ? (
                            <Link href={`/sales/orders/${r.orderId}`} className="hover:underline">
                              {orderNumber(r.orderId)}
                            </Link>
                          ) : (
                            orderNumber(r.orderId)
                          )}
                        </p>
                        <p className="text-muted-foreground">{r.orderBusinessName}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <span className="font-medium text-foreground">{r.sku}</span> · {r.quantity} unit(s)
                        <p className="text-muted-foreground">{r.productName}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        {r.assignedSerials.length > 0 ? (
                          <span className="font-mono text-foreground">{r.assignedSerials.join(', ')}</span>
                        ) : (
                          <span className="text-muted-foreground">
                            {r.requiresSerial ? 'Pending serial scan' : 'Bulk'}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <ReservationStatusBadge status={r.status} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          {r.status === 'reserved' ? (
                            <div className="inline-flex flex-wrap justify-end gap-1">
                              {r.requiresSerial && <AssignReservationSerialsDialog reservation={r} />}
                              <FulfillReservationDialog reservation={r} devices={view.devices} />
                              <ReleaseReservationDialog reservation={r} />
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No stock reservations match this filter.</p>
            )
          )}

          {tab === 'serials' && (
            view.serials.length ? (
              <Table data-ui="inventory-serials">
                <TableHeader>
                  <TableRow>
                    <TableHead>Serial number</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>Traceability</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.serials.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="align-top font-mono text-xs font-medium text-foreground">
                        {u.serialNumber}
                      </TableCell>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <span className="font-medium text-foreground">{u.sku}</span>
                        <p className="text-muted-foreground">{u.productName}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs text-muted-foreground whitespace-normal">
                        {u.purchaseOrderId && (
                          <Link href={`/inventory/purchase-orders/${u.purchaseOrderId}`} className="block hover:underline">
                            {poNumber(u.purchaseOrderId)}
                          </Link>
                        )}
                        {u.orderId && <span>{orderNumber(u.orderId)} · </span>}
                        {u.machineId && (
                          canReadLicensing ? (
                            <Link href={`/licensing/devices/${encodeURIComponent(u.machineId)}`} className="hover:underline">
                              {u.deviceLabel ?? u.machineId}
                            </Link>
                          ) : (
                            <span>{u.deviceLabel ?? u.machineId}</span>
                          )
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <SerialStatusBadge status={u.status} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          {u.status === 'dispatched' ? (
                            <ReturnSerialDialog serial={u} />
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No serialized hardware units recorded.</p>
            )
          )}

          {tab === 'suppliers' && (
            view.suppliers.length ? (
              <Table data-ui="inventory-suppliers">
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="hidden sm:table-cell">Contact</TableHead>
                    <TableHead>Currency · Lead</TableHead>
                    <TableHead>Status</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.suppliers.map((sup) => (
                    <TableRow key={sup.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <p className="font-medium text-foreground">
                          {supplierNumber(sup.id)} · {sup.code}
                        </p>
                        <p className="text-muted-foreground">{sup.name}</p>
                      </TableCell>
                      <TableCell className="hidden align-top text-xs text-muted-foreground sm:table-cell">
                        <p className="text-foreground">{sup.contactName ?? '—'}</p>
                        <p>{[sup.phone, sup.email].filter(Boolean).join(' · ') || '—'}</p>
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        <span>{sup.currency}</span>
                        <span className="text-muted-foreground">
                          {sup.leadTimeDays !== null ? ` · ${sup.leadTimeDays}d` : ''} · {sup.poCount} PO(s)
                        </span>
                      </TableCell>
                      <TableCell className="align-top">
                        <SupplierStatusBadge status={sup.status} />
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1">
                            <EditSupplierDialog supplier={sup} />
                            <ToggleSupplierStatusDialog supplier={sup} />
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No suppliers recorded yet.</p>
            )
          )}

          {tab === 'movements' && (
            view.movements.length ? (
              <Table data-ui="inventory-movements">
                <TableHeader>
                  <TableRow>
                    <TableHead>Movement</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead className="text-right">On hand Δ</TableHead>
                    <TableHead className="text-right">Reserved Δ</TableHead>
                    <TableHead className="hidden text-right md:table-cell">After (OH / Res)</TableHead>
                    <TableHead className="hidden sm:table-cell">Note · Actor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.movements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="align-top">
                        <MovementKindBadge kind={m.kind} />
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatColomboInstant(m.createdAt)}
                        </p>
                      </TableCell>
                      <TableCell className="align-top text-xs">
                        <span className="font-medium text-foreground">{m.sku}</span>
                        {m.serialNumber && <p className="font-mono text-muted-foreground">{m.serialNumber}</p>}
                      </TableCell>
                      <TableCell className="text-right align-top text-xs tabular-nums">
                        {m.onHandDelta > 0 ? `+${m.onHandDelta}` : m.onHandDelta}
                      </TableCell>
                      <TableCell className="text-right align-top text-xs tabular-nums">
                        {m.reservedDelta > 0 ? `+${m.reservedDelta}` : m.reservedDelta}
                      </TableCell>
                      <TableCell className="hidden text-right align-top text-xs tabular-nums md:table-cell">
                        {m.onHandAfter} / {m.reservedAfter}
                      </TableCell>
                      <TableCell className="hidden align-top text-xs whitespace-normal sm:table-cell">
                        <p className="text-foreground">{m.note}</p>
                        <p className="text-muted-foreground">{m.actorName ?? 'System'}</p>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No stock movements match this filter.</p>
            )
          )}

          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link
                  href={href({ tab, status: filter.status, q: filter.q, page: filter.page - 1 })}
                  className="hover:text-foreground"
                >
                  Previous
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link
                  href={href({ tab, status: filter.status, q: filter.q, page: filter.page + 1 })}
                  className="hover:text-foreground"
                >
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
