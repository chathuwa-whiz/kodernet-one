import Link from 'next/link';
import { cn } from 'cn';
import { Boxes, PackageCheck, PackageX } from 'lucide-react';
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
import { formatMoney } from '@/lib/format';
import {
  PRODUCT_KINDS,
  PRODUCT_KIND_LABELS,
  PRODUCT_STATUS_LABELS,
  type ProductListView,
} from '@/modules/catalog/types';
import { AddProductDialog } from './products-forms';
import { KindLabel, ProductStatusBadge, marginPercent } from './products-ui';

const selectClass =
  'h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none';

function href(params: { status?: string; kind?: string; q?: string; page?: number }) {
  const query = new URLSearchParams();
  if (params.status && params.status !== 'active') query.set('status', params.status);
  if (params.kind && params.kind !== 'all') query.set('kind', params.kind);
  if (params.q) query.set('q', params.q);
  if (params.page && params.page > 1) query.set('page', String(params.page));
  const text = query.toString();
  return text ? `/products?${text}` : '/products';
}

export function ProductsWorkspace({ view }: { view: ProductListView }) {
  const canManage = view.actorPermissions.includes('products.manage');
  const { filter, counts } = view;
  const tiles = [
    { key: 'active', icon: PackageCheck, label: 'Active products', value: counts.active, note: 'Can be quoted today', to: href({}) },
    { key: 'bundles', icon: Boxes, label: 'Bundles', value: counts.bundles, note: 'Fixed sets of products', to: null },
    { key: 'discontinued', icon: PackageX, label: 'Discontinued', value: counts.discontinued, note: 'Kept for history; not quotable', to: href({ status: 'discontinued' }) },
  ];
  const tabs = [
    { key: 'active', label: PRODUCT_STATUS_LABELS.active },
    { key: 'discontinued', label: PRODUCT_STATUS_LABELS.discontinued },
    { key: 'all', label: 'All' },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <h1 className="sr-only">Products</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
          The catalogue is the source of SKUs and list prices for quotations. A price change is appended to the history and never rewrites a quotation that already
          used the old price.
        </p>
        {canManage && <AddProductDialog />}
      </div>

      <section aria-label="Catalogue summary" data-ui="catalogue-summary" className="grid grid-cols-1 divide-y divide-border/60 rounded-2xl bg-muted/35 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {tiles.map(({ key, icon: Icon, label, value, note, to }) => {
          const body = (
            <>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="size-3.5" />
                {label}
              </span>
              <span className="text-base font-medium tabular-nums text-foreground">{value}</span>
              <span className="text-xs text-muted-foreground">{note}</span>
            </>
          );
          return to ? (
            <Link key={key} href={to} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-muted/60">
              {body}
            </Link>
          ) : (
            <div key={key} className="flex flex-col gap-1 px-4 py-3">
              {body}
            </div>
          );
        })}
      </section>

      <section aria-labelledby="products-heading" className="space-y-3">
        <h2 id="products-heading" className="sr-only">
          Product list
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Product status" className="flex flex-wrap gap-1 rounded-full bg-muted p-1">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={href({ status: tab.key, kind: filter.kind, q: filter.q })}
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
          <form action="/products" method="get" role="search" className="flex flex-wrap items-center gap-2" data-ui="product-search">
            {filter.status !== 'active' && <input type="hidden" name="status" value={filter.status} />}
            <label className="sr-only" htmlFor="product-kind">
              Kind
            </label>
            <select id="product-kind" name="kind" defaultValue={filter.kind} className={selectClass}>
              <option value="all">All kinds</option>
              {PRODUCT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {PRODUCT_KIND_LABELS[kind]}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="product-q">
              Search SKU or name
            </label>
            <Input id="product-q" name="q" defaultValue={filter.q} placeholder="Search SKU or name" maxLength={60} className="w-44 sm:w-56" />
            <Button type="submit" variant="outline" size="sm">
              Search
            </Button>
          </form>
        </div>

        <div className="rounded-2xl bg-muted/35 p-2 sm:p-3">
          {view.products.length ? (
            <Table data-ui="products-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="hidden sm:table-cell">Kind</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">List price</TableHead>
                  {canManage && <TableHead className="hidden text-right md:table-cell">Cost · margin</TableHead>}
                  <TableHead className="hidden text-right lg:table-cell">Warranty</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {view.products.map((product) => {
                  const margin = marginPercent(product.listPrice, product.cost);
                  return (
                    <TableRow key={product.id}>
                      <TableCell className="align-top text-xs whitespace-normal">
                        <Link href={`/products/${product.id}`} className="font-medium text-foreground hover:underline">
                          {product.sku}
                        </Link>
                        <p className="text-muted-foreground">{product.name}</p>
                      </TableCell>
                      <TableCell className="hidden align-top text-xs sm:table-cell">
                        <KindLabel kind={product.kind} isBundle={product.isBundle} />
                        {product.isBundle && <p className="text-muted-foreground">{product.componentCount} components</p>}
                      </TableCell>
                      <TableCell className="align-top">
                        <ProductStatusBadge status={product.status} />
                      </TableCell>
                      <TableCell className="text-right align-top text-xs whitespace-nowrap tabular-nums">
                        {formatMoney(product.listPrice, product.currency)}
                      </TableCell>
                      {canManage && (
                        <TableCell className="hidden text-right align-top text-xs whitespace-nowrap tabular-nums md:table-cell">
                          {product.cost === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <>
                              {formatMoney(product.cost, product.currency)}
                              {margin && <p className="text-muted-foreground">{margin} margin</p>}
                            </>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="hidden text-right align-top text-xs whitespace-nowrap lg:table-cell">
                        {product.warrantyMonths === null ? <span className="text-muted-foreground">—</span> : `${product.warrantyMonths} months`}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="p-3 text-sm text-muted-foreground">
              {counts.active + counts.discontinued === 0
                ? canManage
                  ? 'The catalogue is empty. Add the first product to start quoting from it.'
                  : 'The catalogue is empty. Someone with product management access needs to add products.'
                : 'No products match these filters.'}
            </p>
          )}
          <div className="flex items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {filter.matching} matching · page {filter.page} of {filter.pageCount}
            </span>
            <span className="flex gap-3">
              {filter.page > 1 && (
                <Link href={href({ status: filter.status, kind: filter.kind, q: filter.q, page: filter.page - 1 })} className="hover:text-foreground">
                  Previous
                </Link>
              )}
              {filter.page < filter.pageCount && (
                <Link href={href({ status: filter.status, kind: filter.kind, q: filter.q, page: filter.page + 1 })} className="hover:text-foreground">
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
