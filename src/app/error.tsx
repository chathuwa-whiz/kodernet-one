'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="auth-panel">
      <h1>Workspace unavailable</h1>
      <p>We could not load this page.</p>
      <button className="text-link" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
