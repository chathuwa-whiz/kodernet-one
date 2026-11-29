'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Contact,
  Receipt,
  Package,
  Warehouse,
  Megaphone,
  UsersRound,
  Landmark,
  KeyRound,
  LifeBuoy,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';

// The business areas Kodernet One brings together. Mirrors the module list in
// the workspace shell; descriptions stay plain and functional.
const systems: { name: string; detail: string; icon: LucideIcon }[] = [
  { name: 'Customers', detail: 'Customer records, contacts and account history.', icon: Contact },
  { name: 'Sales', detail: 'Leads, quotations, orders and invoices.', icon: Receipt },
  { name: 'Products', detail: 'POS editions, hardware, services and bundles.', icon: Package },
  { name: 'Inventory', detail: 'Stock, suppliers, purchasing and serial numbers.', icon: Warehouse },
  { name: 'Marketing', detail: 'Campaigns, referrals and lead attribution.', icon: Megaphone },
  { name: 'People', detail: 'Teams, goals, leave and reviews.', icon: UsersRound },
  { name: 'Finance', detail: 'Receivables, payments and bank reconciliation.', icon: Landmark },
  { name: 'Licensing', detail: 'POS licenses, devices and activation status.', icon: KeyRound },
  { name: 'Support', detail: 'Tickets, installations and warranty work.', icon: LifeBuoy },
];

// Geometry in a 100x100 space so the diagram scales with its container.
const RING = 39;
const HUB = 15;
const NODE = 6.5;
const points = systems.map((_, i) => {
  const angle = (i / systems.length) * Math.PI * 2 - Math.PI / 2;
  return { x: 50 + RING * Math.cos(angle), y: 50 + RING * Math.sin(angle), angle };
});
const CYCLE_MS = 3200;

export function SystemOrbit() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Slowly walk through the systems so the "everything connects" idea reads
  // without interaction. Stops on hover/focus and for reduced-motion users.
  useEffect(() => {
    if (paused) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    if (reduce.matches) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible')
        setActive((i) => (i + 1) % systems.length);
    }, CYCLE_MS);
    return () => window.clearInterval(id);
  }, [paused]);

  const current = systems[active];
  const Icon = current.icon;

  return (
    <div
      ref={root}
      // On desktop the diagram also shrinks with viewport height so it never forces a scroll.
      className="flex w-full max-w-[30rem] flex-col items-center lg:max-w-[min(30rem,calc(100dvh-22rem))]"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node)) setPaused(false);
      }}
    >
      <div className="relative aspect-square w-full">
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="absolute inset-0 size-full overflow-visible"
        >
          <circle
            cx="50"
            cy="50"
            r={RING}
            fill="none"
            className="stroke-border"
            strokeDasharray="0.6 1.4"
            vectorEffect="non-scaling-stroke"
          />
          {points.map(({ angle }, i) => {
            const on = i === active;
            const from = { x: 50 + HUB * Math.cos(angle), y: 50 + HUB * Math.sin(angle) };
            const to = {
              x: 50 + (RING - NODE) * Math.cos(angle),
              y: 50 + (RING - NODE) * Math.sin(angle),
            };
            return (
              <line
                key={i}
                // Draw from the module toward the hub so the dash flow points inward.
                x1={to.x}
                y1={to.y}
                x2={from.x}
                y2={from.y}
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                className={cn(
                  'transition-[stroke,opacity] duration-500',
                  on
                    ? 'orbit-flow stroke-brand-ink opacity-100'
                    : 'stroke-border opacity-70',
                )}
                strokeWidth={on ? 1.5 : 1}
                strokeDasharray={on ? '3 3' : undefined}
              />
            );
          })}
        </svg>

        {/* Hub */}
        <div
          className="absolute top-1/2 left-1/2 grid size-[30%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border bg-background shadow-[0_10px_40px_-12px] shadow-brand/25"
          aria-hidden="true"
        >
          <span className="pointer-events-none absolute inset-[-7%] rounded-full border border-brand-ink/25 motion-safe:animate-[orbit-pulse_3.2s_ease-out_infinite]" />
          <span className="text-center leading-none">
            <span className="block text-[0.6rem] font-medium tracking-wide text-muted-foreground sm:text-[0.7rem]">
              Kodernet
            </span>
            <span className="mt-1 block text-xl font-semibold tracking-tight sm:text-2xl">
              One
            </span>
          </span>
        </div>

        {/* Module nodes */}
        <ul className="contents" aria-label="Kodernet One systems">
          {systems.map(({ name, icon: NodeIcon }, i) => {
            const on = i === active;
            const { x, y } = points[i];
            const below = y >= 50;
            return (
              <li
                key={name}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${name}: ${systems[i].detail}`}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => setActive(i)}
                  className={cn(
                    'group relative grid size-10 place-items-center rounded-full border bg-background transition-[border-color,background-color,color,transform,box-shadow] duration-300 ease-out outline-none sm:size-12',
                    'focus-visible:ring-3 focus-visible:ring-brand-ink/40',
                    'motion-safe:active:scale-95',
                    on
                      ? 'border-brand-ink/60 bg-brand/10 text-brand-ink shadow-[0_6px_24px_-8px] shadow-brand/40 motion-safe:scale-110'
                      : 'text-muted-foreground hover:border-foreground/25 hover:text-foreground',
                  )}
                >
                  <NodeIcon className="size-[18px] sm:size-5" strokeWidth={1.6} />
                </button>
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute left-1/2 hidden -translate-x-1/2 text-xs whitespace-nowrap transition-colors duration-300 sm:block',
                    below ? 'top-full mt-1.5' : 'bottom-full mb-1.5',
                    on ? 'font-medium text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {name}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Caption for the active system */}
      <div
        aria-live="polite"
        className="mt-8 flex min-h-[4.5rem] w-full max-w-sm items-start gap-3 sm:mt-10"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-background text-brand-ink">
          <Icon key={current.name} className="size-[18px] motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:fade-in" strokeWidth={1.6} />
        </span>
        <span
          key={current.name}
          className="grid gap-0.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300"
        >
          <strong className="text-sm font-medium">{current.name}</strong>
          <span className="text-sm leading-relaxed text-muted-foreground">
            {current.detail}
          </span>
        </span>
      </div>
    </div>
  );
}
