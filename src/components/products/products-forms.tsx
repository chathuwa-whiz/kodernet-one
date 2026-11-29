'use client';

import { CircleSlash, PackagePlus, Pencil, PlusCircle, RotateCcw, Tag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActionDialog, Field, Hidden, selectClass, textareaClass } from '@/components/shared/action-dialog';
import {
  addComponentAction,
  createProductAction,
  removeComponentAction,
  setPriceAction,
  setStatusAction,
  updateProductAction,
} from '@/modules/catalog/actions';
import { PRODUCT_KINDS, PRODUCT_KIND_LABELS, type ProductDetailView } from '@/modules/catalog/types';

const kindOptions = PRODUCT_KINDS.map((kind) => (
  <option key={kind} value={kind}>
    {PRODUCT_KIND_LABELS[kind]}
  </option>
));

export function AddProductDialog() {
  return (
    <ActionDialog
      wide
      title="Add product"
      description="The SKU cannot be changed later. The first price is recorded in the price history as the initial price."
      action={createProductAction}
      submitLabel="Add product"
      pendingLabel="Adding…"
      trigger={
        <Button size="sm" data-ui="add-product">
          <PackagePlus className="size-4" />
          Add product
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="SKU" hint="Capital letters, digits, . _ - (2–40 characters)">
          <Input name="sku" required maxLength={40} autoComplete="off" placeholder="POS-STD" className="uppercase" />
        </Field>
        <Field label="Kind">
          <select name="kind" required defaultValue="software" className={selectClass}>
            {kindOptions}
          </select>
        </Field>
      </div>
      <Field label="Name">
        <Input name="name" required maxLength={120} />
      </Field>
      <Field label="Description (optional)">
        <textarea name="description" maxLength={1000} className={textareaClass} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Currency" hint="One currency per product.">
          <Input name="currency" required defaultValue="LKR" maxLength={3} className="uppercase" />
        </Field>
        <Field label="Warranty in months (optional)">
          <Input name="warrantyMonths" inputMode="numeric" maxLength={3} />
        </Field>
        <Field label="List price (before tax)">
          <Input name="listPrice" required inputMode="decimal" placeholder="0.00" />
        </Field>
        <Field label="Unit cost (optional)" hint="Only visible to product managers.">
          <Input name="cost" inputMode="decimal" placeholder="0.00" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-xs font-medium text-foreground">
        <input type="checkbox" name="isBundle" className="size-4 rounded border-input" />
        This is a bundle (a fixed set of other products)
      </label>
    </ActionDialog>
  );
}

export function EditProductDialog({ product }: { product: ProductDetailView['product'] }) {
  return (
    <ActionDialog
      wide
      title="Edit details"
      description="The SKU, currency and bundle setting are fixed. Prices have their own history; use Set price."
      action={updateProductAction}
      submitLabel="Save details"
      trigger={
        <Button size="sm" variant="outline" data-ui="edit-product">
          <Pencil className="size-4" />
          Edit details
        </Button>
      }
    >
      <Hidden values={{ productId: product.id, expectedVersion: product.version }} />
      <Field label="Name">
        <Input name="name" required maxLength={120} defaultValue={product.name} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kind">
          <select name="kind" required defaultValue={product.kind} className={selectClass}>
            {kindOptions}
          </select>
        </Field>
        <Field label="Warranty in months (optional)">
          <Input name="warrantyMonths" inputMode="numeric" maxLength={3} defaultValue={product.warrantyMonths ?? ''} />
        </Field>
      </div>
      <Field label="Description (optional)">
        <textarea name="description" maxLength={1000} defaultValue={product.description ?? ''} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function SetPriceDialog({ productId, currency, listPrice, cost }: { productId: number; currency: string; listPrice: string; cost: string | null }) {
  return (
    <ActionDialog
      title="Set a new price"
      description={`Appends to the price history in ${currency}. Quotations and orders already created keep the price they used.`}
      action={setPriceAction}
      submitLabel="Record new price"
      pendingLabel="Recording…"
      trigger={
        <Button size="sm" data-ui="set-price">
          <Tag className="size-4" />
          Set price
        </Button>
      }
    >
      <Hidden values={{ productId }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="List price (before tax)">
          <Input name="listPrice" required inputMode="decimal" defaultValue={listPrice} />
        </Field>
        <Field label="Unit cost (optional)">
          <Input name="cost" inputMode="decimal" defaultValue={cost ?? ''} />
        </Field>
      </div>
      <Field label="Reason (shown in the price history)">
        <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function StatusDialog({ productId, version, status }: { productId: number; version: number; status: 'active' | 'discontinued' }) {
  const discontinuing = status === 'active';
  return (
    <ActionDialog
      title={discontinuing ? 'Discontinue product' : 'Reactivate product'}
      description={
        discontinuing
          ? 'A discontinued product stays on record and on existing quotations, orders and invoices, but can no longer be added to new quotations or bundles.'
          : 'The product becomes quotable again at its current list price.'
      }
      action={setStatusAction}
      submitLabel={discontinuing ? 'Discontinue' : 'Reactivate'}
      destructive={discontinuing}
      trigger={
        <Button size="sm" variant={discontinuing ? 'destructive' : 'outline'} data-ui="set-status">
          {discontinuing ? <CircleSlash className="size-4" /> : <RotateCcw className="size-4" />}
          {discontinuing ? 'Discontinue' : 'Reactivate'}
        </Button>
      }
    >
      <Hidden values={{ productId, expectedVersion: version, status: discontinuing ? 'discontinued' : 'active' }} />
      <Field label="Reason (recorded in the audit log)">
        <textarea name="reason" required minLength={3} maxLength={400} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function AddComponentDialog({ bundleId, options }: { bundleId: number; options: ProductDetailView['addableComponents'] }) {
  return (
    <ActionDialog
      title="Add a component"
      description="Bundles are a fixed list of products, not nested bundles. The bundle's own list price is set separately."
      action={addComponentAction}
      submitLabel="Add component"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="add-component" disabled={!options.length}>
          <PlusCircle className="size-4" />
          Add component
        </Button>
      }
    >
      <Hidden values={{ bundleId }} />
      <Field label="Product">
        <select name="componentId" required className={selectClass} defaultValue="">
          <option value="" disabled>
            Choose a product
          </option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.sku} · {option.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Quantity per bundle">
        <Input name="quantity" required inputMode="numeric" defaultValue="1" maxLength={4} />
      </Field>
    </ActionDialog>
  );
}

export function RemoveComponentDialog({ bundleId, componentId, sku }: { bundleId: number; componentId: number; sku: string }) {
  return (
    <ActionDialog
      title={`Remove ${sku}`}
      description="Removes this component from the bundle. Quotations already created are not changed."
      action={removeComponentAction}
      submitLabel="Remove component"
      destructive
      trigger={
        <Button size="icon-xs" variant="ghost" aria-label={`Remove ${sku} from the bundle`} data-ui="remove-component">
          <Trash2 className="size-3.5" />
        </Button>
      }
    >
      <Hidden values={{ bundleId, componentId }} />
    </ActionDialog>
  );
}
