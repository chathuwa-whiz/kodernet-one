'use client';
import { useActionState } from 'react';
import { changeAccess } from '@/modules/identity/actions';
import { Button } from '@/components/ui/button';

export function AdminForm({
  kind,
  title,
  children,
  confirmation,
}: {
  kind: string;
  title: string;
  children: React.ReactNode;
  confirmation?: string;
}) {
  const [message, action, busy] = useActionState(changeAccess, '');
  return (
    <details className="admin-form">
      <summary>{title}</summary>
      <form
        action={action}
        onSubmit={(e) => {
          if (confirmation && !window.confirm(confirmation)) e.preventDefault();
        }}
      >
        <input type="hidden" name="kind" value={kind} />
        {children}
        <label>
          Reason
          <input name="reason" required maxLength={240} />
        </label>
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : title}
          </Button>
        </div>
        {message && <p aria-live="polite">{message}</p>}
      </form>
    </details>
  );
}
