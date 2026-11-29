'use client';

import { useActionState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { changeAccess } from '@/modules/identity/actions';

export function AdminForm({
  id,
  kind,
  title,
  description,
  children,
  confirmation,
}: {
  id?: string;
  kind: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  confirmation?: string;
}) {
  const [message, action, busy] = useActionState(changeAccess, '');
  const saved = message === 'Change saved.';

  return (
    <details
      id={id}
      className="admin-form group rounded-2xl bg-muted/40 px-4 py-3.5 sm:px-5 sm:py-4"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block">{title}</span>
          {description && (
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
              {description}
            </span>
          )}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
          strokeWidth={1.75}
        />
      </summary>

      <form
        action={action}
        onSubmit={(e) => {
          if (confirmation && !window.confirm(confirmation)) e.preventDefault();
        }}
        className="mt-4 grid grid-cols-1 items-end gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
      >
        <input type="hidden" name="kind" value={kind} />
        {children}
        <label className="grid gap-1.5 text-xs font-medium text-foreground">
          <span>Reason</span>
          <input
            name="reason"
            required
            maxLength={240}
            placeholder="Short audit note"
            className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-normal text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
          />
        </label>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy} className="h-10 rounded-xl px-4">
            {busy ? 'Saving…' : title}
          </Button>
        </div>
        {message && (
          <p
            aria-live="polite"
            className={cn(
              'sm:col-span-2 lg:col-span-3 rounded-xl px-3 py-2 text-sm',
              saved
                ? 'bg-brand/15 text-brand-ink font-medium'
                : 'bg-destructive/10 text-destructive',
            )}
          >
            {message}
          </p>
        )}
      </form>
    </details>
  );
}
