import Link from 'next/link';

export function Input({
  label,
  name,
  type = 'text',
  required = true,
  max = 120,
  list,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  max?: number;
  list?: string;
  placeholder?: string;
}) {
  return (
    <label className="grid gap-1.5 text-xs font-medium text-foreground">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        maxLength={max}
        min={type === 'number' ? 1 : undefined}
        list={list}
        placeholder={placeholder}
        className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-normal text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
      />
    </label>
  );
}

export function Operation() {
  return (
    <label className="grid gap-1.5 text-xs font-medium text-foreground">
      <span>Operation</span>
      <select
        name="operation"
        className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-normal text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
      >
        <option value="grant">Grant</option>
        <option value="remove">Remove</option>
      </select>
    </label>
  );
}

export function Pagination({
  page,
  more,
  path,
}: {
  page: number;
  more: boolean;
  path: string;
}) {
  if (!more && page === 1) return null;
  return (
    <nav
      className="pagination flex items-center gap-3 text-sm"
      aria-label="Pages"
    >
      {page > 1 && (
        <Link
          href={path + '?page=' + (page - 1)}
          className="inline-flex h-9 items-center rounded-xl border bg-background px-3 font-medium text-foreground no-underline transition-colors hover:bg-muted"
        >
          Previous
        </Link>
      )}
      <span className="tabular-nums text-muted-foreground">Page {page}</span>
      {more && (
        <Link
          href={path + '?page=' + (page + 1)}
          className="inline-flex h-9 items-center rounded-xl border bg-background px-3 font-medium text-foreground no-underline transition-colors hover:bg-muted"
        >
          Next
        </Link>
      )}
    </nav>
  );
}
