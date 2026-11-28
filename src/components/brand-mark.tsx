import logo from "@/assets/meridian_logo.png.asset.json";
import icon from "@/assets/meridian_icon.png.asset.json";

export function BrandMark({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center overflow-hidden rounded-md bg-[#0b1628] ${className}`}>
      {compact
        ? <img src={icon.url} alt="Meridian" className="h-8 w-8" width={32} height={32} />
        : <img src={logo.url} alt="Meridian" className="h-8 w-auto" height={32} />}
    </span>
  );
}
