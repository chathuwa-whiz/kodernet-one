import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { addCalendarDays, colomboToday } from '@/lib/format';
import {
  addBundleComponent,
  createProduct,
  getProductDetail,
  getProductList,
  removeBundleComponent,
  setProductPrice,
  setProductStatus,
  updateProduct,
} from '@/modules/catalog/service';
import { administer, bootstrap } from '@/modules/identity/admin';
import { AccessError } from '@/modules/identity/policy';
import { signIn } from '@/modules/identity/store';
import { issueInvoice, getInvoiceDetail } from '@/modules/finance/receivables';
import {
  copyQuotation,
  createOrderFromQuotation,
  createQuotation,
  getOrderDetail,
  getQuotationDetail,
  getQuotationEditor,
  transitionQuotation,
  updateQuotationDraft,
} from '@/modules/sales/quotation-service';
import { createLead } from '@/modules/sales/service';
import { db } from '@/prisma/db';

// All products, prices, customers and costs below are synthetic.
after(() => db.close());

const rejects = (promise: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(promise, (e: unknown) => e instanceof Error && pattern.test(e.message), String(pattern));

test('product catalogue: SKUs, price history, bundles and catalogue-linked quotations on PostgreSQL', async (t) => {
  await bootstrap(
    { name: 'Catalogue Admin', email: 'cat-admin@kodernet.com', subject: 'sub-cat-admin', department: 'Management' },
    'catalogue-fixture',
  );
  const admin = (await signIn('sub-cat-admin'))!;
  assert.ok(admin);

  async function staff(subject: string, email: string, key: string, grants: string[]) {
    await administer(admin, { kind: 'role', role: key, name: key }, 'Fixture role');
    for (const permission of grants) {
      await administer(admin, { kind: 'permission', role: key, permission, grant: true }, 'Fixture grant');
    }
    await administer(admin, { kind: 'approve', input: { name: subject, email, subject, department: 'Product' } }, 'Fixture employee');
    const user = await db.orm.public.User.where({ email }).first();
    assert.ok(user);
    await administer(admin, { kind: 'membership', id: user.id, role: key, grant: true }, 'Fixture membership');
    const token = await signIn(subject);
    assert.ok(token);
    return { token, id: user.id };
  }

  const manager = await staff('sub-c-manager', 'c-manager@kodernet.com', 'c-manager', ['products.read', 'products.manage']);
  const viewer = await staff('sub-c-viewer', 'c-viewer@kodernet.com', 'c-viewer', ['products.read']);
  const seller = await staff('sub-c-seller', 'c-seller@kodernet.com', 'c-seller', ['sales.read', 'sales.manage']);
  const outsider = await staff('sub-c-out', 'c-out@kodernet.com', 'c-out', []);

  let licence = 0;
  let terminal = 0;
  let support = 0;
  let bundle = 0;

  await t.test('only product managers can change the catalogue; cost stays hidden from everyone else', async () => {
    const input = { sku: 'pos-lifetime', name: 'Kodernet POS lifetime licence', kind: 'software', listPrice: '95000.00', cost: '12000.00' };
    await assert.rejects(createProduct(viewer.token, input), AccessError);
    await assert.rejects(createProduct(seller.token, input), AccessError);
    await assert.rejects(createProduct(outsider.token, input), AccessError);
    await assert.rejects(getProductList(outsider.token), AccessError);

    licence = (await createProduct(manager.token, { ...input, warrantyMonths: '12' })).id;
    terminal = (await createProduct(manager.token, { sku: 'TERM-15', name: 'POS touch terminal 15"', kind: 'hardware', listPrice: '185000.00', cost: '140000.00', warrantyMonths: 24 })).id;
    support = (await createProduct(manager.token, { sku: 'SUP-ANNUAL', name: 'Annual support plan', kind: 'service', listPrice: '24000' })).id;

    const asManager = await getProductDetail(manager.token, licence);
    assert.equal(asManager.product.sku, 'POS-LIFETIME', 'SKUs are normalised to capitals');
    assert.equal(asManager.product.listPrice, '95000.00');
    assert.equal(asManager.product.cost, '12000.00');
    assert.equal(asManager.product.currency, 'LKR');
    assert.equal(asManager.product.warrantyMonths, 12);
    assert.equal(asManager.prices.length, 1);
    assert.equal(asManager.prices[0].reason, 'Initial price');

    const asViewer = await getProductDetail(viewer.token, licence);
    assert.equal(asViewer.product.listPrice, '95000.00');
    assert.equal(asViewer.product.cost, null);
    assert.ok(asViewer.prices.every((p) => p.cost === null));
    const listed = await getProductList(viewer.token);
    assert.ok(listed.products.every((p) => p.cost === null));
    assert.ok(!JSON.stringify(listed).includes('12000'), 'cost never reaches a read-only viewer');

    await assert.rejects(setProductPrice(viewer.token, { productId: licence, listPrice: '1.00', reason: 'nope' }), AccessError);
    await assert.rejects(setProductStatus(seller.token, { productId: licence, status: 'discontinued', reason: 'nope', expectedVersion: 1 }), AccessError);
  });

  await t.test('SKUs and amounts are validated and SKUs are unique', async () => {
    const base = { name: 'Synthetic item', kind: 'other', listPrice: '10.00' };
    for (const sku of ['', 'A', 'has space', '-LEADING', 'X'.repeat(41), 'bad/slash']) {
      await rejects(createProduct(manager.token, { ...base, sku }), /SKUs use/);
    }
    await rejects(createProduct(manager.token, { ...base, sku: 'pos-lifetime' }), /already exists/);
    await rejects(createProduct(manager.token, { ...base, sku: 'ZERO-1', listPrice: '0' }), /greater than zero/);
    await rejects(createProduct(manager.token, { ...base, sku: 'FRAC-1', listPrice: '10.005' }), /decimal|digits|places/i);
    await rejects(createProduct(manager.token, { ...base, sku: 'NEG-COST', cost: '-1' }), /cannot be negative|negative/);
    await rejects(createProduct(manager.token, { ...base, sku: 'BAD-KIND', kind: 'gadget' }), /product type/);
    await rejects(createProduct(manager.token, { ...base, sku: 'BAD-CUR', currency: 'rupees' }), /ISO currency/);
    await rejects(createProduct(manager.token, { ...base, sku: 'BAD-WAR', warrantyMonths: '500' }), /Warranty/);
    // A free (zero-cost) item is allowed; only the list price must be positive.
    const free = await createProduct(manager.token, { ...base, sku: 'FREE-COST', cost: '0' });
    assert.ok(free.id > 0);
    // Concurrent creation of one SKU yields one product, never a duplicate.
    const racing = await Promise.allSettled(Array.from({ length: 4 }, () => createProduct(manager.token, { ...base, sku: 'RACE-1' })));
    assert.equal(racing.filter((r) => r.status === 'fulfilled').length, 1);
    const stored = await db.orm.public.Product.where({ sku: 'RACE-1' }).all();
    assert.equal(stored.length, 1);
  });

  await t.test('price history is append-only, reasoned and race safe', async () => {
    await rejects(setProductPrice(manager.token, { productId: licence, listPrice: '95000.00', cost: '12000.00', reason: 'Same again' }), /unchanged/);
    await rejects(setProductPrice(manager.token, { productId: licence, listPrice: '99000.00', reason: '' }), /reason/);
    await rejects(setProductPrice(manager.token, { productId: licence, listPrice: '0.00', reason: 'Free?' }), /greater than zero/);
    await rejects(setProductPrice(manager.token, { productId: 999_999, listPrice: '5.00', reason: 'Missing product' }), /not found/);

    await setProductPrice(manager.token, { productId: licence, listPrice: '99000.00', cost: '13000.00', reason: 'Annual price review' });
    const detail = await getProductDetail(manager.token, licence);
    assert.equal(detail.product.listPrice, '99000.00');
    assert.equal(detail.prices.length, 2);
    assert.equal(detail.prices[0].listPrice, '99000.00', 'newest first');
    assert.equal(detail.prices[0].reason, 'Annual price review');
    assert.equal(detail.prices[1].listPrice, '95000.00', 'the earlier price is kept');
    assert.equal(detail.prices[1].reason, 'Initial price');

    // The same change submitted five times at once records exactly one new entry.
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => setProductPrice(manager.token, { productId: licence, listPrice: '101000.00', cost: '13000.00', reason: 'Concurrent change' })),
    );
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await getProductDetail(manager.token, licence)).prices.length, 3);
    // Restore the price the quotation scenarios below rely on.
    await setProductPrice(manager.token, { productId: licence, listPrice: '99000.00', cost: '13000.00', reason: 'Reverted after review' });

    const rows = await db.orm.public.ProductPrice.where({ productId: licence }).all();
    assert.equal(rows.length, 4);
  });

  await t.test('details can be edited with a version check; SKU and currency stay fixed', async () => {
    const before = await getProductDetail(manager.token, support);
    await updateProduct(manager.token, {
      productId: support,
      name: 'Annual support plan (24/7)',
      kind: 'service',
      description: 'Phone and remote support',
      warrantyMonths: '',
      expectedVersion: before.product.version,
    });
    const after = await getProductDetail(manager.token, support);
    assert.equal(after.product.name, 'Annual support plan (24/7)');
    assert.equal(after.product.sku, 'SUP-ANNUAL');
    assert.equal(after.product.version, before.product.version + 1);
    await rejects(
      updateProduct(manager.token, { productId: support, name: 'Stale edit', kind: 'service', expectedVersion: before.product.version }),
      /changed by someone else/,
    );
    await assert.rejects(updateProduct(viewer.token, { productId: support, name: 'x', kind: 'service', expectedVersion: after.product.version }), AccessError);
  });

  await t.test('bundles are flat sets of active products', async () => {
    bundle = (await createProduct(manager.token, { sku: 'BUNDLE-STARTER', name: 'Starter shop bundle', kind: 'hardware', isBundle: true, listPrice: '270000.00' })).id;
    const other = (await createProduct(manager.token, { sku: 'BUNDLE-OTHER', name: 'Another bundle', kind: 'other', isBundle: true, listPrice: '1000.00' })).id;
    const usd = (await createProduct(manager.token, { sku: 'USD-ITEM', name: 'Dollar priced item', kind: 'software', currency: 'usd', listPrice: '500.00' })).id;

    await rejects(addBundleComponent(manager.token, { bundleId: licence, componentId: terminal, quantity: 1 }), /Only a bundle/);
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: bundle, quantity: 1 }), /cannot contain itself/);
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: other, quantity: 1 }), /cannot be nested/);
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: terminal, quantity: 0 }), /Quantity/);
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: terminal, quantity: 1001 }), /Quantity/);
    await assert.rejects(addBundleComponent(viewer.token, { bundleId: bundle, componentId: terminal, quantity: 1 }), AccessError);
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: usd, quantity: 1 }), /currency/i);

    await addBundleComponent(manager.token, { bundleId: bundle, componentId: licence, quantity: 1 });
    await addBundleComponent(manager.token, { bundleId: bundle, componentId: terminal, quantity: 2 });
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: terminal, quantity: 1 }), /already in this bundle/);

    const detail = await getProductDetail(manager.token, bundle);
    assert.deepEqual(detail.components.map((c) => [c.sku, c.quantity]).sort(), [['POS-LIFETIME', 1], ['TERM-15', 2]]);
    assert.ok(!detail.addableComponents.some((c) => c.id === bundle || c.id === other), 'bundles and the bundle itself are not offered');
    const part = await getProductDetail(manager.token, terminal);
    assert.deepEqual(part.includedIn.map((b) => b.sku), ['BUNDLE-STARTER']);

    await removeBundleComponent(manager.token, { bundleId: bundle, componentId: terminal });
    await rejects(removeBundleComponent(manager.token, { bundleId: bundle, componentId: terminal }), /not in this bundle/);
    await addBundleComponent(manager.token, { bundleId: bundle, componentId: terminal, quantity: 2 });
  });

  await t.test('listing filters, searches and hides discontinued products by default', async () => {
    const all = await getProductList(manager.token, { status: 'all' });
    assert.ok(all.filter.matching >= 8);
    const hardware = await getProductList(manager.token, { kind: 'hardware' });
    assert.ok(hardware.products.length >= 2 && hardware.products.every((p) => p.kind === 'hardware'));
    const search = await getProductList(manager.token, { q: 'term' });
    assert.ok(search.products.some((p) => p.sku === 'TERM-15'));
    const wildcard = await getProductList(manager.token, { q: '%' });
    assert.equal(wildcard.products.length, 0, 'LIKE wildcards in a search are matched literally');
    const bundles = (await getProductList(manager.token, { status: 'all' })).products.filter((p) => p.isBundle);
    assert.ok(bundles.some((b) => b.sku === 'BUNDLE-STARTER' && b.componentCount === 2));
    const pageBeyond = await getProductList(manager.token, { page: '9999' });
    assert.equal(pageBeyond.filter.page, pageBeyond.filter.pageCount, 'an out-of-range page is clamped');
  });

  const today = colomboToday();
  const validUntil = addCalendarDays(today, 30);

  async function newLead(name: string) {
    return createLead(seller.token, { businessName: name, contactName: 'Synthetic Contact', phone: '+94 77 000 0000', source: 'referral' });
  }

  await t.test('quotations take catalogue price and cost server-side; the discount rules still apply', async () => {
    const lead = await newLead('Synthetic Catalogue Shop');
    const editor = await getQuotationEditor(seller.token, { leadId: lead.id });
    assert.ok(editor.catalogue.some((p) => p.sku === 'POS-LIFETIME' && p.listPrice === '99000.00'));
    assert.ok(!editor.catalogue.some((p) => p.sku === 'USD-ITEM'), 'only products in the quotation currency are offered');
    assert.ok(!editor.catalogue.some((p) => p.sku === 'BUNDLE-OTHER'), 'a bundle without components cannot be quoted');
    assert.ok(!JSON.stringify(editor.catalogue).includes('13000'), 'the editor never receives cost');

    const created = await createQuotation(seller.token, {
      leadId: lead.id,
      validUntil,
      lines: [
        // The submitted price is ignored for a catalogue line: the catalogue's list price is used.
        { kind: 'service', description: '', quantity: 2, unitPrice: '1.00', discount: '0', productId: licence, sku: 'WRONG-SKU' },
        { kind: 'software', description: 'Custom onboarding visit', quantity: 1, unitPrice: '15000.00', discount: '0' },
      ],
    });
    const detail = await getQuotationDetail(seller.token, created.id);
    const [catalogueLine, freeLine] = detail.lines;
    assert.equal(catalogueLine.productId, licence);
    assert.equal(catalogueLine.sku, 'POS-LIFETIME', 'the SKU comes from the catalogue, not the form');
    assert.equal(catalogueLine.unitPrice, '99000.00');
    assert.equal(catalogueLine.kind, 'software', 'the type follows the catalogue');
    assert.equal(catalogueLine.description, 'Kodernet POS lifetime licence', 'an empty description defaults to the product name');
    assert.equal(catalogueLine.lineTotal, '198000.00');
    assert.equal(freeLine.productId, null);
    assert.equal(freeLine.sku, null);
    assert.equal(detail.quotation.total, '213000.00');

    // Cost is snapshotted on the line at quoting time, but never shown to Sales.
    const stored = await db.orm.public.SalesQuotationLine.where({ quotationId: created.id }).all();
    assert.equal(stored.find((l) => l.productId === licence)?.unitCost, '13000.00');
    assert.equal(stored.find((l) => l.productId === null)?.unitCost, null);
    assert.ok(!JSON.stringify(detail).includes('"13000.00"') && !('unitCost' in catalogueLine));

    // Free-text lines keep working, and a catalogue discount over the threshold still needs approval.
    const discounted = await createQuotation(seller.token, {
      leadId: lead.id,
      validUntil,
      lines: [{ kind: 'hardware', description: '', quantity: 1, unitPrice: '1', discount: '30000.00', productId: terminal }],
    });
    const d = await getQuotationDetail(seller.token, discounted.id);
    assert.equal(d.quotation.subtotal, '185000.00');
    assert.equal(d.quotation.requiresApproval, true);
  });

  await t.test('invalid catalogue lines are refused', async () => {
    const lead = await newLead('Synthetic Refusal Shop');
    const line = (productId: unknown) => ({ kind: 'software', description: '', quantity: 1, unitPrice: '1', discount: '0', productId });
    const make = (lines: unknown[], currency?: string) => createQuotation(seller.token, { leadId: lead.id, validUntil, currency, lines });
    const usd = (await db.orm.public.Product.where({ sku: 'USD-ITEM' }).first())!;
    const emptyBundle = (await db.orm.public.Product.where({ sku: 'BUNDLE-OTHER' }).first())!;

    await rejects(make([line(999_999)]), /no longer exists/);
    await rejects(make([line(-4)]), /product/i);
    await rejects(make([line(usd.id)]), /priced in USD/);
    await rejects(make([line(licence)], 'USD'), /priced in LKR/);
    await rejects(make([line(emptyBundle.id)]), /no components/);
    await assert.rejects(createQuotation(outsider.token, { leadId: lead.id, validUntil, lines: [line(licence)] }), AccessError);

    // A complete bundle is quotable as a single line at the bundle's own price.
    const ok = await make([{ ...line(bundle), quantity: 1 }]);
    const detail = await getQuotationDetail(seller.token, ok.id);
    assert.equal(detail.lines[0].sku, 'BUNDLE-STARTER');
    assert.equal(detail.lines[0].unitPrice, '270000.00');
  });

  await t.test('saved quotations and orders keep the price they used when the catalogue changes', async () => {
    const lead = await newLead('Synthetic Price Change Shop');
    const quote = await createQuotation(seller.token, {
      leadId: lead.id,
      validUntil,
      lines: [{ kind: 'software', description: '', quantity: 1, unitPrice: '1', discount: '0', productId: licence }],
    });
    let version = (await getQuotationDetail(seller.token, quote.id)).quotation.version;
    await transitionQuotation(seller.token, { quotationId: quote.id, action: 'submit', expectedVersion: version });
    version = (await getQuotationDetail(seller.token, quote.id)).quotation.version;
    await transitionQuotation(seller.token, { quotationId: quote.id, action: 'accept', expectedVersion: version });
    const order = await createOrderFromQuotation(seller.token, { quotationId: quote.id });

    await setProductPrice(manager.token, { productId: licence, listPrice: '120000.00', cost: '14000.00', reason: 'Price increase after supplier change' });

    const quoted = await getQuotationDetail(seller.token, quote.id);
    assert.equal(quoted.lines[0].unitPrice, '99000.00', 'an accepted quotation is unaffected');
    const ordered = await getOrderDetail(seller.token, order.id);
    assert.equal(ordered.lines[0].unitPrice, '99000.00');
    assert.equal(ordered.lines[0].sku, 'POS-LIFETIME', 'the order keeps the SKU');
    const orderLines = await db.orm.public.SalesOrderLine.where({ orderId: order.id }).all();
    assert.equal(orderLines[0].unitCost, '13000.00', 'the order snapshots the cost at quoting time');
    assert.equal(orderLines[0].productId, licence);

    const invoice = await issueInvoice(seller.token, { orderId: order.id });
    const detail = await getInvoiceDetail(seller.token, invoice.id);
    assert.equal(detail.lines[0].sku, 'POS-LIFETIME', 'the invoice shows the SKU');
    assert.equal(detail.lines[0].unitPrice, '99000.00');
    assert.equal(detail.invoice.total, '99000.00');

    // Copying re-prices catalogue lines to today's list price.
    const copy = await copyQuotation(seller.token, { quotationId: quote.id });
    const copied = await getQuotationDetail(seller.token, copy.id);
    assert.equal(copied.lines[0].unitPrice, '120000.00');
    assert.equal(copied.lines[0].sku, 'POS-LIFETIME');

    // Saving an older draft again also picks up the current price.
    const draft = await createQuotation(seller.token, {
      leadId: lead.id,
      validUntil,
      lines: [{ kind: 'software', description: '', quantity: 1, unitPrice: '1', discount: '0', productId: licence }],
    });
    await setProductPrice(manager.token, { productId: licence, listPrice: '99000.00', cost: '13000.00', reason: 'Back to the earlier price' });
    const current = await getQuotationDetail(seller.token, draft.id);
    assert.equal(current.lines[0].unitPrice, '120000.00');
    await updateQuotationDraft(seller.token, {
      quotationId: draft.id,
      expectedVersion: current.quotation.version,
      validUntil,
      lines: [{ kind: 'software', description: '', quantity: 1, unitPrice: '1', discount: '0', productId: licence }],
    });
    assert.equal((await getQuotationDetail(seller.token, draft.id)).lines[0].unitPrice, '99000.00');
  });

  await t.test('discontinued products leave new quotations and bundles but stay on history', async () => {
    const before = await getProductDetail(manager.token, terminal);
    await rejects(setProductStatus(manager.token, { productId: terminal, status: 'discontinued', reason: '', expectedVersion: before.product.version }), /reason/);
    await rejects(setProductStatus(manager.token, { productId: terminal, status: 'active', reason: 'Already active', expectedVersion: before.product.version }), /already active/);
    await rejects(setProductStatus(manager.token, { productId: terminal, status: 'discontinued', reason: 'Stale', expectedVersion: before.product.version + 5 }), /changed by someone else/);

    // Quote the terminal first, then discontinue it.
    const lead = await newLead('Synthetic Discontinue Shop');
    const quote = await createQuotation(seller.token, {
      leadId: lead.id,
      validUntil,
      lines: [{ kind: 'hardware', description: '', quantity: 1, unitPrice: '1', discount: '0', productId: terminal }],
    });

    await setProductStatus(manager.token, { productId: terminal, status: 'discontinued', reason: 'Replaced by a newer terminal', expectedVersion: before.product.version });
    assert.equal((await getProductDetail(manager.token, terminal)).product.status, 'discontinued');
    const editor = await getQuotationEditor(seller.token, { leadId: lead.id });
    assert.ok(!editor.catalogue.some((p) => p.id === terminal), 'discontinued products are not offered');

    await rejects(
      createQuotation(seller.token, { leadId: lead.id, validUntil, lines: [{ kind: 'hardware', description: '', quantity: 1, unitPrice: '1', discount: '0', productId: terminal }] }),
      /discontinued/,
    );
    await rejects(addBundleComponent(manager.token, { bundleId: bundle, componentId: terminal, quantity: 1 }), /Only an active product|already in this bundle/);

    // The existing draft still shows its line, but cannot be saved until the line is removed.
    const draft = await getQuotationDetail(seller.token, quote.id);
    assert.equal(draft.lines[0].sku, 'TERM-15');
    await rejects(
      updateQuotationDraft(seller.token, {
        quotationId: quote.id,
        expectedVersion: draft.quotation.version,
        validUntil,
        lines: [{ kind: 'hardware', description: '', quantity: 1, unitPrice: '1', discount: '0', productId: terminal }],
      }),
      /discontinued/,
    );
    // Copying turns the discontinued line into a free-text line with the old price.
    const copy = await copyQuotation(seller.token, { quotationId: quote.id });
    const copied = await getQuotationDetail(seller.token, copy.id);
    assert.equal(copied.lines[0].productId, null);
    assert.equal(copied.lines[0].sku, null);
    assert.equal(copied.lines[0].unitPrice, '185000.00');

    const default_ = await getProductList(manager.token);
    assert.ok(!default_.products.some((p) => p.id === terminal));
    const discontinued = await getProductList(manager.token, { status: 'discontinued' });
    assert.ok(discontinued.products.some((p) => p.id === terminal));

    await setProductStatus(manager.token, { productId: terminal, status: 'active', reason: 'Reactivated for the clearance sale', expectedVersion: (await getProductDetail(manager.token, terminal)).product.version });
    assert.ok((await getQuotationEditor(seller.token, { leadId: lead.id })).catalogue.some((p) => p.id === terminal));
  });

  await t.test('every catalogue change is audited without amounts', async () => {
    const rows = await db.orm.public.AuditLog.all();
    const catalog = rows.filter((r) => r.action.startsWith('catalog.'));
    for (const action of [
      'catalog.product_created',
      'catalog.product_updated',
      'catalog.price_set',
      'catalog.product_discontinued',
      'catalog.product_active',
      'catalog.bundle_component_added',
      'catalog.bundle_component_removed',
    ]) {
      assert.ok(catalog.some((r) => r.action === action), action);
    }
    assert.ok(catalog.every((r) => r.actorId !== null && r.correlationId));
    const text = JSON.stringify(catalog);
    for (const amount of ['95000', '99000', '120000', '13000', '14000', '140000', '185000']) {
      assert.ok(!text.includes(amount), `audit log must not contain ${amount}`);
    }
    // The first price of each product is recorded in the price history, not the audit log.
    assert.ok(catalog.filter((r) => r.action === 'catalog.price_set').every((r) => r.reason && r.reason.length >= 3));
  });
});
