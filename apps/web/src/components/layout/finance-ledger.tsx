"use client";

import { useSession } from "@/hooks/use-session";
import { cn } from "@propninja/ui/lib/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";

const MODES: { href: string; label: string; roles: Array<"admin" | "manager" | "agent"> }[] = [
  { href: "/bookings", label: "Bookings", roles: ["admin", "manager", "agent"] },
  { href: "/tcf", label: "Closures", roles: ["admin", "manager", "agent"] },
  { href: "/incentives", label: "Incentives", roles: ["admin", "manager", "agent"] },
  { href: "/incentives/team", label: "Team", roles: ["admin", "manager"] },
  { href: "/approvals", label: "Approvals", roles: ["admin"] },
  { href: "/incentives/disbursement", label: "Disbursement", roles: ["admin"] },
  { href: "/appraisals", label: "Appraisal", roles: ["admin", "manager", "agent"] },
  { href: "/documents", label: "Documents", roles: ["admin", "manager", "agent"] },
];

function activeHref(pathname: string): string {
  const match = [...MODES]
    .sort((a, b) => b.href.length - a.href.length)
    .find((mode) => pathname === mode.href || pathname.startsWith(`${mode.href}/`));
  return match?.href ?? "";
}

/** One ledger for the existing finance pages. It does not calculate anything. */
export function FinanceLedger() {
  const pathname = usePathname();
  const { session } = useSession();
  const role = session?.role;
  const current = activeHref(pathname);
  const modes = MODES.filter((mode) =>
    role === "admin" || role === "manager" || role === "agent" ? mode.roles.includes(role) : false,
  );

  return (
    <nav aria-label="Finance ledger" className="flex flex-wrap gap-2">
      {modes.map((mode) => (
        <Link
          key={mode.href}
          href={mode.href}
          className={cn(
            "rounded-full px-3 py-1.5 text-sm",
            current === mode.href
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground",
          )}
          aria-current={current === mode.href ? "page" : undefined}
        >
          {mode.label}
        </Link>
      ))}
    </nav>
  );
}
