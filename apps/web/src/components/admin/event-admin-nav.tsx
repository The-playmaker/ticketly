"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { suffix: "", label: "Oversikt" },
  { suffix: "/edit", label: "Rediger" },
  { suffix: "/orders", label: "Ordrer" },
  { suffix: "/attendees", label: "Deltakere" },
  { suffix: "/tables", label: "Bord" },
  { suffix: "/waitlist", label: "Venteliste" },
  { suffix: "/promoters", label: "Promotører" },
  { suffix: "/analytics", label: "Analyse" },
  { suffix: "/security", label: "Sikkerhet" },
  { suffix: "/settings", label: "Innstillinger" },
] as const;

export function EventAdminNav({ eventId }: { eventId: string }) {
  const pathname = usePathname();
  const base = `/admin/events/${eventId}`;

  return (
    <nav
      className="flex flex-wrap gap-1 border-b border-[color:var(--outline)]/35 pb-3 text-sm"
      aria-label="Event admin"
    >
      {links.map((l) => {
        const href = `${base}${l.suffix}`;
        const isActive =
          l.suffix === ""
            ? pathname === base || pathname === `${base}/`
            : pathname.startsWith(href);
        return (
          <Link
            key={l.suffix || "overview"}
            href={href}
            className={`min-h-11 rounded-md px-3 py-2 ${
              isActive
                ? "bg-[color:var(--accent)]/15 text-foreground"
                : "text-[color:var(--muted)] hover:bg-[color:var(--surface-high)] hover:text-foreground"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
