"use client";

import { AppLogo } from "@/components/layout/app-logo";
import { useLeaderboard } from "@/hooks/use-leaderboard";
import { useSession } from "@/hooks/use-session";
import { useWhatsAppUnreadCount } from "@/hooks/use-whatsapp-blaster";
import { cn } from "@propninja/ui/lib/utils";
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookMarked,
  Building2,
  CheckSquare,
  ClipboardList,
  Database,
  FileText,
  IndianRupee,
  Kanban,
  LayoutDashboard,
  LayoutGrid,
  LineChart,
  MapPin,
  Megaphone,
  MessageCircle,
  Network,
  PanelLeft,
  Phone,
  Radio,
  Settings,
  Shield,
  TrendingUp,
  Trophy,
  UserCircle,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type UserRole = "admin" | "manager" | "agent";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: UserRole[];
};

const navItems: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["admin", "manager", "agent"] },
  {
    href: "/workspace",
    label: "My day",
    icon: ClipboardList,
    roles: ["admin", "manager", "agent"],
  },
  {
    href: "/leaderboard",
    label: "Leaderboard",
    icon: Trophy,
    roles: ["admin", "manager", "agent"],
  },
  { href: "/leads", label: "Leads", icon: Users, roles: ["admin", "manager", "agent"] },
  {
    href: "/whatsapp",
    label: "WhatsApp",
    icon: MessageCircle,
    roles: ["admin"],
  },
  { href: "/pipeline", label: "Pipeline", icon: Kanban, roles: ["admin", "manager", "agent"] },
  { href: "/tasks", label: "Tasks", icon: CheckSquare, roles: ["admin", "manager", "agent"] },
  {
    href: "/sla",
    label: "SLA",
    icon: AlertTriangle,
    roles: ["admin", "manager", "agent"],
  },
  {
    href: "/settings/escalations",
    label: "Escalations",
    icon: AlertTriangle,
    roles: ["admin", "manager"],
  },
  { href: "/projects", label: "Projects", icon: Building2, roles: ["admin", "manager", "agent"] },
  {
    href: "/developers",
    label: "Developers",
    icon: Building2,
    roles: ["admin", "manager", "agent"],
  },
  {
    href: "/site-visits",
    label: "Site Visits",
    icon: MapPin,
    roles: ["admin", "manager", "agent"],
  },
  { href: "/calling-data", label: "Calling data", icon: Database, roles: ["admin"] },
  {
    href: "/my-calling-data",
    label: "My calling data",
    icon: Database,
    roles: ["admin", "manager", "agent"],
  },
  { href: "/locations", label: "Locations", icon: MapPin, roles: ["admin"] },
  { href: "/locations/health", label: "Tracking health", icon: Activity, roles: ["admin"] },
  { href: "/locations/alerts", label: "Tracking alerts", icon: Bell, roles: ["admin"] },
  {
    href: "/bookings",
    label: "Bookings",
    icon: BookMarked,
    roles: ["admin", "manager", "agent"],
  },
  { href: "/tcf", label: "TCF", icon: ClipboardList, roles: ["admin", "manager", "agent"] },
  {
    href: "/incentives",
    label: "My Incentive",
    icon: IndianRupee,
    roles: ["admin", "manager", "agent"],
  },
  {
    href: "/incentives/team",
    label: "Team Incentive",
    icon: Users,
    roles: ["admin", "manager"],
  },
  {
    href: "/approvals",
    label: "Approvals",
    icon: CheckSquare,
    roles: ["admin"],
  },
  {
    href: "/incentives/disbursement",
    label: "Incentive Disbursement",
    icon: IndianRupee,
    roles: ["admin"],
  },
  {
    href: "/appraisals",
    label: "Appraisal",
    icon: Award,
    roles: ["admin", "manager", "agent"],
  },
  { href: "/documents", label: "Documents", icon: FileText, roles: ["admin", "manager", "agent"] },
  {
    href: "/reports/calls",
    label: "Call report",
    icon: Phone,
    roles: ["admin", "manager", "agent"],
  },
  {
    href: "/performance",
    label: "Performance",
    icon: TrendingUp,
    roles: ["admin", "manager", "agent"],
  },
  { href: "/analytics", label: "Analytics", icon: BarChart3, roles: ["admin", "manager"] },
  {
    href: "/command-centre",
    label: "Command centre",
    icon: LayoutDashboard,
    roles: ["admin", "manager"],
  },
  { href: "/reports", label: "Reports", icon: BarChart3, roles: ["admin", "manager"] },
  {
    href: "/reports/revenue",
    label: "Revenue Pipeline",
    icon: LineChart,
    roles: ["admin", "manager"],
  },
  {
    href: "/reports/sources",
    label: "Source report",
    icon: LayoutGrid,
    roles: ["admin", "manager"],
  },
  { href: "/users", label: "Users", icon: UserCircle, roles: ["admin", "manager"] },
  { href: "/users/hierarchy", label: "Organization", icon: Network, roles: ["admin"] },
  { href: "/settings/meta", label: "Meta", icon: Megaphone, roles: ["admin", "manager"] },
  {
    href: "/settings/meta/live",
    label: "Live Meta Leads",
    icon: Radio,
    roles: ["admin", "manager"],
  },
  { href: "/settings/security", label: "Security", icon: Shield, roles: ["admin"] },
  { href: "/settings", label: "Settings", icon: Settings, roles: ["admin", "manager", "agent"] },
];

function roleFromSession(role: string | undefined): UserRole | null {
  if (role === "admin" || role === "manager" || role === "agent") {
    return role;
  }
  return null;
}

function getInitials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Prefer the longest matching nav href so /settings/meta wins over /settings. */
function isNavItemActive(pathname: string, href: string, items: NavItem[]): boolean {
  const matches = (itemHref: string) =>
    itemHref === "/"
      ? pathname === "/"
      : pathname === itemHref || pathname.startsWith(`${itemHref}/`);

  if (!matches(href)) return false;

  const longerMatch = items.some(
    (item) => item.href !== href && item.href.length > href.length && matches(item.href),
  );
  return !longerMatch;
}

const NAV_GROUPS: { label: string; hrefs: string[] }[] = [
  {
    label: "Today",
    hrefs: ["/command-centre", "/workspace", "/", "/tasks"],
  },
  {
    label: "Customers",
    hrefs: ["/leads", "/pipeline", "/sla", "/settings/escalations", "/whatsapp"],
  },
  {
    label: "Field",
    hrefs: ["/site-visits", "/projects", "/developers"],
  },
  {
    label: "Revenue",
    hrefs: [
      "/bookings",
      "/tcf",
      "/incentives",
      "/incentives/team",
      "/approvals",
      "/incentives/disbursement",
      "/appraisals",
      "/documents",
    ],
  },
  {
    label: "Company",
    hrefs: [
      "/reports",
      "/reports/calls",
      "/reports/revenue",
      "/reports/sources",
      "/analytics",
      "/performance",
      "/leaderboard",
      "/calling-data",
      "/my-calling-data",
      "/locations",
      "/locations/health",
      "/locations/alerts",
      "/users",
      "/users/hierarchy",
      "/settings/meta",
      "/settings/meta/live",
      "/settings/security",
      "/settings",
    ],
  },
];

function groupVisibleItems(items: NavItem[]) {
  const used = new Set<string>();
  const groups = NAV_GROUPS.map((group) => {
    const entries = group.hrefs
      .map((href) => items.find((item) => item.href === href))
      .filter((item): item is NavItem => item !== undefined);
    for (const entry of entries) used.add(entry.href);
    return { label: group.label, entries };
  }).filter((group) => group.entries.length > 0);
  const rest = items.filter((item) => !used.has(item.href));
  if (rest.length > 0) groups.push({ label: "More", entries: rest });
  return groups;
}

const roleColors: Record<string, string> = {
  admin: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400",
  manager: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400",
  agent: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400",
};

const DEFAULT_NAV = navItems.filter((item) => item.roles.includes("agent"));

type SidebarProps = {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
};

export function Sidebar({
  mobileOpen = false,
  onMobileClose,
  collapsed = false,
  onToggleCollapsed,
}: SidebarProps) {
  const pathname = usePathname();
  const { session, ready } = useSession();
  const role = roleFromSession(session?.role);
  const [backgroundReady, setBackgroundReady] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setBackgroundReady(true), 800);
    return () => window.clearTimeout(id);
  }, []);
  const unread = useWhatsAppUnreadCount(backgroundReady && ready && role === "admin");
  const unreadCount = unread.data?.count ?? 0;
  const rankBoard = useLeaderboard("month", "team", backgroundReady && ready);
  const [rankImproved, setRankImproved] = useState(false);
  const currentRank = rankBoard.data?.me.rank;

  useEffect(() => {
    if (!currentRank) return;
    const stored = Number(localStorage.getItem("pn-leaderboard-last-rank") || "0");
    if (pathname === "/leaderboard") {
      setRankImproved(false);
      return;
    }
    setRankImproved(stored > 0 && currentRank < stored);
  }, [currentRank, pathname]);

  const visibleItems =
    ready && role ? navItems.filter((item) => item.roles.includes(role)) : DEFAULT_NAV;

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={onMobileClose}
        />
      ) : null}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/10 bg-[var(--sidebar)] text-[var(--sidebar-foreground)] shadow-[1px_0_24px_0_rgba(0,0,0,0.18)] transition-all duration-300",
          collapsed && "md:w-[72px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "md:translate-x-0",
        )}
      >
        <div
          className={cn(
            "flex items-start justify-between gap-2 border-b border-white/10 px-4 py-4",
            collapsed && "md:px-3",
          )}
        >
          <div className="min-w-0">
            <div className={cn(collapsed && "md:[&_span]:hidden")}>
              <AppLogo tone="inverse" />
            </div>
            <p className={cn("mt-2 text-xs font-medium text-white/50", collapsed && "md:hidden")}>
              Real estate CRM
            </p>
          </div>
          <button
            type="button"
            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white md:flex"
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            aria-pressed={collapsed}
            onClick={onToggleCollapsed}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Primary">
          {groupVisibleItems(visibleItems).map((group) => (
            <div key={group.label} className="mb-2">
              <p
                className={cn(
                  "px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40",
                  collapsed && "md:sr-only",
                )}
              >
                {group.label}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.entries.map(({ href, label, icon: Icon }) => {
                  const active = isNavItemActive(pathname, href, visibleItems);
                  return (
                    <Link
                      key={href}
                      href={href}
                      title={label}
                      onClick={onMobileClose}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200",
                        collapsed && "md:justify-center md:px-0",
                        active
                          ? "bg-white/10 text-white"
                          : "text-white/65 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      {active ? (
                        <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-[#1F7A4D]" />
                      ) : null}
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-white" : "text-white/45 group-hover:text-white",
                        )}
                      />
                      <span className={cn("truncate", collapsed && "md:sr-only")}>{label}</span>
                      {href === "/leaderboard" && rankImproved ? (
                        <span
                          className={cn(
                            "ml-auto h-2 w-2 rounded-full bg-[#1F7A4D]",
                            collapsed && "md:absolute md:right-2 md:top-2 md:ml-0",
                          )}
                          title="Rank improved"
                        />
                      ) : null}
                      {href === "/whatsapp" && unreadCount > 0 ? (
                        <span
                          className={cn(
                            "ml-auto rounded-full bg-[#C02020] px-1.5 py-0.5 text-[10px] font-bold text-white",
                            collapsed && "md:absolute md:right-1 md:top-1 md:ml-0",
                          )}
                        >
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* User profile card */}
        {ready && session && (
          <div className="border-t border-white/10 p-3">
            <Link
              href="/settings"
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-white/5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1F7A4D] text-xs font-bold text-white">
                {getInitials(session.name ?? "?")}
              </div>
              <div className={cn("min-w-0 flex-1", collapsed && "md:hidden")}>
                <p className="truncate text-sm font-semibold text-white">{session.name}</p>
                <span
                  className={cn(
                    "inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold capitalize leading-none",
                    roleColors[session.role ?? "agent"] ?? roleColors.agent,
                  )}
                >
                  {session.role}
                </span>
              </div>
            </Link>
          </div>
        )}
      </aside>
    </>
  );
}
