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
      data-scroll-x
      className="-mx-3 flex gap-1 overflow-x-auto border-b border-[color:var(--outline)]/35 px-3 pb-3 text-sm [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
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
            aria-current={isActive ? "page" : undefined}
            ref={isActive ? (el) => el?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-md px-3 py-2 ${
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
