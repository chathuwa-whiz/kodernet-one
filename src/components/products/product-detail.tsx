import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Fact, PanelHeading } from '@/components/sales/sales-ui';
import { formatColomboInstant, formatMoney } from '@/lib/format';
import { PRODUCT_KIND_LABELS, type ProductDetailView } from '@/modules/catalog/types';
import {
  AddComponentDialog,
  EditProductDialog,
  RemoveComponentDialog,
  SetPriceDialog,
  StatusDialog,
} from './products-forms';
import { KindLabel, ProductStatusBadge, marginPercent } from './products-ui';

export function ProductDetailPage({ view }: { view: ProductDetailView }) {
  const { product: p, prices, components, includedIn, addableComponents, usage } = view;
  const canManage = view.actorPermissions.includes('products.manage');
  const margin = marginPercent(p.listPrice, p.cost);
  const used = usage.quotationLines + usage.orderLines;

  return (
    <div className="space-y-6 sm:space-y-8">
      <Link href="/products" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Products
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <p className="text-xs text-muted-foreground">
            <KindLabel kind={p.kind} isBundle={p.isBundle} />
          </p>
          <h1 className="text-2xl font-medium tracking-tight text-foreground">{p.sku}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <ProductStatusBadge status={p.status} />
            <span className="text-foreground">{p.name}</span>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <SetPriceDialog productId={p.id} currency={p.currency} listPrice={p.listPrice} cost={p.cost} />
            <EditProductDialog product={p} />
            <StatusDialog productId={p.id} version={p.version} status={p.status} />
          </div>
        )}
      </header>

      <section aria-label="Product facts" data-ui="product-facts" className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="flex flex-col gap-1 px-4 py-3">
          <span className="text-xs text-muted-foreground">Current list price</span>
          <span className="text-base font-medium tabular-nums text-foreground" data-amount="list-price">
            {formatMoney(p.listPrice, p.currency)}
          </span>
          <span className="text-xs text-muted-foreground">Before tax</span>
        </div>
        {canManage && (
          <div className="flex flex-col gap-1 px-4 py-3 sm:border-t sm:border-border/60 lg:border-t-0">
            <span className="text-xs text-muted-foreground">Unit cost</span>
            <span className="text-base font-medium tabular-nums text-foreground" data-amount="cost">
              {p.cost === null ? '—' : formatMoney(p.cost, p.currency)}
            </span>
            <span className="text-xs text-muted-foreground">{margin ? `${margin} margin · only product managers see this` : 'Only product managers see this'}</span>
          </div>
        )}
        <div className="flex flex-col gap-1 px-4 py-3 sm:border-t sm:border-border/60 lg:border-t-0">
          <span className="text-xs text-muted-foreground">Warranty</span>
          <span className="text-base font-medium text-foreground">{p.warrantyMonths === null ? '—' : `${p.warrantyMonths} months`}</span>
          <span className="text-xs text-muted-foreground">{PRODUCT_KIND_LABELS[p.kind]}</span>
        </div>
        <div className="flex flex-col gap-1 px-4 py-3 sm:border-t sm:border-border/60 lg:border-t-0">
          <span className="text-xs text-muted-foreground">Used on</span>
          <span className="text-base font-medium tabular-nums text-foreground">{used === 0 ? 'Nothing yet' : `${usage.quotationLines} quotation · ${usage.orderLines} order lines`}</span>
          <span className="text-xs text-muted-foreground">Existing documents keep their price</span>
        </div>
      </section>

      <dl className="grid gap-4 rounded-2xl bg-muted/35 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Currency">{p.currency}</Fact>
        <Fact label="Added">
          {formatColomboInstant(p.createdAt)}
          {p.createdByName ? ` by ${p.createdByName}` : ''}
        </Fact>
        <Fact label="Last changed">{formatColomboInstant(p.updatedAt)}</Fact>
        <Fact label="Description">{p.description ?? <span className="text-muted-foreground">None</span>}</Fact>
      </dl>

      {p.isBundle && (
        <section aria-labelledby="bundle-heading" className="space-y-3" data-ui="bundle-components">
          <PanelHeading id="bundle-heading" aside={canManage ? <AddComponentDialog bundleId={p.id} options={addableComponents} /> : undefined}>
            Bundle components
          </PanelHeading>
          <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
            {components.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Component</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">List price each</TableHead>
                    {canManage && <TableHead className="w-10" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {components.map((c) => (
                    <TableRow key={c.componentId}>
                      <TableCell className="text-xs whitespace-normal">
                        <Link href={`/products/${c.componentId}`} className="font-medium text-foreground hover:underline">
                          {c.sku}
                        </Link>
                        <p className="text-muted-foreground">
                          {c.name}
                          {c.status === 'discontinued' ? ' · discontinued' : ''}
                        </p>
                      </TableCell>
                      <TableCell className="text-right align-top text-xs tabular-nums">{c.quantity}</TableCell>
                      <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums sm:table-cell">{formatMoney(c.listPrice, c.currency)}</TableCell>
                      {canManage && (
                        <TableCell className="text-right align-top">
                          <RemoveComponentDialog bundleId={p.id} componentId={c.componentId} sku={c.sku} />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">No components yet. A bundle cannot be quoted until it has at least one.</p>
            )}
          </div>
        </section>
      )}

      {includedIn.length > 0 && (
        <section aria-labelledby="included-heading" className="space-y-3">
          <PanelHeading id="included-heading">Included in bundles</PanelHeading>
          <ul className="flex flex-wrap gap-2 rounded-2xl bg-muted/35 p-3 text-xs">
            {includedIn.map((bundle) => (
              <li key={bundle.id}>
                <Link href={`/products/${bundle.id}`} className="font-medium text-foreground hover:underline">
                  {bundle.sku}
                </Link>{' '}
                <span className="text-muted-foreground">{bundle.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="price-heading" className="space-y-3">
        <PanelHeading id="price-heading">Price history</PanelHeading>
        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          <Table data-ui="price-history">
            <TableHeader>
              <TableRow>
                <TableHead>Effective</TableHead>
                <TableHead className="text-right">List price</TableHead>
                {canManage && <TableHead className="hidden text-right sm:table-cell">Cost</TableHead>}
                <TableHead>Reason</TableHead>
                <TableHead className="hidden md:table-cell">Set by</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prices.map((price, index) => (
                <TableRow key={price.id}>
                  <TableCell className="align-top text-xs whitespace-nowrap">
                    {formatColomboInstant(price.createdAt)}
                    {index === 0 && <p className="text-brand-ink">Current</p>}
                  </TableCell>
                  <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">{formatMoney(price.listPrice, p.currency)}</TableCell>
                  {canManage && (
                    <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums sm:table-cell">
                      {price.cost === null ? '—' : formatMoney(price.cost, p.currency)}
                    </TableCell>
                  )}
                  <TableCell className="align-top text-xs whitespace-normal">{price.reason}</TableCell>
                  <TableCell className="hidden align-top text-xs text-muted-foreground md:table-cell">{price.setByName ?? 'Unknown'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
