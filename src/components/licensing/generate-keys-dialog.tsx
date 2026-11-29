'use client';

import { useActionState, useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  generateKeysAction,
  type LicensingActionResult,
} from '@/modules/licensing/actions';
import { LICENSE_PLANS, LICENSE_PLAN_TYPES } from '@/modules/licensing/types';

export function GenerateKeysDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [state, action, pending] = useActionState<
    LicensingActionResult | null,
    FormData
  >(generateKeysAction, null);
  const [copiedBatch, setCopiedBatch] = useState(false);

  async function copyGeneratedBatch() {
    if (!state?.generatedKeys?.length) return;
    const text = state.generatedKeys.map((k) => k.key).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBatch(true);
      window.setTimeout(() => setCopiedBatch(false), 1800);
    } catch {
      // Ignore clipboard failure; keys stay visible on screen for manual copy.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-ui="generate-keys-dialog">
        <DialogHeader>
          <DialogTitle>Generate POS license keys</DialogTitle>
          <DialogDescription>
            Creates unambiguous activation keys for Kodernet POS installations.
            Raw keys appear once after creation and are masked in tables by
            default.
          </DialogDescription>
        </DialogHeader>

        <form action={action} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-medium text-foreground">
              <span>Entitlement plan</span>
              <select
                name="type"
                defaultValue="1year"
                className="h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
              >
                {LICENSE_PLAN_TYPES.map((plan) => (
                  <option key={plan} value={plan}>
                    {LICENSE_PLANS[plan].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-xs font-medium text-foreground">
              <span>Quantity (1 - 50)</span>
              <Input
                name="count"
                type="number"
                min={1}
                max={50}
                defaultValue={1}
                required
              />
            </label>
          </div>

          <label className="grid gap-1 text-xs font-medium text-foreground">
            <span>Customer or shop name (optional)</span>
            <Input
              name="customerName"
              maxLength={160}
              placeholder="e.g. Ceylon Bakehouse - Kandy"
            />
          </label>

          <label className="grid gap-1 text-xs font-medium text-foreground">
            <span>Notes (optional)</span>
            <Input
              name="notes"
              maxLength={500}
              placeholder="Sales order, bundle, or branch reference"
            />
          </label>

          <Button type="submit" disabled={pending} className="w-full">
            <Plus className="size-4" />
            {pending ? 'Generating keys…' : 'Generate license keys'}
          </Button>
        </form>

        {state && (
          <div className="space-y-2.5 pt-2">
            <p
              role="status"
              className={
                state.ok ? 'text-xs text-brand-ink' : 'text-xs text-destructive'
              }
            >
              {state.message}
            </p>

            {state.generatedKeys && state.generatedKeys.length > 0 && (
              <div className="space-y-2 rounded-xl bg-muted/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    New keys ready for handover
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={copyGeneratedBatch}
                  >
                    {copiedBatch ? (
                      <>
                        <Check className="size-3.5 text-brand-ink" />
                        Copied all
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" />
                        Copy all
                      </>
                    )}
                  </Button>
                </div>
                <ul className="max-h-48 space-y-1.5 overflow-y-auto">
                  {state.generatedKeys.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border bg-background px-2.5 py-1.5"
                    >
                      <code className="text-xs tabular-nums text-foreground">
                        {item.key}
                      </code>
                      <span className="text-xs text-muted-foreground">
                        {item.type}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
