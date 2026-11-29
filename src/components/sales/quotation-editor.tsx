'use client';

import Link from 'next/link';
import { useActionState, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addCalendarDays, formatMoney } from '@/lib/format';
import { saveQuotationAction, type SalesActionResult } from '@/modules/sales/actions';
import {
  DISCOUNT_APPROVAL_THRESHOLD_BPS,
  MAX_QUOTE_LINES,
  formatBps,
  priceQuotation,
} from '@/modules/sales/pricing';
import {
  LINE_KINDS,
  LINE_KIND_LABELS,
  leadNumber,
  quotationNumber,
  type QuotationEditorView,
} from '@/modules/sales/types';
import { Field, ResultMessage } from './sales-forms';

const selectClass =
  'h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none disabled:opacity-50';
const textareaClass =
  'min-h-24 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none';

interface Row {
  key: number;
  kind: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  /** Set for catalogue lines: kind and unit price are then fixed to the catalogue's list price. */
  productId: number | null;
  sku: string | null;
  note?: string;
}

export function QuotationEditor({ view }: { view: QuotationEditorView }) {
  const { lead, quotation, today, catalogue } = view;
  const nextKey = useRef(100);
  const [rows, setRows] = useState<Row[]>(
    quotation?.lines.length
      ? quotation.lines.map((line, index) => {
          const base = {
            key: index,
            kind: line.kind,
            description: line.description,
            quantity: String(line.quantity),
            unitPrice: line.unitPrice,
            discount: line.discount === '0.00' ? '' : line.discount,
            productId: line.productId,
            sku: line.sku,
          };
          if (line.productId === null) return base;
          // A saved catalogue line is re-priced to today's list price when the draft is saved again.
          const option = catalogue.find((item) => item.id === line.productId);
          if (!option) return { ...base, note: 'No longer available in this currency. Remove this line.' };
          if (option.listPrice !== line.unitPrice) {
            return { ...base, unitPrice: option.listPrice, note: `Updated to the current list price (was ${line.unitPrice}).` };
          }
          return base;
        })
      : [{ key: 0, kind: 'software', description: '', quantity: '1', unitPrice: '', discount: '', productId: null, sku: null }],
  );
  const [state, action, pending] = useActionState<SalesActionResult | null, FormData>(saveQuotationAction, null);

  const payload = useMemo(
    () =>
      rows.map(({ kind, description, quantity, unitPrice, discount, productId, sku }) => ({
        kind,
        description,
        quantity,
        unitPrice,
        discount,
        productId,
        sku,
      })),
    [rows],
  );
  const preview = useMemo(() => priceQuotation(payload), [payload]);
  const currency = quotation?.currency ?? lead.currency;

  const update = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <form action={action} className="space-y-6" data-ui="quotation-editor">
      <input type="hidden" name="leadId" value={lead.id} />
      {quotation ? (
        <>
          <input type="hidden" name="quotationId" value={quotation.id} />
          <input type="hidden" name="expectedVersion" value={quotation.version} />
        </>
      ) : null}
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">
            <Link href={`/sales/leads/${lead.id}`} className="hover:text-foreground hover:underline">
              {leadNumber(lead.id)} · {lead.businessName}
            </Link>
          </p>
          <h1 className="text-xl font-medium tracking-tight text-foreground">
            {quotation ? `Edit ${quotationNumber(quotation.id)}` : 'New quotation'}
          </h1>
          <p className="text-xs text-muted-foreground">For {lead.contactName}. Amounts are before tax.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section aria-labelledby="quote-lines" className="space-y-3 rounded-2xl bg-muted/35 p-3 sm:p-4">
            <h2 id="quote-lines" className="px-1 text-sm font-medium text-foreground">
              Line items
            </h2>
            <ul className="space-y-3">
              {rows.map((row, index) => {
                const priced = preview.ok ? preview.value.lines[index] : null;
                return (
                  <li key={row.key} className="space-y-2 rounded-xl bg-background p-3" data-ui="quote-line">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[140px_minmax(0,1fr)]">
                      <Field label="Type">
                        <select
                          value={row.kind}
                          onChange={(e) => update(row.key, { kind: e.target.value })}
                          disabled={row.productId !== null}
                          className={selectClass}
                        >
                          {LINE_KINDS.map((kind) => (
                            <option key={kind} value={kind}>
                              {LINE_KIND_LABELS[kind]}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Description">
                        <Input
                          value={row.description}
                          onChange={(e) => update(row.key, { description: e.target.value })}
                          maxLength={200}
                          placeholder="Kodernet POS lifetime licence"
                          aria-label={`Line ${index + 1} description`}
                        />
                      </Field>
                    </div>
                    {row.sku && (
                      <p className="px-1 text-xs text-muted-foreground" data-ui="catalogue-line">
                        Catalogue item <span className="font-medium text-foreground">{row.sku}</span>. The price follows the catalogue; use the discount to reduce it.
                      </p>
                    )}
                    {row.note && (
                      <p className="px-1 text-xs text-destructive" role="status">
                        {row.note}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[90px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                      <Field label="Qty">
                        <Input
                          value={row.quantity}
                          onChange={(e) => update(row.key, { quantity: e.target.value })}
                          inputMode="numeric"
                          aria-label={`Line ${index + 1} quantity`}
                        />
                      </Field>
                      <Field label={`Unit price (${currency})`}>
                        <Input
                          value={row.unitPrice}
                          onChange={(e) => update(row.key, { unitPrice: e.target.value })}
                          readOnly={row.productId !== null}
                          inputMode="decimal"
                          placeholder="0.00"
                          aria-label={`Line ${index + 1} unit price`}
                        />
                      </Field>
                      <Field label="Discount (amount)">
                        <Input
                          value={row.discount}
                          onChange={(e) => update(row.key, { discount: e.target.value })}
                          inputMode="decimal"
                          placeholder="0.00"
                          aria-label={`Line ${index + 1} discount`}
                        />
                      </Field>
                      <div className="grid gap-1 text-xs font-medium text-foreground">
                        <span>Line total</span>
                        <span className="flex h-9 items-center tabular-nums text-sm text-muted-foreground">
                          {priced ? formatMoney(priced.lineTotal, currency) : '—'}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-end justify-end sm:col-span-1">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={rows.length === 1}
                          onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                          aria-label={`Remove line ${index + 1}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={rows.length >= MAX_QUOTE_LINES}
                onClick={() =>
                  setRows((current) => [
                    ...current,
                    { key: nextKey.current++, kind: 'hardware', description: '', quantity: '1', unitPrice: '', discount: '', productId: null, sku: null },
                  ])
                }
              >
                <Plus className="size-4" />
                Add custom line
              </Button>
              <label className="grid gap-1 text-xs font-medium text-foreground">
                <span className="sr-only">Add from catalogue</span>
                <select
                  value=""
                  disabled={rows.length >= MAX_QUOTE_LINES || !catalogue.length}
                  onChange={(e) => {
                    const option = catalogue.find((item) => String(item.id) === e.target.value);
                    if (!option) return;
                    setRows((current) => [
                      ...current,
                      {
                        key: nextKey.current++,
                        kind: option.kind,
                        description: option.name,
                        quantity: '1',
                        unitPrice: option.listPrice,
                        discount: '',
                        productId: option.id,
                        sku: option.sku,
                      },
                    ]);
                  }}
                  className={selectClass}
                  data-ui="add-from-catalogue"
                >
                  <option value="">{catalogue.length ? `Add from catalogue (${currency})…` : `No active ${currency} products`}</option>
                  {catalogue.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sku} · {item.name} · {formatMoney(item.listPrice, item.currency)}
                      {item.isBundle ? ' (bundle)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section aria-labelledby="quote-terms" className="space-y-3 rounded-2xl bg-muted/35 p-3 sm:p-4">
            <h2 id="quote-terms" className="px-1 text-sm font-medium text-foreground">
              Validity and terms
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[200px_100px]">
              <Field label="Valid until">
                <Input
                  name="validUntil"
                  type="date"
                  required
                  min={today}
                  defaultValue={quotation?.validUntil ?? addCalendarDays(today, 30)}
                />
              </Field>
              <Field label="Currency">
                <Input name="currency" maxLength={3} pattern="[A-Za-z]{3}" defaultValue={currency} required />
              </Field>
            </div>
            <Field label="Terms (optional)" hint="Payment schedule, warranty, delivery. Copied onto the order when confirmed.">
              <textarea name="terms" maxLength={2000} defaultValue={quotation?.terms ?? ''} className={textareaClass} />
            </Field>
          </section>
        </div>

        <aside aria-label="Quotation summary" className="h-fit space-y-4 rounded-2xl bg-muted/45 p-4 xl:sticky xl:top-4">
          <h2 className="text-sm font-medium text-foreground">Summary</h2>
          {preview.ok ? (
            <dl className="space-y-2 text-sm" data-ui="quote-summary">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatMoney(preview.value.subtotal, currency)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Discount ({formatBps(preview.value.discountBps)})</dt>
                <dd className="tabular-nums">−{formatMoney(preview.value.discountTotal, currency)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-border/70 pt-2 text-base font-medium">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatMoney(preview.value.total, currency)}</dd>
              </div>
              <p className="text-xs text-muted-foreground">Before tax. Totals are recalculated on the server when you save.</p>
              {preview.value.requiresApproval ? (
                <p className="rounded-xl bg-background p-3 text-xs leading-relaxed text-foreground" role="status">
                  Discounts above {formatBps(DISCOUNT_APPROVAL_THRESHOLD_BPS)} need approval from a different person
                  with the sales.approve permission before this can be issued.
                </p>
              ) : null}
            </dl>
          ) : (
            <p className="rounded-xl bg-background p-3 text-xs leading-relaxed text-muted-foreground" role="status">
              {preview.error}
            </p>
          )}
          <div className="space-y-2">
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? 'Saving…' : 'Save draft'}
            </Button>
            <Link
              href={quotation ? `/sales/quotations/${quotation.id}` : `/sales/leads/${lead.id}`}
              className="block text-center text-xs text-muted-foreground hover:text-foreground"
            >
              Discard changes
            </Link>
            <ResultMessage state={state} />
          </div>
        </aside>
      </div>
    </form>
  );
}
