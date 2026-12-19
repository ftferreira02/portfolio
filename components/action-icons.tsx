/** Small icons that sit inside actions, so actions read differently from inline links. Decorative: the label carries the meaning. */

export function ArrowDown({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.5v10M3.5 8.5 8 13l4.5-4.5" />
    </svg>
  );
}

export function ArrowRight({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 8h10M8.5 3.5 13 8l-4.5 4.5" />
    </svg>
  );
}

/** A round play mark for "see it working" links. */
export function PlayDot({ className = "size-6" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent text-on-accent ${className}`} aria-hidden="true">
      <svg viewBox="0 0 16 16" className="size-2.5 translate-x-px" fill="currentColor">
        <path d="M4 2.5v11l9-5.5z" />
      </svg>
    </span>
  );
}
