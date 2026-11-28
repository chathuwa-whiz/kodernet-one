import Link from 'next/link';
export function Input({
  label,
  name,
  type = 'text',
  required = true,
  max = 120,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        required={required}
        maxLength={max}
        min={type === 'number' ? 1 : undefined}
      />
    </label>
  );
}
export function Operation() {
  return (
    <label>
      Operation
      <select name="operation">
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
    <nav className="pagination" aria-label="Pages">
      {page > 1 && <Link href={path + '?page=' + (page - 1)}>Previous</Link>}
      <span>Page {page}</span>
      {more && <Link href={path + '?page=' + (page + 1)}>Next</Link>}
    </nav>
  );
}
