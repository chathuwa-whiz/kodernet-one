'use client';

import { useActionState, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

// Shared form building blocks for modules whose server actions return { ok, message }.

export interface ActionResult {
  ok: boolean;
  message: string;
}

export type ServerAction = (previous: ActionResult | null, form: FormData) => Promise<ActionResult>;

export const selectClass =
  'h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none disabled:opacity-50';
export const textareaClass =
  'min-h-20 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none';

export function ResultMessage({ state }: { state: ActionResult | null }) {
  if (!state) return null;
  return (
    <p role="status" className={state.ok ? 'text-xs text-brand-ink' : 'text-xs text-destructive'}>
      {state.message}
    </p>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="grid gap-1 text-xs font-medium text-foreground">
      <span>{label}</span>
      {children}
      {hint ? <span className="font-normal text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function Hidden({ values }: { values: Record<string, string | number> }) {
  return (
    <>
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </>
  );
}

/**
 * A button that opens a dialog around one server action. The dialog closes when the
 * action succeeds; failures stay inline so the person can correct and resubmit.
 */
export function ActionDialog({
  trigger,
  title,
  description,
  action,
  submitLabel,
  pendingLabel,
  destructive,
  resetOnSuccess,
  children,
  wide,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  action: ServerAction;
  submitLabel: string;
  pendingLabel?: string;
  destructive?: boolean;
  resetOnSuccess?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, form) => {
      const result = await action(previous, form);
      if (result.ok) {
        setOpen(false);
        if (resetOnSuccess) formRef.current?.reset();
      }
      return result;
    },
    null,
  );
  return (
    <>
      <span onClick={() => setOpen(true)} className="contents">
        {trigger}
      </span>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={wide ? 'max-h-[90vh] overflow-y-auto sm:max-w-xl' : 'sm:max-w-md'}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <form ref={formRef} action={formAction} className="space-y-3">
            {children}
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={pending} className="w-full">
              {pending ? (pendingLabel ?? 'Saving…') : submitLabel}
            </Button>
            <ResultMessage state={state} />
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
