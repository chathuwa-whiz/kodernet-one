'use client';

import { useState } from 'react';
import {
  ArrowLeftRight,
  Ban,
  BookmarkCheck,
  Building2,
  CheckCircle2,
  FilePlus2,
  PackageCheck,
  PackagePlus,
  Pencil,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ActionDialog,
  Field,
  Hidden,
  selectClass,
  textareaClass,
} from '@/components/shared/action-dialog';
import {
  addPurchaseOrderLineAction,
  adjustStockAction,
  assignReservationSerialsAction,
  cancelPurchaseOrderAction,
  configureStockSkuAction,
  createPurchaseOrderAction,
  createSupplierAction,
  fulfillReservationAction,
  receivePurchaseOrderLineAction,
  releaseReservationAction,
  removePurchaseOrderLineAction,
  reserveOrderStockAction,
  returnSerialUnitAction,
  setSupplierStatusAction,
  submitPurchaseOrderAction,
  updateSupplierAction,
} from '@/modules/inventory/actions';
import {
  poNumber,
  reservationNumber,
  supplierNumber,
  type InventoryDeviceOption,
  type InventoryOrderOption,
  type InventoryProductOption,
  type InventoryReservationRow,
  type InventorySerialRow,
  type InventoryStockRow,
  type InventorySupplierOption,
  type InventorySupplierRow,
  type PurchaseOrderLineRecord,
} from '@/modules/inventory/types';
import { orderNumber } from '@/modules/sales/types';

export function NewSupplierDialog() {
  return (
    <ActionDialog
      wide
      title="New supplier"
      description="Add an approved hardware or peripheral supplier for Kodernet purchase orders."
      action={createSupplierAction}
      submitLabel="Create supplier"
      pendingLabel="Creating…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="new-supplier">
          <Building2 className="size-4" />
          New supplier
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Supplier code" hint="2–40 chars (e.g. CEYLON-POS)">
          <Input name="code" required maxLength={40} placeholder="CEYLON-POS" autoComplete="off" />
        </Field>
        <Field label="Supplier name">
          <Input name="name" required maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Currency">
          <Input name="currency" required maxLength={3} defaultValue="LKR" autoComplete="off" />
        </Field>
        <Field label="Lead time (days, optional)">
          <Input name="leadTimeDays" type="number" min={0} max={365} placeholder="7" />
        </Field>
        <Field label="Contact person (optional)">
          <Input name="contactName" maxLength={120} autoComplete="off" />
        </Field>
        <Field label="Phone (optional)">
          <Input name="phone" type="tel" maxLength={20} autoComplete="off" />
        </Field>
        <Field label="Email (optional)">
          <Input name="email" type="email" maxLength={254} autoComplete="off" />
        </Field>
        <Field label="Address (optional)">
          <Input name="address" maxLength={300} autoComplete="off" />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function EditSupplierDialog({ supplier }: { supplier: InventorySupplierRow }) {
  return (
    <ActionDialog
      wide
      title={`Edit ${supplierNumber(supplier.id)}`}
      action={updateSupplierAction}
      submitLabel="Save supplier"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" data-ui={`supplier-edit-${supplier.id}`}>
          <Pencil className="size-3.5" />
          Edit
        </Button>
      }
    >
      <Hidden values={{ supplierId: supplier.id, expectedVersion: supplier.version }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Supplier name">
          <Input name="name" required maxLength={120} defaultValue={supplier.name} />
        </Field>
        <Field label="Lead time (days, optional)">
          <Input name="leadTimeDays" type="number" min={0} max={365} defaultValue={supplier.leadTimeDays ?? ''} />
        </Field>
        <Field label="Contact person (optional)">
          <Input name="contactName" maxLength={120} defaultValue={supplier.contactName ?? ''} />
        </Field>
        <Field label="Phone (optional)">
          <Input name="phone" type="tel" maxLength={20} defaultValue={supplier.phone ?? ''} />
        </Field>
        <Field label="Email (optional)">
          <Input name="email" type="email" maxLength={254} defaultValue={supplier.email ?? ''} />
        </Field>
        <Field label="Address (optional)">
          <Input name="address" maxLength={300} defaultValue={supplier.address ?? ''} />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} defaultValue={supplier.notes ?? ''} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function ToggleSupplierStatusDialog({ supplier }: { supplier: InventorySupplierRow }) {
  const next = supplier.status === 'active' ? 'inactive' : 'active';
  return (
    <ActionDialog
      title={next === 'inactive' ? `Deactivate ${supplierNumber(supplier.id)}` : `Reactivate ${supplierNumber(supplier.id)}`}
      description={
        next === 'inactive'
          ? 'Inactive suppliers stay in historical POs and cannot receive new purchase orders.'
          : 'Reactivate this supplier to issue new purchase orders.'
      }
      action={setSupplierStatusAction}
      submitLabel={next === 'inactive' ? 'Deactivate' : 'Reactivate'}
      pendingLabel="Updating…"
      destructive={next === 'inactive'}
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
          {next === 'inactive' ? 'Deactivate' : 'Reactivate'}
        </Button>
      }
    >
      <Hidden values={{ supplierId: supplier.id, status: next, expectedVersion: supplier.version }} />
      <p className="text-xs text-muted-foreground">
        Confirm status update for <strong>{supplier.code} · {supplier.name}</strong>.
      </p>
    </ActionDialog>
  );
}

export function ConfigureSkuDialog({ stock }: { stock: InventoryStockRow }) {
  return (
    <ActionDialog
      title={`Configure ${stock.sku}`}
      description="Serial mode can only toggle when on-hand and reserved balances are zero."
      action={configureStockSkuAction}
      submitLabel="Save settings"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" data-ui={`sku-config-${stock.productId}`}>
          <Settings2 className="size-3.5" />
          Configure
        </Button>
      }
    >
      <Hidden values={{ productId: stock.productId }} />
      <Field label="Reorder level (alert threshold)">
        <Input name="reorderLevel" type="number" min={0} max={100000} defaultValue={stock.reorderLevel} required />
      </Field>
      <label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          name="requiresSerial"
          defaultChecked={stock.requiresSerial}
          disabled={stock.onHandQty > 0 || stock.reservedQty > 0}
        />
        <span>Track individual serial numbers for every unit</span>
      </label>
    </ActionDialog>
  );
}

export function AdjustStockDialog({
  products,
  defaultProductId,
}: {
  products: InventoryProductOption[];
  defaultProductId?: number;
}) {
  const initialProduct =
    products.find((p) => p.id === defaultProductId) ?? products[0] ?? null;
  const [selectedId, setSelectedId] = useState(initialProduct ? String(initialProduct.id) : '');
  const currentProd = products.find((p) => String(p.id) === selectedId) ?? null;
  const isNewSku = currentProd?.requiresSerial === null;
  const isSerialized = Boolean(currentProd?.requiresSerial);

  return (
    <ActionDialog
      wide
      title="Adjust warehouse stock"
      description="Record opening stock, manual receipts or damaged/write-off deductions with immutable ledger movements."
      action={adjustStockAction}
      submitLabel="Save adjustment"
      pendingLabel="Saving…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="adjust-stock" disabled={!products.length}>
          <ArrowLeftRight className="size-4" />
          Adjust stock
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Product SKU">
          <select
            name="productId"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            required
            className={selectClass}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} · {p.name} (Avail {p.availableQty}/{p.onHandQty})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Adjustment type">
          <select name="direction" defaultValue="in" className={selectClass}>
            <option value="in">Stock in (+)</option>
            <option value="out">Stock out (−)</option>
          </select>
        </Field>
        <Field label="Quantity">
          <Input name="quantity" type="number" min={1} max={100000} defaultValue={1} required />
        </Field>
        {isNewSku ? (
          <Field label="Serial tracking (new stock SKU)">
            <select name="requiresSerialMode" defaultValue="false" className={selectClass}>
              <option value="false">Bulk quantity SKU (no serials)</option>
              <option value="true">Serialized hardware (requires serials)</option>
            </select>
          </Field>
        ) : (
          <Field label="Tracking mode">
            <Input value={isSerialized ? 'Serialized units required' : 'Bulk quantity'} readOnly disabled />
          </Field>
        )}
      </div>
      <Field
        label="Serial numbers (comma or newline separated)"
        hint="Required when SKU tracks serial numbers — one serial per unit."
      >
        <textarea
          name="serialNumbers"
          placeholder="SN-2026-001, SN-2026-002"
          className={textareaClass}
        />
      </Field>
      <Field label="Reason">
        <Input name="reason" required minLength={3} maxLength={300} placeholder="Opening count / damaged write-off" autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function NewPurchaseOrderDialog({
  suppliers,
  products,
  defaultDate,
}: {
  suppliers: InventorySupplierOption[];
  products: InventoryProductOption[];
  defaultDate: string;
}) {
  const [supplierId, setSupplierId] = useState(suppliers[0] ? String(suppliers[0].id) : '');
  const selectedSupplier = suppliers.find((s) => String(s.id) === supplierId) ?? null;
  const compatibleProducts = selectedSupplier
    ? products.filter((p) => p.currency === selectedSupplier.currency)
    : products;
  const [productId, setProductId] = useState(compatibleProducts[0] ? String(compatibleProducts[0].id) : '');
  const [unitCost, setUnitCost] = useState(compatibleProducts[0]?.cost ?? '0.00');

  function handleSupplierChange(nextId: string) {
    setSupplierId(nextId);
    const sup = suppliers.find((s) => String(s.id) === nextId);
    const matches = sup ? products.filter((p) => p.currency === sup.currency) : products;
    const first = matches[0];
    setProductId(first ? String(first.id) : '');
    setUnitCost(first?.cost ?? '0.00');
  }

  function handleProductChange(nextProdId: string) {
    setProductId(nextProdId);
    const prod = products.find((p) => String(p.id) === nextProdId);
    if (prod?.cost !== null && prod?.cost !== undefined) {
      setUnitCost(prod.cost);
    }
  }

  return (
    <ActionDialog
      wide
      title="New purchase order"
      description="Create a draft supplier PO with its initial SKU line. Add extra lines before placing the order."
      action={createPurchaseOrderAction}
      submitLabel="Create draft PO"
      pendingLabel="Creating…"
      trigger={
        <Button size="sm" data-ui="new-po" disabled={!suppliers.length || !products.length}>
          <FilePlus2 className="size-4" />
          New PO
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Supplier">
          <select
            name="supplierId"
            value={supplierId}
            onChange={(e) => handleSupplierChange(e.target.value)}
            required
            className={selectClass}
          >
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name} ({s.currency})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Expected delivery date (optional)">
          <Input name="expectedOn" type="date" defaultValue={defaultDate} />
        </Field>
        <Field label="First SKU line">
          <select
            name="productId"
            value={productId}
            onChange={(e) => handleProductChange(e.target.value)}
            required
            className={selectClass}
          >
            {compatibleProducts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} · {p.name} ({p.currency})
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Quantity">
            <Input name="quantityOrdered" type="number" min={1} max={100000} defaultValue={1} required />
          </Field>
          <Field label={`Unit cost (${selectedSupplier?.currency ?? 'LKR'})`}>
            <Input
              name="unitCost"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              required
              autoComplete="off"
            />
          </Field>
        </div>
      </div>
      <Field label="Supplier quote / reference (optional)">
        <Input name="reference" maxLength={80} placeholder="SQ-2026-041" autoComplete="off" />
      </Field>
      <Field label="Notes (optional)">
        <textarea name="notes" maxLength={1000} className={textareaClass} />
      </Field>
    </ActionDialog>
  );
}

export function AddPoLineDialog({
  poId,
  expectedVersion,
  currency,
  products,
}: {
  poId: number;
  expectedVersion: number;
  currency: string;
  products: InventoryProductOption[];
}) {
  const [selectedId, setSelectedId] = useState(products[0] ? String(products[0].id) : '');
  const [unitCost, setUnitCost] = useState(products[0]?.cost ?? '0.00');

  function onProductChange(value: string) {
    setSelectedId(value);
    const prod = products.find((p) => String(p.id) === value);
    if (prod?.cost !== null && prod?.cost !== undefined) setUnitCost(prod.cost);
  }

  return (
    <ActionDialog
      title={`Add line to ${poNumber(poId)}`}
      action={addPurchaseOrderLineAction}
      submitLabel="Add line"
      pendingLabel="Adding…"
      trigger={
        <Button size="sm" variant="outline" data-ui="po-add-line" disabled={!products.length}>
          <PackagePlus className="size-4" />
          Add line
        </Button>
      }
    >
      <Hidden values={{ purchaseOrderId: poId, expectedVersion }} />
      <Field label={`SKU (${currency})`}>
        <select
          name="productId"
          value={selectedId}
          onChange={(e) => onProductChange(e.target.value)}
          required
          className={selectClass}
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.sku} · {p.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantity">
          <Input name="quantityOrdered" type="number" min={1} max={100000} defaultValue={1} required />
        </Field>
        <Field label={`Unit cost (${currency})`}>
          <Input name="unitCost" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} required />
        </Field>
      </div>
    </ActionDialog>
  );
}

export function RemovePoLineDialog({
  poId,
  lineId,
  sku,
  expectedVersion,
}: {
  poId: number;
  lineId: number;
  sku: string;
  expectedVersion: number;
}) {
  return (
    <ActionDialog
      title={`Remove ${sku}`}
      action={removePurchaseOrderLineAction}
      submitLabel="Remove line"
      pendingLabel="Removing…"
      destructive
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive">
          <Trash2 className="size-3.5" />
          Remove
        </Button>
      }
    >
      <Hidden values={{ purchaseOrderId: poId, lineId, expectedVersion }} />
      <p className="text-xs text-muted-foreground">Remove SKU line <strong>{sku}</strong> from draft {poNumber(poId)}?</p>
    </ActionDialog>
  );
}

export function SubmitPoDialog({
  poId,
  expectedVersion,
  disabled,
}: {
  poId: number;
  expectedVersion: number;
  disabled?: boolean;
}) {
  return (
    <ActionDialog
      title={`Place ${poNumber(poId)}`}
      description="Lock purchase order lines and move status to ordered so warehouse receipts can arrive."
      action={submitPurchaseOrderAction}
      submitLabel="Place order"
      pendingLabel="Placing…"
      trigger={
        <Button size="sm" data-ui="po-submit" disabled={disabled}>
          <CheckCircle2 className="size-4" />
          Place order
        </Button>
      }
    >
      <Hidden values={{ purchaseOrderId: poId, expectedVersion }} />
      <p className="text-xs text-muted-foreground">Confirm placing {poNumber(poId)} with the supplier.</p>
    </ActionDialog>
  );
}

export function ReceivePoLineDialog({
  poId,
  line,
}: {
  poId: number;
  line: PurchaseOrderLineRecord;
}) {
  return (
    <ActionDialog
      wide
      title={`Receive ${line.sku}`}
      description={`Remaining to receive: ${line.remainingQty} of ${line.quantityOrdered} unit(s).`}
      action={receivePurchaseOrderLineAction}
      submitLabel="Confirm receipt"
      pendingLabel="Receiving…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" data-ui={`po-receive-${line.id}`}>
          <PackageCheck className="size-3.5" />
          Receive
        </Button>
      }
    >
      <Hidden values={{ purchaseOrderId: poId, lineId: line.id }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Quantity received">
          <Input
            name="quantityReceived"
            type="number"
            min={1}
            max={line.remainingQty}
            defaultValue={line.remainingQty}
            required
          />
        </Field>
        <Field label="Receipt note (optional)">
          <Input name="note" maxLength={300} placeholder="GRN / courier note" autoComplete="off" />
        </Field>
      </div>
      {!line.requiresSerial && line.quantityReceived === 0 && (
        <label className="flex items-center gap-2 text-xs text-foreground">
          <input type="checkbox" name="requiresSerial" />
          <span>Enable serial tracking for {line.sku} upon first receipt</span>
        </label>
      )}
      <Field
        label="Serial numbers (comma or newline separated)"
        hint={
          line.requiresSerial
            ? `Exact serial numbers required (${line.remainingQty} remaining).`
            : 'Leave blank for bulk stock unless enabling serial tracking above.'
        }
      >
        <textarea
          name="serialNumbers"
          placeholder="SN-TERM-1001&#10;SN-TERM-1002"
          required={line.requiresSerial}
          className={textareaClass}
        />
      </Field>
    </ActionDialog>
  );
}

export function CancelPoDialog({
  poId,
  expectedVersion,
}: {
  poId: number;
  expectedVersion: number;
}) {
  return (
    <ActionDialog
      title={`Cancel ${poNumber(poId)}`}
      description="Only purchase orders with zero received units can be cancelled."
      action={cancelPurchaseOrderAction}
      submitLabel="Cancel PO"
      pendingLabel="Cancelling…"
      destructive
      trigger={
        <Button size="sm" variant="destructive" data-ui="po-cancel">
          <Ban className="size-4" />
          Cancel PO
        </Button>
      }
    >
      <Hidden values={{ purchaseOrderId: poId, expectedVersion }} />
      <Field label="Cancellation reason">
        <Input name="reason" required minLength={3} maxLength={300} autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function ReserveOrderStockDialog({
  orders,
  products,
}: {
  orders: InventoryOrderOption[];
  products: InventoryProductOption[];
}) {
  const firstOrder = orders[0] ?? null;
  const [orderId, setOrderId] = useState(firstOrder ? String(firstOrder.id) : '');
  const [orderLineId, setOrderLineId] = useState('');
  const [productId, setProductId] = useState(products[0] ? String(products[0].id) : '');
  const [qty, setQty] = useState('1');

  const selectedOrder = orders.find((o) => String(o.id) === orderId) ?? null;
  const orderLines = selectedOrder?.lines ?? [];

  function onOrderChange(nextOrderId: string) {
    setOrderId(nextOrderId);
    setOrderLineId('');
  }

  function onLineChange(nextLineId: string) {
    setOrderLineId(nextLineId);
    const line = orderLines.find((l) => String(l.lineId) === nextLineId);
    if (!line) return;
    if (!line.isBundle && line.productId) {
      setProductId(String(line.productId));
      setQty(String(line.quantity));
    } else if (line.isBundle && line.bundleComponents.length > 0) {
      setProductId(String(line.bundleComponents[0].productId));
      setQty(String(line.bundleComponents[0].requiredQty));
    } else {
      setQty(String(line.quantity));
    }
  }

  return (
    <ActionDialog
      wide
      title="Reserve stock for sales order"
      description="Atomically locks warehouse stock against a confirmed sales order without allowing negative balances."
      action={reserveOrderStockAction}
      submitLabel="Reserve stock"
      pendingLabel="Reserving…"
      resetOnSuccess
      trigger={
        <Button size="sm" variant="outline" data-ui="reserve-stock" disabled={!orders.length || !products.length}>
          <BookmarkCheck className="size-4" />
          Reserve stock
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Confirmed sales order">
          <select
            name="orderId"
            value={orderId}
            onChange={(e) => onOrderChange(e.target.value)}
            required
            className={selectClass}
          >
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {orderNumber(o.id)} · {o.businessName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Order line (optional)">
          <select
            name="orderLineId"
            value={orderLineId}
            onChange={(e) => onLineChange(e.target.value)}
            className={selectClass}
          >
            <option value="">General order allocation</option>
            {orderLines.map((l) => (
              <option key={l.lineId} value={l.lineId}>
                {l.sku ? `${l.sku} · ` : ''}{l.description} (x{l.quantity})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Stock SKU">
          <select
            name="productId"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            required
            className={selectClass}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} · {p.name} (Avail {p.availableQty})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reserve quantity">
          <Input
            name="quantity"
            type="number"
            min={1}
            max={100000}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            required
          />
        </Field>
      </div>
      <Field
        label="Pre-assign serial numbers (optional)"
        hint="Required before dispatch on serialized SKUs; leave blank to reserve quantity now and scan serials at dispatch."
      >
        <textarea name="serialNumbers" placeholder="SN-TERM-1001" className={textareaClass} />
      </Field>
      <Field label="Reservation notes (optional)">
        <Input name="notes" maxLength={500} autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function AssignReservationSerialsDialog({
  reservation,
}: {
  reservation: InventoryReservationRow;
}) {
  return (
    <ActionDialog
      title={`Assign serials to ${reservationNumber(reservation.id)}`}
      description={`Select exact ${reservation.quantity} in-stock serial number(s) for ${reservation.sku}.`}
      action={assignReservationSerialsAction}
      submitLabel="Assign serials"
      pendingLabel="Assigning…"
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" data-ui={`res-serials-${reservation.id}`}>
          <SlidersHorizontal className="size-3.5" />
          Serials
        </Button>
      }
    >
      <Hidden
        values={{
          reservationId: reservation.id,
          orderId: reservation.orderId,
          expectedVersion: reservation.version,
        }}
      />
      <Field label={`Serial numbers (${reservation.quantity} unit(s))`}>
        <textarea
          name="serialNumbers"
          defaultValue={reservation.assignedSerials.join('\n')}
          required
          className={textareaClass}
        />
      </Field>
    </ActionDialog>
  );
}

export function FulfillReservationDialog({
  reservation,
  devices,
}: {
  reservation: InventoryReservationRow;
  devices: InventoryDeviceOption[];
}) {
  return (
    <ActionDialog
      title={`Dispatch ${reservationNumber(reservation.id)}`}
      description={`Deducts ${reservation.quantity} x ${reservation.sku} from warehouse stock cleanly.`}
      action={fulfillReservationAction}
      submitLabel="Dispatch stock"
      pendingLabel="Dispatching…"
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-brand-ink" data-ui={`res-fulfill-${reservation.id}`}>
          <PackageCheck className="size-3.5" />
          Dispatch
        </Button>
      }
    >
      <Hidden
        values={{
          reservationId: reservation.id,
          orderId: reservation.orderId,
          expectedVersion: reservation.version,
        }}
      />
      {reservation.requiresSerial && (
        <Field
          label={`Serial numbers (${reservation.quantity} required)`}
          hint={
            reservation.assignedSerials.length === reservation.quantity
              ? 'Pre-assigned serials ready for dispatch.'
              : 'Enter exact in-stock serial numbers to dispatch.'
          }
        >
          <textarea
            name="serialNumbers"
            defaultValue={reservation.assignedSerials.join('\n')}
            required
            className={textareaClass}
          />
        </Field>
      )}
      {reservation.requiresSerial && (
        <Field label="Link dispatched POS terminal (optional)">
          <select name="machineId" defaultValue="" className={selectClass}>
            <option value="">Not linked yet</option>
            {devices.map((d) => (
              <option key={d.machineId} value={d.machineId}>
                {d.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {!reservation.requiresSerial && (
        <p className="text-xs text-muted-foreground">
          Confirm dispatch of <strong>{reservation.quantity}</strong> x {reservation.sku} for{' '}
          <strong>{orderNumber(reservation.orderId)}</strong>.
        </p>
      )}
    </ActionDialog>
  );
}

export function ReleaseReservationDialog({ reservation }: { reservation: InventoryReservationRow }) {
  return (
    <ActionDialog
      title={`Release ${reservationNumber(reservation.id)}`}
      description="Returns reserved quantity and any pre-assigned serial numbers back to available warehouse stock."
      action={releaseReservationAction}
      submitLabel="Release reservation"
      pendingLabel="Releasing…"
      destructive
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" data-ui={`res-release-${reservation.id}`}>
          <Undo2 className="size-3.5" />
          Release
        </Button>
      }
    >
      <Hidden
        values={{
          reservationId: reservation.id,
          orderId: reservation.orderId,
          expectedVersion: reservation.version,
        }}
      />
      <Field label="Release reason">
        <Input name="reason" required minLength={3} maxLength={300} autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}

export function ReturnSerialDialog({ serial }: { serial: InventorySerialRow }) {
  return (
    <ActionDialog
      title={`Process return: ${serial.serialNumber}`}
      description="Restock a returned hardware unit back to available stock or retire it permanently."
      action={returnSerialUnitAction}
      submitLabel="Process return"
      pendingLabel="Saving…"
      trigger={
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" data-ui={`serial-return-${serial.id}`}>
          <RotateCcw className="size-3.5" />
          Return
        </Button>
      }
    >
      <Hidden values={{ serialId: serial.id, expectedVersion: serial.version }} />
      <Field label="Return disposition">
        <select name="restock" defaultValue="true" className={selectClass}>
          <option value="true">Return &amp; restock to available inventory (+1 on hand)</option>
          <option value="false">Mark defective / retired (do not restock)</option>
        </select>
      </Field>
      <Field label="Return reason / inspection notes">
        <Input name="reason" required minLength={3} maxLength={300} autoComplete="off" />
      </Field>
    </ActionDialog>
  );
}
