export function BrandMark({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center overflow-hidden rounded-md bg-[#0b1628] ${className}`}>
      {compact
        ? <img src="/brand/meridian_icon.png" alt="Meridian" className="h-8 w-8" width={32} height={32} />
        : <img src="/brand/meridian_logo.png" alt="Meridian" className="h-8 w-auto" width={139} height={32} />}
    </span>
  );
}
