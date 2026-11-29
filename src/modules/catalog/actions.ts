'use server';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { origin } from '@/modules/identity/google';
import { AccessError, InputError } from '@/modules/identity/policy';
import { sessionToken } from '@/modules/identity/request';
import {
  addBundleComponent,
  createProduct,
  removeBundleComponent,
  setProductPrice,
  setProductStatus,
  updateProduct,
} from './service';

export interface CatalogActionResult {
  ok: boolean;
  message: string;
}

type Action = (previous: CatalogActionResult | null, form: FormData) => Promise<CatalogActionResult>;

function failureMessage(error: unknown): string {
  if (error instanceof AccessError || error instanceof InputError) return error.message;
  return 'Request could not be completed. Verify the input and try again.';
}

function readText(form: FormData, key: string): string {
  const value = form.get(key);
  if (value !== null && typeof value !== 'string') throw new InputError('Invalid form input.');
  return value ?? '';
}

const denied: CatalogActionResult = { ok: false, message: 'Access denied.' };

async function sameOrigin() {
  return (await headers()).get('origin') === origin();
}

function guarded(work: (form: FormData, token: string | undefined) => Promise<string>): Action {
  return async (_previous, form) => {
    if (!(await sameOrigin())) return denied;
    try {
      const message = await work(form, await sessionToken());
      // Prices feed the quotation editor, so Sales pages are refreshed too.
      revalidatePath('/products', 'layout');
      revalidatePath('/sales', 'layout');
      return { ok: true, message };
    } catch (error) {
      return { ok: false, message: failureMessage(error) };
    }
  };
}

export async function createProductAction(previous: CatalogActionResult | null, form: FormData) {
  if (!(await sameOrigin())) return denied;
  let destination: string;
  try {
    const created = await createProduct(await sessionToken(), {
      sku: readText(form, 'sku'),
      name: readText(form, 'name'),
      kind: readText(form, 'kind'),
      description: readText(form, 'description'),
      isBundle: readText(form, 'isBundle') === 'on',
      currency: readText(form, 'currency'),
      warrantyMonths: readText(form, 'warrantyMonths'),
      listPrice: readText(form, 'listPrice'),
      cost: readText(form, 'cost'),
    });
    destination = `/products/${created.id}`;
  } catch (error) {
    return { ok: false, message: failureMessage(error) };
  }
  revalidatePath('/products', 'layout');
  void previous;
  redirect(destination);
}

export async function updateProductAction(previous: CatalogActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await updateProduct(token, {
      productId: readText(data, 'productId'),
      name: readText(data, 'name'),
      kind: readText(data, 'kind'),
      description: readText(data, 'description'),
      warrantyMonths: readText(data, 'warrantyMonths'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return 'Product updated.';
  })(previous, form);
}

export async function setPriceAction(previous: CatalogActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await setProductPrice(token, {
      productId: readText(data, 'productId'),
      listPrice: readText(data, 'listPrice'),
      cost: readText(data, 'cost'),
      reason: readText(data, 'reason'),
    });
    return 'New price recorded. Earlier quotations keep the price they used.';
  })(previous, form);
}

export async function setStatusAction(previous: CatalogActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    const result = await setProductStatus(token, {
      productId: readText(data, 'productId'),
      status: readText(data, 'status'),
      reason: readText(data, 'reason'),
      expectedVersion: readText(data, 'expectedVersion'),
    });
    return result.status === 'active' ? 'Product reactivated.' : 'Product discontinued.';
  })(previous, form);
}

export async function addComponentAction(previous: CatalogActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await addBundleComponent(token, {
      bundleId: readText(data, 'bundleId'),
      componentId: readText(data, 'componentId'),
      quantity: readText(data, 'quantity'),
    });
    return 'Component added.';
  })(previous, form);
}

export async function removeComponentAction(previous: CatalogActionResult | null, form: FormData) {
  return guarded(async (data, token) => {
    await removeBundleComponent(token, {
      bundleId: readText(data, 'bundleId'),
      componentId: readText(data, 'componentId'),
    });
    return 'Component removed.';
  })(previous, form);
}
