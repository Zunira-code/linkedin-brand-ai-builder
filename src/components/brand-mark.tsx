export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 64 64" className="h-7 w-7" aria-hidden>
        <rect width="64" height="64" rx="14" fill="currentColor" opacity="0.12" />
        <path d="M14 46V18l18 16 18-16v28" fill="none" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <span className="font-display text-lg font-semibold">Meridian</span>
    </span>
  );
}
