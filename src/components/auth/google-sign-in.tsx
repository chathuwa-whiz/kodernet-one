'use client';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from 'cn';

// Google's multicolour "G" mark, as required by Google's sign-in branding rules.
function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

/**
 * Posts to the Google start route (a plain form, so it works before hydration)
 * and shows a pending state while the browser follows the redirect.
 */
export function GoogleSignIn() {
  const [pending, setPending] = useState(false);

  // Coming back with the browser's Back button restores the page from the
  // back/forward cache with the pending state still set; reset it.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setPending(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  return (
    <form
      action="/api/auth/google/start"
      method="post"
      onSubmit={(e) => {
        if (pending) e.preventDefault();
        else setPending(true);
      }}
    >
      <button
        type="submit"
        aria-busy={pending}
        aria-disabled={pending}
        className={cn(
          'group relative flex h-12 w-full items-center gap-3 overflow-hidden rounded-md bg-brand pr-4 pl-1.5 text-[0.95rem] font-medium text-brand-foreground outline-none',
          'transition-[background-color,transform,box-shadow] duration-200 ease-out',
          'hover:bg-brand/90 hover:shadow-[0_8px_30px_-10px] hover:shadow-brand/60',
          'focus-visible:ring-3 focus-visible:ring-brand/45 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'motion-safe:active:scale-[0.985]',
          pending && 'cursor-progress',
        )}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-[0.3rem] bg-white">
          <GoogleMark className="size-[18px]" />
        </span>
        <span className="flex-1 text-left">
          {pending ? 'Opening Google…' : 'Continue with Google'}
        </span>
        <ArrowRight
          className={cn(
            'size-4 transition-transform duration-200 ease-out',
            pending ? 'opacity-0' : 'motion-safe:group-hover:translate-x-0.5',
          )}
          strokeWidth={2}
        />
        {pending && (
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-brand-foreground/10"
          >
            <span className="block h-full w-1/3 bg-brand-foreground/50 motion-safe:animate-[signin-progress_1.1s_ease-in-out_infinite]" />
          </span>
        )}
      </button>
    </form>
  );
}
