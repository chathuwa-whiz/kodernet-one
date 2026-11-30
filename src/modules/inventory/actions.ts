'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ActionResult } from '@/components/shared/action-dialog';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  addPurchaseOrderLine,
  adjustStock,
  assignReservationSerials,
  cancelPurchaseOrder,
  configureStockSku,
  createPurchaseOrder,
  createSupplier,
  fulfillReservation,
  receivePurchaseOrderLine,
  releaseReservation,
  removePurchaseOrderLine,
  reserveOrderStock,
  returnSerialUnit,
  setSupplierStatus,
  submitPurchaseOrder,
  updateSupplier,
} from './service';
import { poNumber, reservationNumber, supplierNumber } from './types';

function failureMessage(error: unknown): string {
  if (error instanceof AccessError || error instanceof InputError) return error.message;
  return 'Request could not be completed. Verify the input and try again.';
}

async function verifySameOrigin() {
  return (await headers()).get('origin') === origin();
}

function readText(form: FormData, key: string): string {
  const value = form.get(key);
  if (value !== null && typeof value !== 'string') throw new InputError('Invalid form input.');
  return value ?? '';
}

function refreshInventory(opts?: { poId?: number; orderId?: string | number; machineId?: string }) {
  revalidatePath('/inventory');
  if (opts?.poId) revalidatePath(`/inventory/purchase-orders/${opts.poId}`);
  const oid = Number(opts?.orderId);
  if (Number.isSafeInteger(oid) && oid > 0) revalidatePath(`/sales/orders/${oid}`);
  const mid = typeof opts?.machineId === 'string' ? opts.machineId.trim() : '';
  if (mid) revalidatePath(`/licensing/devices/${encodeURIComponent(mid)}`);
}

export async function createSupplierAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await createSupplier(await sessionToken(), {
      code: readText(form, 'code'),
      name: readText(form, 'name'),
      contactName: readText(form, 'contactName'),
      phone: readText(form, 'phone'),
      email: readText(form, 'email'),
      address: readText(form, 'address'),
      currency: readText(form, 'currency'),
      leadTimeDays: readText(form, 'leadTimeDays'),
      notes: readText(form, 'notes'),
    });
    refreshInventory();
    return { ok: true, message: `Created supplier ${supplierNumber(res.id)}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function updateSupplierAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await updateSupplier(await sessionToken(), {
      supplierId: readText(form, 'supplierId'),
      expectedVersion: readText(form, 'expectedVersion'),
      name: readText(form, 'name'),
      contactName: readText(form, 'contactName'),
      phone: readText(form, 'phone'),
      email: readText(form, 'email'),
      address: readText(form, 'address'),
      leadTimeDays: readText(form, 'leadTimeDays'),
      notes: readText(form, 'notes'),
    });
    refreshInventory();
    return { ok: true, message: `Saved ${supplierNumber(res.id)}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function setSupplierStatusAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await setSupplierStatus(await sessionToken(), {
      supplierId: readText(form, 'supplierId'),
      status: readText(form, 'status'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory();
    return { ok: true, message: `${supplierNumber(res.id)} marked ${res.status}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function configureStockSkuAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    await configureStockSku(await sessionToken(), {
      productId: readText(form, 'productId'),
      requiresSerial: form.get('requiresSerial') !== null,
      reorderLevel: readText(form, 'reorderLevel'),
    });
    refreshInventory();
    return { ok: true, message: 'Stock SKU settings saved.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function adjustStockAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const requiresSerialRaw = form.get('requiresSerialMode');
    const res = await adjustStock(await sessionToken(), {
      productId: readText(form, 'productId'),
      direction: readText(form, 'direction'),
      quantity: readText(form, 'quantity'),
      serialNumbers: readText(form, 'serialNumbers'),
      requiresSerial:
        requiresSerialRaw === 'true' ? true : requiresSerialRaw === 'false' ? false : undefined,
      reason: readText(form, 'reason'),
    });
    refreshInventory();
    return {
      ok: true,
      message: `Stock updated (on hand: ${res.onHandQty}, reserved: ${res.reservedQty}).`,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function returnSerialUnitAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await returnSerialUnit(await sessionToken(), {
      serialId: readText(form, 'serialId'),
      restock: readText(form, 'restock') === 'true',
      reason: readText(form, 'reason'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory();
    return { ok: true, message: `Serial unit marked ${res.status.replace('_', ' ')}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function createPurchaseOrderAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  let id: number;
  try {
    const rawLinesJson = readText(form, 'linesJson');
    let lines: { productId: unknown; quantityOrdered: unknown; unitCost: unknown }[];
    if (rawLinesJson.trim()) {
      const parsed = JSON.parse(rawLinesJson) as unknown;
      if (!Array.isArray(parsed)) throw new InputError('Invalid purchase order lines payload.');
      lines = parsed;
    } else {
      lines = [
        {
          productId: readText(form, 'productId'),
          quantityOrdered: readText(form, 'quantityOrdered'),
          unitCost: readText(form, 'unitCost'),
        },
      ];
    }
    ({ id } = await createPurchaseOrder(await sessionToken(), {
      supplierId: readText(form, 'supplierId'),
      expectedOn: readText(form, 'expectedOn'),
      reference: readText(form, 'reference'),
      notes: readText(form, 'notes'),
      lines,
    }));
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  refreshInventory({ poId: id });
  redirect(`/inventory/purchase-orders/${id}`);
}

export async function addPurchaseOrderLineAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await addPurchaseOrderLine(await sessionToken(), {
      purchaseOrderId: readText(form, 'purchaseOrderId'),
      productId: readText(form, 'productId'),
      quantityOrdered: readText(form, 'quantityOrdered'),
      unitCost: readText(form, 'unitCost'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ poId: res.id });
    return { ok: true, message: 'Line added to purchase order.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function removePurchaseOrderLineAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await removePurchaseOrderLine(await sessionToken(), {
      purchaseOrderId: readText(form, 'purchaseOrderId'),
      lineId: readText(form, 'lineId'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ poId: res.id });
    return { ok: true, message: 'Line removed from purchase order.' };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function submitPurchaseOrderAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await submitPurchaseOrder(await sessionToken(), {
      purchaseOrderId: readText(form, 'purchaseOrderId'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ poId: res.id });
    return { ok: true, message: `${poNumber(res.id)} placed with supplier.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function receivePurchaseOrderLineAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await receivePurchaseOrderLine(await sessionToken(), {
      purchaseOrderId: readText(form, 'purchaseOrderId'),
      lineId: readText(form, 'lineId'),
      quantityReceived: readText(form, 'quantityReceived'),
      serialNumbers: readText(form, 'serialNumbers'),
      requiresSerial: form.get('requiresSerial') !== null ? true : undefined,
      note: readText(form, 'note'),
    });
    refreshInventory({ poId: res.id });
    return {
      ok: true,
      message: `${poNumber(res.id)} updated (${res.status.replace('_', ' ')}).`,
    };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function cancelPurchaseOrderAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await cancelPurchaseOrder(await sessionToken(), {
      purchaseOrderId: readText(form, 'purchaseOrderId'),
      reason: readText(form, 'reason'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ poId: res.id });
    return { ok: true, message: `${poNumber(res.id)} cancelled.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function reserveOrderStockAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const orderId = readText(form, 'orderId');
    const res = await reserveOrderStock(await sessionToken(), {
      orderId,
      orderLineId: readText(form, 'orderLineId'),
      productId: readText(form, 'productId'),
      quantity: readText(form, 'quantity'),
      serialNumbers: readText(form, 'serialNumbers'),
      notes: readText(form, 'notes'),
    });
    refreshInventory({ orderId });
    return { ok: true, message: `Created reservation ${reservationNumber(res.id)}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function assignReservationSerialsAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await assignReservationSerials(await sessionToken(), {
      reservationId: readText(form, 'reservationId'),
      serialNumbers: readText(form, 'serialNumbers'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ orderId: readText(form, 'orderId') });
    return { ok: true, message: `Updated serials on ${reservationNumber(res.id)}.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function fulfillReservationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const machineId = readText(form, 'machineId');
    const res = await fulfillReservation(await sessionToken(), {
      reservationId: readText(form, 'reservationId'),
      serialNumbers: readText(form, 'serialNumbers'),
      machineId,
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ orderId: readText(form, 'orderId'), machineId });
    return { ok: true, message: `${reservationNumber(res.id)} dispatched from warehouse.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}

export async function releaseReservationAction(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  if (!(await verifySameOrigin())) return { ok: false, message: 'Access denied.' };
  try {
    const res = await releaseReservation(await sessionToken(), {
      reservationId: readText(form, 'reservationId'),
      reason: readText(form, 'reason'),
      expectedVersion: readText(form, 'expectedVersion'),
    });
    refreshInventory({ orderId: readText(form, 'orderId') });
    return { ok: true, message: `${reservationNumber(res.id)} released back to available stock.` };
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
}
