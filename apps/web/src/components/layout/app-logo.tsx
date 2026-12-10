import { cn } from "@propninja/ui/lib/utils";
import Image from "next/image";
import Link from "next/link";

export function AppLogo({
  className,
  compact,
  tone = "brand",
}: {
  className?: string;
  compact?: boolean;
  tone?: "brand" | "inverse";
}) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5", className)}>
      <Image
        src="/brand/logo.png"
        alt="PropNinja"
        width={compact ? 36 : 44}
        height={compact ? 36 : 44}
        className="h-9 w-auto object-contain"
        priority
      />
      {!compact ? (
        <span
          className={cn(
            "font-heading text-lg font-bold uppercase tracking-tight",
            tone === "inverse" ? "text-white" : "text-[#204060] dark:text-white",
          )}
        >
          Prop
          <span
            className={tone === "inverse" ? "text-[#F0B4B4]" : "text-[#C02020] dark:text-[#F0B4B4]"}
          >
            Ninja
          </span>
        </span>
      ) : null}
    </Link>
  );
}
